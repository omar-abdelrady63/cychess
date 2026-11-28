from __future__ import annotations

import atexit
import json
import math
import os
import random
import threading
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import chess
import chess.engine

from .analyzer import (
    OPENING_BOOK_MAX_PLY,
    PIECE_VALUES,
    STOCKFISH_POOL_SIZE,
    StockfishPool,
    _chebyshev_dist,
    _determine_phase,
    _score_to_cp,
    normalize_fen,
)
from .config import STOCKFISH_PATH, resolve_bot_dir
from .neural_model import load_adapter_bundle, predict_neural_probs

MAX_CACHED_BOTS = max(1, int(os.getenv("AI_MAX_CACHED_BOTS", "24")))


class BotInferenceCache:
    def __init__(self, max_bots: int = MAX_CACHED_BOTS, sf_pool_size: int = STOCKFISH_POOL_SIZE) -> None:
        self._lock = threading.Lock()
        self._sf_pool = StockfishPool(STOCKFISH_PATH, size=sf_pool_size)
        self._max_bots = max(1, int(max_bots))
        self._bots: OrderedDict[str, dict[str, Any]] = OrderedDict()

    def evaluate_multipv(self, board: chess.Board, multipv: int) -> list[chess.engine.InfoDict]:
        if not STOCKFISH_PATH:
            return []
        res = self._sf_pool.run(
            lambda engine: engine.analyse(
                board,
                chess.engine.Limit(time=0.05, depth=12),
                multipv=multipv,
            )
        )
        if not res:
            return []
        return res if isinstance(res, list) else [res]

    def get_bot(self, artifact_id: str) -> dict[str, Any]:
        bot_dir = resolve_bot_dir(artifact_id)
        key = artifact_id.strip()
        with self._lock:
            if key in self._bots:
                self._bots.move_to_end(key)
                return self._bots[key]

            profile_path = bot_dir / "profile.json"
            book_path = bot_dir / "opening_book.json"
            if not profile_path.is_file():
                raise FileNotFoundError(f"Bot artifact '{artifact_id}' not found.")

            profile = json.loads(profile_path.read_text(encoding="utf-8"))
            opening_book = json.loads(book_path.read_text(encoding="utf-8")) if book_path.is_file() else {"white": {}, "black": {}}
            adapter_bundle = load_adapter_bundle(bot_dir)

            entry = {
                "profile": profile,
                "opening_book": opening_book,
                "adapter_bundle": adapter_bundle,
            }
            self._bots[key] = entry
            while len(self._bots) > self._max_bots:
                self._bots.popitem(last=False)
            return entry

    def evict(self, artifact_id: str) -> None:
        with self._lock:
            self._bots.pop(artifact_id.strip(), None)

    def shutdown(self) -> None:
        self._sf_pool.shutdown()


_CACHE = BotInferenceCache()
_INFER_EXECUTOR = ThreadPoolExecutor(max_workers=4)
atexit.register(_CACHE.shutdown)
atexit.register(lambda: _INFER_EXECUTOR.shutdown(wait=False))


def get_cache() -> BotInferenceCache:
    return _CACHE


def _sample_weighted(items: list[tuple[str, float]]) -> str:
    total = sum(w for _, w in items)
    if total <= 0:
        return items[0][0]
    r = random.random() * total
    upto = 0.0
    for key, w in items:
        upto += w
        if upto >= r:
            return key
    return items[-1][0]


def _pick_speech_line(profile: dict[str, Any], move_source: str, ply: int) -> str | None:
    if random.random() > 0.35:
        return None
    lines = profile.get("persona_lines") or {}
    pool = lines.get("move") or []
    if move_source == "opening_book" and ply <= 10 and pool:
        return pool[0]
    if pool:
        return random.choice(pool)
    return None


