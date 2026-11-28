import asyncio
import json
import os
import sys
import time
from pathlib import Path

import chess
import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

import app.config as ai_config
from app.analyzer import analyze_player_corpus
from app.bot_engine import get_cache, predict_bot_move
from app.config import DEVICE, STOCKFISH_PATH
from app.ingestion import collect_player_games, parse_raw_pgn
from app.neural_model import Maia2Manager, load_adapter_bundle, predict_neural_probs, train_player_adapter


@pytest.fixture(scope="session", autouse=True)
def shutdown_engine_after_tests():
    yield
    get_cache().shutdown()


def _build_synthetic_pgn(player_name: str = "TestClonePlayer", num_games: int = 12) -> str:
    # Alternating White games (1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.c3 Nf6 5.d4 exd4 6.cxd4 Bb4+)
    # and Black games (1.d4 c5 2.d5 e6 3.Nc3 exd5 4.Nxd5 Nf6 5.Bg5 Be7 6.Bxf6 Bxf6)
    white_line = "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. bxc3 d5 10. Ba3 dxc4 11. Re1 f5 1/2-1/2"
    black_line = "1. d4 c5 2. d5 e6 3. Nc3 exd5 4. Nxd5 Nf6 5. Bg5 Be7 6. Bxf6 Bxf6 7. c3 O-O 8. Nf3 d6 9. e3 Nc6 10. Be2 Be6 1/2-1/2"

    chunks = []
    for i in range(num_games):
        if i % 2 == 0:
            chunks.append(
                f'[Event "Synthetic Test"]\n'
                f'[White "{player_name}"]\n'
                f'[Black "Opponent{i}"]\n'
                f'[WhiteElo "1450"]\n'
                f'[BlackElo "1440"]\n'
                f'[Opening "Italian Game"]\n'
                f'[Result "1/2-1/2"]\n\n'
                f'{white_line}\n'
            )
        else:
            chunks.append(
                f'[Event "Synthetic Test"]\n'
                f'[White "Opponent{i}"]\n'
                f'[Black "{player_name}"]\n'
                f'[WhiteElo "1440"]\n'
                f'[BlackElo "1450"]\n'
                f'[Opening "Benoni Defense"]\n'
                f'[Result "1/2-1/2"]\n\n'
                f'{black_line}\n'
            )
    return "\n".join(chunks)


def test_stockfish_and_maia2_orientation_legal_probs():
    assert STOCKFISH_PATH is not None, "Native Stockfish binary must exist"
    mgr = Maia2Manager.get_instance()
    mgr.ensure_loaded()

    # White-to-move and Black-to-move positions
    fens = [
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3",
    ]
    for fen in fens:
        probs = predict_neural_probs(fen, maia_elo_self=1500, maia_elo_oppo=1500, adapter_bundle=None)
        legal_ucis = {m.uci() for m in chess.Board(fen).legal_moves}
        assert set(probs.keys()) == legal_ucis
        assert abs(sum(probs.values()) - 1.0) < 1e-4


