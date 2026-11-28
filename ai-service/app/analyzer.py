from __future__ import annotations

import math
import os
import queue
import random
import threading
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Callable

import chess
import chess.engine
import numpy as np

from .ingestion import NormalizedGame

MAX_SF_POSITIONS = 600
OPENING_BOOK_MAX_PLY = 28
STOCKFISH_POOL_SIZE = max(
    1,
    min(4, int(os.getenv("AI_STOCKFISH_POOL_SIZE", str(max(2, (os.cpu_count() or 2) // 2))))),
)


class StockfishPool:
    """Thread-safe lazy pool of persistent UCI Stockfish processes."""

    def __init__(self, path: str | None, size: int = STOCKFISH_POOL_SIZE) -> None:
        self._path = path
        self._size = max(1, int(size))
        self._slots = threading.Semaphore(self._size)
        self._idle: queue.Queue[chess.engine.SimpleEngine] = queue.Queue()
        self._state_lock = threading.Lock()
        self._closed = False

    def _open_engine(self) -> chess.engine.SimpleEngine:
        return chess.engine.SimpleEngine.popen_uci(self._path)

    def run(self, fn: Callable[[chess.engine.SimpleEngine], Any]) -> Any:
        if not self._path:
            return None
        self._slots.acquire()
        try:
            for attempt in range(2):
                with self._state_lock:
                    if self._closed:
                        raise RuntimeError("StockfishPool is shut down")
                try:
                    engine = self._idle.get_nowait()
                except queue.Empty:
                    engine = self._open_engine()
                try:
                    result = fn(engine)
                except Exception:
                    try:
                        engine.quit()
                    except Exception:
                        pass
                    if attempt == 1:
                        raise
                    continue
                with self._state_lock:
                    if self._closed:
                        try:
                            engine.quit()
                        except Exception:
                            pass
                    else:
                        self._idle.put(engine)
                return result
        finally:
            self._slots.release()

    def shutdown(self) -> None:
        with self._state_lock:
            self._closed = True
        while True:
            try:
                engine = self._idle.get_nowait()
            except queue.Empty:
                break
            try:
                engine.quit()
            except Exception:
                pass

PIECE_VALUES = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 0,
}

HUMAN_PIECE_BASELINE = {
    chess.PAWN: 0.30,
    chess.KNIGHT: 0.18,
    chess.BISHOP: 0.16,
    chess.ROOK: 0.14,
    chess.QUEEN: 0.13,
    chess.KING: 0.09,
}

PIECE_LABELS = {
    chess.PAWN: "Pawn",
    chess.KNIGHT: "Knight",
    chess.BISHOP: "Bishop",
    chess.ROOK: "Rook",
    chess.QUEEN: "Queen",
    chess.KING: "King",
}

FALLBACK_OPENINGS: list[tuple[tuple[str, ...], str, str]] = [
    (("e2e4", "e7e5", "g1f3", "b8c6", "f1b5"), "Ruy Lopez", "C60"),
    (("e2e4", "e7e5", "g1f3", "b8c6", "f1c4"), "Italian Game", "C50"),
    (("e2e4", "e7e5", "g1f3", "b8c6", "d2d4"), "Scotch Game", "C44"),
    (("e2e4", "e7e5", "f2f4"), "King's Gambit", "C30"),
    (("e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4"), "Sicilian Defense: Open", "B50"),
    (("e2e4", "c7c5"), "Sicilian Defense", "B20"),
    (("e2e4", "e7e6"), "French Defense", "C00"),
    (("e2e4", "c7c6"), "Caro-Kann Defense", "B10"),
    (("e2e4", "d7d5"), "Scandinavian Defense", "B01"),
    (("d2d4", "d7d5", "c2c4", "e7e6"), "Queen's Gambit Declined", "D30"),
    (("d2d4", "d7d5", "c2c4", "c7c6"), "Slav Defense", "D10"),
    (("d2d4", "d7d5", "c2c4"), "Queen's Gambit", "D06"),
    (("d2d4", "d7d5", "c1f4"), "London System", "D02"),
    (("d2d4", "g8f6", "c2c4", "g7g6"), "King's Indian Defense", "E60"),
    (("d2d4", "g8f6", "c2c4", "e7e6", "b1c3", "f8b4"), "Nimzo-Indian Defense", "E20"),
    (("d2d4", "g8f6"), "Indian Defense", "A45"),
    (("c2c4",), "English Opening", "A10"),
    (("g1f3",), "Reti Opening", "A04"),
    (("e2e4",), "King's Pawn Opening", "B00"),
    (("d2d4",), "Queen's Pawn Opening", "A40"),
]


def normalize_fen(fen: str) -> str:
    try:
        canonical = chess.Board(fen).fen()
    except ValueError:
        canonical = fen
    return " ".join(canonical.split()[:4])


def _infer_opening(moves_uci: list[str], existing_name: str, existing_eco: str) -> tuple[str, str]:
    if existing_name:
        clean = existing_name.split(":")[0].strip() if len(existing_name) > 38 else existing_name
        return clean, existing_eco or ""
    for prefix, name, eco in FALLBACK_OPENINGS:
        if len(moves_uci) >= len(prefix) and tuple(moves_uci[: len(prefix)]) == prefix:
            return name, eco
    return "Unclassified Opening", existing_eco or ""


def _chebyshev_dist(sq1: int, sq2: int) -> int:
    return max(abs(chess.square_file(sq1) - chess.square_file(sq2)), abs(chess.square_rank(sq1) - chess.square_rank(sq2)))


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def _score_to_cp(score: chess.engine.PovScore) -> tuple[int, bool, int | None]:
    if score.is_mate():
        mate_in = score.mate() or 0
        if mate_in > 0:
            cp = max(1200, 2000 - (mate_in - 1) * 25)
        elif mate_in < 0:
            cp = min(-1200, -2000 + (abs(mate_in) - 1) * 25)
        else:
            cp = -2000
        return cp, True, mate_in
    cp_val = score.score(mate_score=2000)
    return int(cp_val if cp_val is not None else 0), False, None


def _determine_phase(board: chess.Board, ply: int) -> str:
    piece_count = len(board.piece_map())
    if piece_count <= 14 or ply > 50:
        return "endgame"
    if ply <= 16:
        return "opening"
    return "middlegame"


def _select_archetype(dna: dict[str, int], favorite_piece: str) -> str:
    agg = dna["aggression"]
    tact = dna["tactical_sharpness"]
    trade = dna["trade_appetite"]
    pawn = dna["pawn_play"]
    endg = dna["endgame_precision"]

    if agg >= 66 and tact >= 62:
        return "Tactical Attacker"
    if agg >= 68 and tact < 52:
        return "Chaotic Gambiteer"
    if endg >= 68 and trade >= 58:
        return "Endgame Technician"
    if trade >= 66:
        return "Piece-Trade Simplifier"
    if pawn >= 64 and endg >= 55:
        return "Positional Strategist"
    if tact >= 62 and agg < 55:
        return "Solid Counterpuncher"
    if favorite_piece == "Knight" and agg >= 55:
        return "Tricky Tactician"
    return "Balanced All-Rounder"


def _build_style_summary(
    bot_name: str,
    archetype: str,
    estimated_rating: int,
    dna: dict[str, int],
    skill: dict[str, Any],
    openings: dict[str, list[dict[str, Any]]],
    castle_stats: dict[str, float],
    favorite_piece: str,
) -> str:
    top_w = openings["white"][0]["name"] if openings["white"] else "1.e4/1.d4 lines"
    top_b = openings["black"][0]["name"] if openings["black"] else "flexible defenses"

    tendencies: list[str] = []
    if dna["aggression"] >= 62:
        tendencies.append("pushes forward aggressively toward the enemy king")
    elif dna["aggression"] <= 40:
        tendencies.append("favors low-risk, patient maneuvering")

    if dna["trade_appetite"] >= 62:
        tendencies.append("readily trades pieces to simplify")
    elif dna["trade_appetite"] <= 40:
        tendencies.append("keeps tension and avoids premature exchanges")

    if castle_stats["queenside_rate"] >= 0.16:
        tendencies.append("isn't afraid to castle queenside for opposite-side attacks")

    if not tendencies:
        tendencies.append(f"leans on active {favorite_piece.lower()} play with an average {skill['overall_acpl']} ACPL")

    s1 = f"{bot_name} plays like a ~{estimated_rating}-rated {archetype}, favoring {top_w} as White and {top_b} as Black."
    s2 = f"In the middlegame they {', '.join(tendencies[:2])}, with {skill['blunder_rate']}% blunder rate and {dna['endgame_precision']}/100 endgame precision."
    return f"{s1} {s2}"


def _build_persona_lines(
    archetype: str,
    openings: dict[str, list[dict[str, Any]]],
    dna: dict[str, int],
    favorite_piece: str,
) -> dict[str, list[str]]:
    top_w = openings["white"][0]["name"] if openings["white"] else "my usual setup"
    top_b = openings["black"][0]["name"] if openings["black"] else "my defense"

    thinking = [
        "Hmm, let me check this position...",
        f"Looking for a {favorite_piece.lower()} idea here.",
        "I've seen structures like this before.",
        "Wait, let me calculate the tactics first.",
    ]
    move_lines = [
        f"Classic {top_w} territory.",
        f"Let's see how you handle {top_b}.",
        "Feels natural to me.",
        "Keeping the pressure on." if dna["aggression"] >= 58 else "Solid and steady.",
        "Your move.",
    ]
    if dna["trade_appetite"] >= 60:
        move_lines.append("Happy to trade down here.")
    if dna["aggression"] >= 62:
        move_lines.append("Time to go after the king.")

    win_lines = [
        f"Just like my {archetype.lower()} games.",
        "Got there in the end — gg!",
        "My preparation paid off.",
    ]
    loss_lines = [
        "Nice find, you caught me out.",
        "Good game — rematch?",
        "I missed a tactic there, well played.",
    ]
    return {
        "thinking": thinking,
        "move": move_lines,
        "win": win_lines,
        "loss": loss_lines,
    }


def analyze_player_corpus(
    games: list[NormalizedGame],
    stockfish_path: str | None,
    progress_cb: Callable[[int, str], None] | None = None,
) -> dict[str, Any]:
    opening_book: dict[str, dict[str, dict[str, dict[str, Any]]]] = {"white": {}, "black": {}}
    opening_counts: dict[str, dict[str, dict[str, Any]]] = {"white": {}, "black": {}}

    total_player_moves = 0
    checks = 0
    captures = 0
    king_attacks = 0
    equal_trades = 0
    early_queen_trade_games = 0
    middlegame_moves = 0
    middlegame_pawn_pushes = 0

    castle_kingside = 0
    castle_queenside = 0
    castle_none = 0

    piece_counts: Counter[int] = Counter()
    move_times: list[float] = []
    time_trouble_moves = 0
    timed_moves = 0

    sf_candidates: dict[str, list[tuple[str, str, str]]] = {
        "opening": [],
        "middlegame": [],
        "endgame": [],
    }
    real_elos: list[int] = []

    for g_idx, g in enumerate(games):
        if g.has_real_elo:
            real_elos.append(g.player_elo)

        board = chess.Board()
        player_castled = None
        queen_traded_early = False
        prev_player_clock: float | None = None

        op_name, op_eco = _infer_opening(g.moves_uci, g.opening_name, g.eco)
        if op_name != "Unclassified Opening":
            bucket = opening_counts[g.player_color].setdefault(
                op_name,
                {"name": op_name, "eco": op_eco, "games": 0, "wins": 0.0},
            )
            bucket["games"] += 1
            bucket["wins"] += g.result_score

        for ply, uci in enumerate(g.moves_uci):
            is_player_turn = (ply % 2 == 0 and g.player_color == "white") or (
                ply % 2 == 1 and g.player_color == "black"
            )
            move = chess.Move.from_uci(uci)
            san = g.moves_san[ply]
            fen_before = board.fen()

            if is_player_turn:
                total_player_moves += 1
                moved_piece = board.piece_at(move.from_square)
                if moved_piece:
                    piece_counts[moved_piece.piece_type] += 1

                if board.is_castling(move):
                    if chess.square_file(move.to_square) == 6:
                        player_castled = "kingside"
                    else:
                        player_castled = "queenside"

                is_cap = board.is_capture(move)
                captured_piece = board.piece_at(move.to_square)
                if is_cap:
                    captures += 1
                    if moved_piece and captured_piece:
                        if PIECE_VALUES[moved_piece.piece_type] == PIECE_VALUES[captured_piece.piece_type] and PIECE_VALUES[moved_piece.piece_type] >= 3:
                            equal_trades += 1
                        if moved_piece.piece_type == chess.QUEEN and captured_piece.piece_type == chess.QUEEN and ply <= 40:
                            queen_traded_early = True

                gives_chk = board.gives_check(move)
                if gives_chk:
                    checks += 1

                enemy_king_sq = board.king(not board.turn)
                if enemy_king_sq is not None and _chebyshev_dist(move.to_square, enemy_king_sq) <= 2:
                    king_attacks += 1

                if 16 <= ply <= 50:
                    middlegame_moves += 1
                    if moved_piece and moved_piece.piece_type == chess.PAWN:
                        middlegame_pawn_pushes += 1

                # Clock tracking
                clk = g.clocks_sec[ply] if ply < len(g.clocks_sec) else None
                if clk is not None:
                    timed_moves += 1
                    if clk <= 30.0:
                        time_trouble_moves += 1
                    if prev_player_clock is not None and prev_player_clock >= clk:
                        spent = prev_player_clock - clk
                        if 0.1 <= spent <= 120.0:
                            move_times.append(spent)
                    prev_player_clock = clk

                # Opening book recording (first 28 plies)
                if ply < OPENING_BOOK_MAX_PLY:
                    norm_fen = " ".join(fen_before.split()[:4])
                    fen_entry = opening_book[g.player_color].setdefault(norm_fen, {})
                    mv_entry = fen_entry.setdefault(
                        uci,
                        {"san": san, "count": 0, "wins": 0, "draws": 0, "losses": 0},
                    )
                    mv_entry["count"] += 1
                    if g.result_score == 1.0:
                        mv_entry["wins"] += 1
                    elif g.result_score == 0.5:
                        mv_entry["draws"] += 1
                    else:
                        mv_entry["losses"] += 1

                # Stockfish evaluation candidate sampling (skip earliest trivial 6 plies)
                if ply >= 6:
                    phase = _determine_phase(board, ply)
                    sf_candidates[phase].append((fen_before, uci, phase))

            board.push(move)

        if player_castled == "kingside":
            castle_kingside += 1
        elif player_castled == "queenside":
            castle_queenside += 1
        else:
            castle_none += 1

        if queen_traded_early:
            early_queen_trade_games += 1

    # Stratified sample across phases up to MAX_SF_POSITIONS
    rng = random.Random(42)
    sampled_positions: list[tuple[str, str, str]] = []
    phase_budgets = {"opening": 140, "middlegame": 280, "endgame": 180}
    for phase, budget in phase_budgets.items():
        pool = sf_candidates[phase]
        if len(pool) <= budget:
            sampled_positions.extend(pool)
        else:
            sampled_positions.extend(rng.sample(pool, budget))

    if len(sampled_positions) > MAX_SF_POSITIONS:
        sampled_positions = rng.sample(sampled_positions, MAX_SF_POSITIONS)

    phase_losses: dict[str, list[int]] = defaultdict(list)
    all_losses: list[int] = []
    tactical_total = 0
    tactical_blunders = 0

    if stockfish_path and sampled_positions:
        def _eval_position(
            engine: chess.engine.SimpleEngine,
            fen_before: str,
            played_uci: str,
            phase: str,
        ) -> tuple[str, int, bool] | None:
            board_b = chess.Board(fen_before)
            legal_count = board_b.legal_moves.count()
            if legal_count <= 1:
                return None

            info_list = engine.analyse(
                board_b,
                chess.engine.Limit(depth=10, time=0.02),
                multipv=min(5, legal_count),
            )
            if not isinstance(info_list, list):
                info_list = [info_list]

            best_info = info_list[0]
            best_cp, _, _ = _score_to_cp(best_info["score"].pov(board_b.turn))
            best_pv = best_info.get("pv") or []
            best_move_obj = best_pv[0] if best_pv else None

            played_cp: int | None = None
            for pv_info in info_list:
                pv = pv_info.get("pv") or []
                if pv and pv[0].uci() == played_uci:
                    played_cp, _, _ = _score_to_cp(pv_info["score"].pov(board_b.turn))
                    break

            if played_cp is None:
                board_a = board_b.copy(stack=False)
                board_a.push(chess.Move.from_uci(played_uci))
                if board_a.is_checkmate():
                    played_cp = 2000
                elif board_a.is_game_over():
                    played_cp = 0
                else:
                    after_info = engine.analyse(board_a, chess.engine.Limit(depth=8, time=0.015))
                    opp_cp, _, _ = _score_to_cp(after_info["score"].pov(board_a.turn))
                    played_cp = -opp_cp

            cp_loss = int(_clamp(best_cp - played_cp, 0, 600))
            is_tactical = False
            if best_move_obj and (board_b.is_capture(best_move_obj) or board_b.gives_check(best_move_obj)):
                is_tactical = True
            elif len(info_list) >= 2:
                second_cp, _, _ = _score_to_cp(info_list[1]["score"].pov(board_b.turn))
                if best_cp - second_cp >= 150:
                    is_tactical = True

            return phase, cp_loss, is_tactical

        total_sf = len(sampled_positions)
        workers = min(STOCKFISH_POOL_SIZE, total_sf)
        pool = StockfishPool(stockfish_path, size=workers)
        try:
            with ThreadPoolExecutor(max_workers=workers) as executor:
                futures = [
                    executor.submit(
                        pool.run,
                        lambda eng, f=fen_before, u=played_uci, p=phase: _eval_position(eng, f, u, p),
                    )
                    for fen_before, played_uci, phase in sampled_positions
                ]
                for done_count, fut in enumerate(as_completed(futures), start=1):
                    res = fut.result()
                    if res is not None:
                        phase, cp_loss, is_tactical = res
                        phase_losses[phase].append(cp_loss)
                        all_losses.append(cp_loss)
                        if is_tactical:
                            tactical_total += 1
                            if cp_loss > 200:
                                tactical_blunders += 1

                    if progress_cb and (done_count % 40 == 0 or done_count == total_sf):
                        pct = 25 + int(40 * done_count / total_sf)
                        progress_cb(pct, f"Analyzing positions with Stockfish ({done_count}/{total_sf})...")
        finally:
            pool.shutdown()

    def _mean(vals: list[int], default: float = 45.0) -> float:
        return float(np.mean(vals)) if vals else default

    overall_acpl = round(_mean(all_losses, 50.0), 1)
    opening_acpl = round(_mean(phase_losses["opening"], overall_acpl), 1)
    middlegame_acpl = round(_mean(phase_losses["middlegame"], overall_acpl), 1)
    endgame_acpl = round(_mean(phase_losses["endgame"], overall_acpl), 1)

    n_eval = max(1, len(all_losses))
    best_move_rate = round(100.0 * sum(1 for x in all_losses if x <= 15) / n_eval, 1)
    inaccuracy_rate = round(100.0 * sum(1 for x in all_losses if 50 < x <= 100) / n_eval, 1)
    mistake_rate = round(100.0 * sum(1 for x in all_losses if 100 < x <= 200) / n_eval, 1)
    blunder_rate = round(100.0 * sum(1 for x in all_losses if x > 200) / n_eval, 1)
    tactical_blunder_rate = round(100.0 * tactical_blunders / max(1, tactical_total), 1)

    acpl_elo = int(_clamp(round(2550 - 15.5 * overall_acpl), 450, 2500))
    if real_elos:
        median_platform_elo = int(np.median(real_elos))
        estimated_rating = int(round(0.65 * median_platform_elo + 0.35 * acpl_elo))
    else:
        estimated_rating = acpl_elo

    # Behavioral style metrics
    n_moves = max(1, total_player_moves)
    n_games = max(1, len(games))
    check_rate = checks / n_moves
    capture_rate = captures / n_moves
    king_attack_rate = king_attacks / n_moves
    equal_trade_rate = equal_trades / n_moves
    early_q_trade_rate = early_queen_trade_games / n_games
    pawn_push_rate = middlegame_pawn_pushes / max(1, middlegame_moves)

    castle_stats = {
        "kingside_rate": round(castle_kingside / n_games, 3),
        "queenside_rate": round(castle_queenside / n_games, 3),
        "no_castle_rate": round(castle_none / n_games, 3),
    }

    piece_shares: dict[str, float] = {}
    piece_deltas: dict[int, float] = {}
    best_piece_type = chess.KNIGHT
    best_delta = -999.0
    for pt, label in PIECE_LABELS.items():
        share = piece_counts[pt] / n_moves
        delta = share - HUMAN_PIECE_BASELINE[pt]
        piece_shares[label] = round(share, 3)
        piece_deltas[pt] = round(delta, 4)
        if pt != chess.KING and delta > best_delta:
            best_delta = delta
            best_piece_type = pt

    favorite_piece = PIECE_LABELS[best_piece_type]

    # Normalized 0-100 DNA scores
    aggression_score = int(
        _clamp(
            round(
                50
                + (check_rate - 0.06) * 420
                + (king_attack_rate - 0.10) * 320
                + (castle_stats["queenside_rate"] - 0.07) * 90
                - (early_q_trade_rate - 0.25) * 40
            ),
            10,
            98,
        )
    )
    tactical_sharpness_score = int(
        _clamp(
            round(
                68
                - 0.32 * tactical_blunder_rate
                + (best_move_rate - 42.0) * 0.75
                + (capture_rate - 0.19) * 140
            ),
            10,
            98,
        )
    )
    trade_appetite_score = int(
        _clamp(
            round(
                50
                + (equal_trade_rate - 0.065) * 480
                + (early_q_trade_rate - 0.25) * 85
            ),
            10,
            98,
        )
    )
    pawn_play_score = int(
        _clamp(
            round(50 + (pawn_push_rate - 0.24) * 260),
            10,
            98,
        )
    )
    endgame_precision_score = int(
        _clamp(
            round(100 - endgame_acpl * 1.15),
            10,
            98,
        )
    )

    style_dna = {
        "aggression": aggression_score,
        "tactical_sharpness": tactical_sharpness_score,
        "trade_appetite": trade_appetite_score,
        "pawn_play": pawn_play_score,
        "endgame_precision": endgame_precision_score,
    }

    skill_profile = {
        "overall_acpl": overall_acpl,
        "opening_acpl": opening_acpl,
        "middlegame_acpl": middlegame_acpl,
        "endgame_acpl": endgame_acpl,
        "best_move_rate": best_move_rate,
        "inaccuracy_rate": inaccuracy_rate,
        "mistake_rate": mistake_rate,
        "blunder_rate": blunder_rate,
        "tactical_blunder_rate": tactical_blunder_rate,
        "evaluated_positions": len(all_losses),
    }

    openings_summary: dict[str, list[dict[str, Any]]] = {"white": [], "black": []}
    for color in ("white", "black"):
        sorted_ops = sorted(
            opening_counts[color].values(),
            key=lambda x: x["games"],
            reverse=True,
        )[:5]
        openings_summary[color] = [
            {
                "name": op["name"],
                "eco": op["eco"],
                "games": op["games"],
                "win_rate": round(100.0 * op["wins"] / max(1, op["games"]), 1),
            }
            for op in sorted_ops
        ]

    archetype = _select_archetype(style_dna, favorite_piece)
    pace_profile = {
        "avg_move_time_sec": round(float(np.mean(move_times)), 2) if move_times else 3.8,
        "time_trouble_ratio": round(time_trouble_moves / max(1, timed_moves), 3) if timed_moves else 0.08,
    }

    raw_features = {
        "check_rate": round(check_rate, 4),
        "capture_rate": round(capture_rate, 4),
        "king_attack_rate": round(king_attack_rate, 4),
        "equal_trade_rate": round(equal_trade_rate, 4),
        "early_queen_trade_rate": round(early_q_trade_rate, 4),
        "pawn_push_rate": round(pawn_push_rate, 4),
        "favorite_piece": favorite_piece,
        "piece_shares": piece_shares,
        "piece_deltas": {str(k): v for k, v in piece_deltas.items()},
        "castle_stats": castle_stats,
        "pace_profile": pace_profile,
    }

    return {
        "estimated_rating": estimated_rating,
        "archetype": archetype,
        "style_dna": style_dna,
        "skill_profile": skill_profile,
        "openings": openings_summary,
        "opening_book": opening_book,
        "raw_features": raw_features,
        "total_player_moves": total_player_moves,
        "persona_lines": _build_persona_lines(archetype, openings_summary, style_dna, favorite_piece),
        "_summary_helper": lambda bot_name: _build_style_summary(
            bot_name,
            archetype,
            estimated_rating,
            style_dna,
            skill_profile,
            openings_summary,
            castle_stats,
            favorite_piece,
        ),
    }