def predict_bot_move(
    artifact_id: str,
    fen: str,
    moves_uci: list[str] | None = None,
    opponent_elo: int = 1200,
) -> dict[str, Any]:
    cache = get_cache()
    bot_data = cache.get_bot(artifact_id)
    profile = bot_data["profile"]
    opening_book = bot_data["opening_book"]
    adapter_bundle = bot_data["adapter_bundle"]

    board = chess.Board(fen)
    legal_moves = list(board.legal_moves)
    if not legal_moves:
        raise ValueError("Position has no legal moves.")

    bot_color = "white" if board.turn == chess.WHITE else "black"
    ply = len(moves_uci) if moves_uci else max(0, (board.fullmove_number - 1) * 2 + (0 if board.turn == chess.WHITE else 1))

    if len(legal_moves) == 1:
        only_move = legal_moves[0]
        return {
            "best_move": only_move.uci(),
            "san": board.san(only_move),
            "move_source": "forced",
            "confidence": 1.0,
            "top_candidates": [{"uci": only_move.uci(), "san": board.san(only_move), "prob": 1.0}],
            "think_time_ms": 400,
            "speech_line": None,
        }

    # 1. Personal Opening Repertoire Book
    if ply < OPENING_BOOK_MAX_PLY:
        norm_fen = normalize_fen(fen)
        book_entry = (opening_book.get(bot_color) or {}).get(norm_fen) or {}
        legal_set = {m.uci() for m in legal_moves}
        candidates: list[tuple[str, dict[str, Any]]] = [
            (uci, meta) for uci, meta in book_entry.items() if uci in legal_set and meta.get("count", 0) > 0
        ]
        if candidates:
            total_book_games = sum(meta["count"] for _, meta in candidates)
            use_book = total_book_games >= 2 or (total_book_games == 1 and ply <= 8 and random.random() < 0.85)
            if use_book:
                weighted = [(uci, float(meta["count"]) ** 1.15) for uci, meta in candidates]
                chosen_uci = _sample_weighted(weighted)
                chosen_move = chess.Move.from_uci(chosen_uci)
                sorted_cands = sorted(candidates, key=lambda kv: kv[1]["count"], reverse=True)[:4]
                chosen_count = book_entry[chosen_uci]["count"]
                return {
                    "best_move": chosen_uci,
                    "san": board.san(chosen_move),
                    "move_source": "opening_book",
                    "confidence": round(chosen_count / max(1, total_book_games), 3),
                    "book_games": chosen_count,
                    "top_candidates": [
                        {
                            "uci": u,
                            "san": m["san"],
                            "prob": round(m["count"] / max(1, total_book_games), 3),
                            "games": m["count"],
                        }
                        for u, m in sorted_cands
                    ],
                    "think_time_ms": random.randint(350, 750),
                    "speech_line": _pick_speech_line(profile, "opening_book", ply),
                }

    # 2. Personalized Neural Policy (Maia-2 + PlayerStyleAdapter) + Style-Conditioned Stockfish Reranker
    bot_rating = int(profile.get("estimated_rating", 1200))
    sources = profile.get("sources") or {}
    maia_offset = 0 if sources.get("lichess_username") else 120
    multipv_k = min(8, len(legal_moves))
    sf_future = _INFER_EXECUTOR.submit(cache.evaluate_multipv, board.copy(stack=False), multipv_k)
    neural_probs = predict_neural_probs(
        fen=fen,
        maia_elo_self=bot_rating + maia_offset,
        maia_elo_oppo=int(opponent_elo or bot_rating) + maia_offset,
        adapter_bundle=adapter_bundle,
    )
    sf_infos = sf_future.result()
    cp_map: dict[str, int] = {}
    best_cp = 0
    best_sf_uci = None
    best_mate_in: int | None = None

    if sf_infos:
        best_cp, _, best_mate_in = _score_to_cp(sf_infos[0]["score"].pov(board.turn))
        best_pv = sf_infos[0].get("pv") or []
        if best_pv:
            best_sf_uci = best_pv[0].uci()
        for info in sf_infos:
            pv = info.get("pv") or []
            if pv:
                cp_val, _, _ = _score_to_cp(info["score"].pov(board.turn))
                cp_map[pv[0].uci()] = cp_val

    # Mate-in-1 sanity check
    if best_sf_uci and best_mate_in == 1 and bot_rating >= 900 and random.random() < 0.95:
        m_obj = chess.Move.from_uci(best_sf_uci)
        return {
            "best_move": best_sf_uci,
            "san": board.san(m_obj),
            "move_source": "neural_clone",
            "confidence": round(neural_probs.get(best_sf_uci, 0.8), 3),
            "top_candidates": [
                {"uci": u, "san": board.san(chess.Move.from_uci(u)), "prob": round(p, 3)}
                for u, p in list(neural_probs.items())[:4]
            ],
            "think_time_ms": random.randint(400, 800),
            "speech_line": _pick_speech_line(profile, "neural_clone", ply),
        }

    # Realistic phase ACPL & blunder tolerance roll
    skill = profile.get("skill_profile") or {}
    phase = _determine_phase(board, ply)
    phase_acpl = float(skill.get(f"{phase}_acpl", skill.get("overall_acpl", 50.0)))
    blunder_rate = float(skill.get("blunder_rate", 6.0)) / 100.0
    mistake_rate = float(skill.get("mistake_rate", 10.0)) / 100.0
    inaccuracy_rate = float(skill.get("inaccuracy_rate", 15.0)) / 100.0
    tact_blunder_rate = float(skill.get("tactical_blunder_rate", blunder_rate * 100.0)) / 100.0

    # Slightly higher oversight chance in sharp tactical positions if player has tactical blunders
    is_sharp_pos = len(sf_infos) >= 2 and (best_cp - _score_to_cp(sf_infos[1]["score"].pov(board.turn))[0]) >= 140
    effective_blunder_p = min(0.30, max(blunder_rate, tact_blunder_rate if is_sharp_pos else blunder_rate))

    roll = random.random()
    if roll < effective_blunder_p:
        max_cp_loss = 380.0
    elif roll < effective_blunder_p + mistake_rate:
        max_cp_loss = 180.0
    elif roll < effective_blunder_p + mistake_rate + inaccuracy_rate:
        max_cp_loss = 90.0
    else:
        max_cp_loss = max(35.0, phase_acpl * 1.15)

    max_multipv_loss = max((best_cp - cp for cp in cp_map.values()), default=60)
    fallback_cp_loss = max_multipv_loss + 120

    dna = profile.get("style_dna") or {}
    aggression = float(dna.get("aggression", 50))
    trade_appetite = float(dna.get("trade_appetite", 50))
    pawn_play = float(dna.get("pawn_play", 50))
    piece_deltas = (profile.get("raw_features") or {}).get("piece_deltas") or {}

    enemy_king_sq = board.king(not board.turn)
    scored_moves: list[tuple[chess.Move, float]] = []

    for m in legal_moves:
        uci = m.uci()
        p_nn = max(neural_probs.get(uci, 1e-5), 1e-5)
        score = math.log(p_nn)

        moved_piece = board.piece_at(m.from_square)
        captured_piece = board.piece_at(m.to_square)

        # Style bonuses
        gives_chk = board.gives_check(m)
        attacks_king = enemy_king_sq is not None and _chebyshev_dist(m.to_square, enemy_king_sq) <= 2
        if gives_chk or attacks_king:
            score += ((aggression - 50.0) / 100.0) * 0.55

        if moved_piece and captured_piece and PIECE_VALUES[moved_piece.piece_type] == PIECE_VALUES[captured_piece.piece_type] and PIECE_VALUES[moved_piece.piece_type] >= 3:
            score += ((trade_appetite - 50.0) / 100.0) * 0.50

        if phase == "middlegame" and moved_piece and moved_piece.piece_type == chess.PAWN:
            score += ((pawn_play - 50.0) / 100.0) * 0.35

        if moved_piece:
            delta_p = float(piece_deltas.get(str(moved_piece.piece_type), 0.0))
            score += delta_p * 1.5

        # Centipawn loss guardrail
        if cp_map:
            cp_loss = float(max(0, best_cp - cp_map[uci])) if uci in cp_map else float(fallback_cp_loss)
            if cp_loss > max_cp_loss:
                score -= (cp_loss - max_cp_loss) / 35.0

        scored_moves.append((m, score))

    scored_moves.sort(key=lambda item: item[1], reverse=True)
    top_k = scored_moves[:4]

    temperature = 0.55
    max_s = top_k[0][1]
    exp_weights = [(m.uci(), math.exp((s - max_s) / temperature)) for m, s in top_k]
    chosen_uci = _sample_weighted(exp_weights)
    chosen_move = chess.Move.from_uci(chosen_uci)

    pace = ((profile.get("raw_features") or {}).get("pace_profile") or {})
    base_ms = int(min(1700, max(450, float(pace.get("avg_move_time_sec", 3.5)) * 240)))
    think_time_ms = int(base_ms + (250 if is_sharp_pos else 0) + random.randint(-120, 220))
    think_time_ms = max(350, min(1800, think_time_ms))

    top_candidates = [
        {
            "uci": m.uci(),
            "san": board.san(m),
            "prob": round(neural_probs.get(m.uci(), 0.0), 3),
        }
        for m, _ in top_k
    ]

    return {
        "best_move": chosen_uci,
        "san": board.san(chosen_move),
        "move_source": "neural_clone",
        "confidence": round(neural_probs.get(chosen_uci, 0.0), 3),
        "top_candidates": top_candidates,
        "think_time_ms": think_time_ms,
        "speech_line": _pick_speech_line(profile, "neural_clone", ply),
    }