def test_synthetic_opening_book_analysis_and_adapter_training(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)
    pgn = _build_synthetic_pgn("TestClonePlayer", num_games=16)
    games = parse_raw_pgn(pgn, player_username="TestClonePlayer")
    assert len(games) == 16

    analysis = analyze_player_corpus(games, stockfish_path=STOCKFISH_PATH)
    assert 400 <= analysis["estimated_rating"] <= 2500
    for k in ("aggression", "tactical_sharpness", "trade_appetite", "pawn_play", "endgame_precision"):
        assert 0 <= analysis["style_dna"][k] <= 100
    assert analysis["skill_profile"]["evaluated_positions"] > 0

    artifact_id = "test_synth_clone"
    bot_dir = tmp_path / artifact_id
    bot_dir.mkdir(parents=True, exist_ok=True)
    try:
        neural_metrics = train_player_adapter(games, bot_dir)
        assert (bot_dir / "adapter.pt").is_file()
        assert neural_metrics["positions_used"] > 80

        profile = {
            "artifact_id": artifact_id,
            "bot_name": "TestClonePlayer's Clone",
            "sources": {"has_pgn_upload": True},
            "estimated_rating": analysis["estimated_rating"],
            "archetype": analysis["archetype"],
            "style_summary": analysis["_summary_helper"]("TestClonePlayer's Clone"),
            "style_dna": analysis["style_dna"],
            "skill_profile": analysis["skill_profile"],
            "openings": analysis["openings"],
            "raw_features": analysis["raw_features"],
            "neural_metrics": neural_metrics,
            "persona_lines": analysis["persona_lines"],
        }
        (bot_dir / "opening_book.json").write_text(json.dumps(analysis["opening_book"]), encoding="utf-8")
        (bot_dir / "profile.json").write_text(json.dumps(profile), encoding="utf-8")
        get_cache().evict(artifact_id)

        # White move 1 should pick e2e4 from personal opening book
        w_resp = predict_bot_move(artifact_id, chess.STARTING_FEN, moves_uci=[], opponent_elo=1450)
        assert w_resp["move_source"] == "opening_book"
        assert w_resp["best_move"] == "e2e4"

        # Black reply to 1.d4 should pick c7c5 from personal opening book
        b_board = chess.Board()
        b_board.push_uci("d2d4")
        b_resp = predict_bot_move(artifact_id, b_board.fen(), moves_uci=["d2d4"], opponent_elo=1450)
        assert b_resp["move_source"] == "opening_book"
        assert b_resp["best_move"] == "c7c5"

        # Unseen middlegame position should use neural_clone and stay legal
        unseen_fen = "r2q1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2NBPN2/PP3PPP/R2Q1RK1 w - - 0 10"
        t0 = time.perf_counter()
        mid_resp = predict_bot_move(artifact_id, unseen_fen, moves_uci=["d2d4"] * 20, opponent_elo=1450)
        elapsed_ms = (time.perf_counter() - t0) * 1000
        assert mid_resp["move_source"] == "neural_clone"
        assert chess.Move.from_uci(mid_resp["best_move"]) in chess.Board(unseen_fen).legal_moves
        assert elapsed_ms < 2500
    finally:
        get_cache().evict(artifact_id)


@pytest.mark.skipif(
    os.getenv("RUN_LIVE_TESTS") != "1",
    reason="Requires live internet access to Lichess/Chess.com; set RUN_LIVE_TESTS=1",
)
def test_live_lichess_and_chesscom_pipeline(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)
    games_li, counts_li = asyncio.run(
        collect_player_games(lichess_username="EricRosen", max_games_per_source=15)
    )
    assert counts_li["lichess"] >= 3

    games_cc, counts_cc = asyncio.run(
        collect_player_games(chesscom_username="Hikaru", max_games_per_source=15)
    )
    assert counts_cc["chesscom"] >= 3

    combined, counts_both = asyncio.run(
        collect_player_games(
            lichess_username="EricRosen",
            chesscom_username="Hikaru",
            max_games_per_source=12,
        )
    )
    assert len(combined) >= 6
    assert counts_both["lichess"] >= 3 and counts_both["chesscom"] >= 3

    analysis = analyze_player_corpus(games_li, stockfish_path=STOCKFISH_PATH)
    artifact_id = "test_live_ericrosen"
    bot_dir = tmp_path / artifact_id
    bot_dir.mkdir(parents=True, exist_ok=True)
    try:
        neural_metrics = train_player_adapter(games_li, bot_dir)
        profile = {
            "artifact_id": artifact_id,
            "bot_name": "EricRosen's Clone",
            "sources": {"lichess_username": "EricRosen"},
            "estimated_rating": analysis["estimated_rating"],
            "archetype": analysis["archetype"],
            "style_summary": analysis["_summary_helper"]("EricRosen's Clone"),
            "style_dna": analysis["style_dna"],
            "skill_profile": analysis["skill_profile"],
            "openings": analysis["openings"],
            "raw_features": analysis["raw_features"],
            "neural_metrics": neural_metrics,
            "persona_lines": analysis["persona_lines"],
        }
        (bot_dir / "opening_book.json").write_text(json.dumps(analysis["opening_book"]), encoding="utf-8")
        (bot_dir / "profile.json").write_text(json.dumps(profile), encoding="utf-8")
        get_cache().evict(artifact_id)

        t0 = time.perf_counter()
        open_resp = predict_bot_move(artifact_id, chess.STARTING_FEN, moves_uci=[], opponent_elo=2000)
        assert chess.Move.from_uci(open_resp["best_move"]) in chess.Board().legal_moves

        mid_fen = "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 2 7"
        mid_resp = predict_bot_move(artifact_id, mid_fen, moves_uci=["e2e4"] * 12, opponent_elo=2000)
        elapsed_ms = (time.perf_counter() - t0) * 1000
        assert chess.Move.from_uci(mid_resp["best_move"]) in chess.Board(mid_fen).legal_moves
        assert elapsed_ms < 2000
    finally:
        get_cache().evict(artifact_id)
