import asyncio
import json
import sys
from pathlib import Path

import chess
import chess.engine
import httpx
import pytest
import torch
from fastapi.testclient import TestClient

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

import app.bot_engine as ai_bot_engine
import app.config as ai_config
import app.ingestion as ai_ingestion
import app.main as ai_main
from app.analyzer import _score_to_cp, normalize_fen
from app.neural_model import Maia2Manager, _masked_cross_entropy


def test_resolve_bot_dir_rejects_traversal():
    for bad in ("..", "../maia2_models", "/tmp/pwn", "a/b", "a\\b", "", "."):
        with pytest.raises(ValueError):
            ai_config.resolve_bot_dir(bad)

    ok_dir = ai_config.resolve_bot_dir("valid_bot-123")
    assert ok_dir.parent == ai_config.BOTS_DIR.resolve()


def test_endpoints_reject_traversal_and_enforce_internal_token(monkeypatch):
    monkeypatch.setattr(Maia2Manager, "ensure_loaded", lambda self: None)
    monkeypatch.setattr(ai_main, "AI_INTERNAL_TOKEN", "secret-internal-token")

    with TestClient(ai_main.app) as client:
        # /health stays open
        assert client.get("/health").status_code == 200

        # Non-/health endpoints require X-Internal-Token when configured
        assert client.get("/jobs/some-id").status_code == 401
        assert client.get("/jobs/some-id", headers={"X-Internal-Token": "wrong"}).status_code == 401

        # Authorized requests reject path traversal artifact IDs with 400
        hdrs = {"X-Internal-Token": "secret-internal-token"}
        assert client.get("/jobs/..%2Fmaia2_models", headers=hdrs).status_code in (400, 404)
        assert client.post(
            "/jobs/train",
            headers=hdrs,
            json={"artifact_id": "../maia2_models", "bot_name": "Evil", "pgn_text": "1. e4 e5 *"},
        ).status_code == 400
        assert client.delete("/bots/..%2Fmaia2_models", headers=hdrs).status_code in (400, 404)
        assert client.post(
            "/bots/bad.id/move",
            headers=hdrs,
            json={"fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"},
        ).status_code == 400


def test_masked_cross_entropy_ignores_illegal_moves():
    torch.manual_seed(0)
    logits = torch.randn(2, 1880, requires_grad=True)
    mask = torch.zeros(2, 1880)
    mask[:, :30] = 1.0
    targets = torch.tensor([0, 5])

    loss = _masked_cross_entropy(logits, mask, targets, label_smoothing=0.10)
    assert torch.isfinite(loss)
    assert float(loss.item()) < 10.0

    loss.backward()
    assert torch.allclose(logits.grad[:, 30:], torch.zeros_like(logits.grad[:, 30:]))
    assert abs(float(logits.grad[0, :30].sum().item())) < 1e-5
    assert abs(float(logits.grad[1, :30].sum().item())) < 1e-5


def test_duplicate_training_returns_409_and_orphaned_training_status_recovers(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(Maia2Manager, "ensure_loaded", lambda self: None)
    monkeypatch.setattr(ai_main, "AI_INTERNAL_TOKEN", "")
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)

    # Orphaned on-disk "training" status with no active worker should report failed
    orphan_id = "orphan-bot-1"
    orphan_dir = tmp_path / orphan_id
    orphan_dir.mkdir(parents=True, exist_ok=True)
    (orphan_dir / "job_status.json").write_text(
        '{"artifact_id": "orphan-bot-1", "status": "training", "progress": {"stage": "training", "percent": 40, "message": "stale"}}',
        encoding="utf-8",
    )

    with TestClient(ai_main.app) as client:
        res = client.get(f"/jobs/{orphan_id}")
        assert res.status_code == 200
        assert res.json()["status"] == "failed"

        # Active training job blocks duplicate /jobs/train for same artifact_id with 409
        with ai_main._JOBS_LOCK:
            ai_main._ACTIVE_TRAINING.add("busy-bot-1")
        try:
            dup = client.post(
                "/jobs/train",
                json={"artifact_id": "busy-bot-1", "bot_name": "Busy", "pgn_text": "1. e4 e5 *"},
            )
            assert dup.status_code == 409
        finally:
            with ai_main._JOBS_LOCK:
                ai_main._ACTIVE_TRAINING.discard("busy-bot-1")


def test_parallel_ingestion_canonical_fen_and_mate_distance(monkeypatch):
    def _dummy_game(source: str, color: str, moves: list[str]) -> ai_ingestion.NormalizedGame:
        return ai_ingestion.NormalizedGame(
            source=source,
            white="u1",
            black="u2",
            player_color=color,
            player_elo=1500,
            opponent_elo=1500,
            maia_player_elo=1500,
            maia_opponent_elo=1500,
            result_score=1.0,
            opening_name="Test",
            eco="A00",
            moves_uci=moves,
            moves_san=moves,
            fens_before=[chess.STARTING_FEN] * len(moves),
        )

    async def _run_parallel_check():
        li_started = asyncio.Event()
        cc_started = asyncio.Event()

        async def fake_li(username: str, max_games: int = 300):
            li_started.set()
            await asyncio.wait_for(cc_started.wait(), timeout=0.5)
            return [
                _dummy_game("lichess", "white", [f"e2e{k}" for k in range(1, 17 + i)])
                for i in range(2)
            ]

        async def fake_cc(username: str, max_games: int = 300):
            cc_started.set()
            await asyncio.wait_for(li_started.wait(), timeout=0.5)
            return [
                _dummy_game("chesscom", "black", [f"d7d{k}" for k in range(1, 17 + i)])
                for i in range(2)
            ]

        monkeypatch.setattr(ai_ingestion, "fetch_lichess_games", fake_li)
        monkeypatch.setattr(ai_ingestion, "fetch_chesscom_games", fake_cc)
        games, counts = await ai_ingestion.collect_player_games(
            lichess_username="li_user",
            chesscom_username="cc_user",
        )
        assert counts["lichess"] == 2 and counts["chesscom"] == 2
        assert len(games) == 4

    asyncio.run(_run_parallel_check())

    pseudo_ep = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1"
    canon_ep = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
    assert normalize_fen(pseudo_ep) == normalize_fen(canon_ep)

    legal_ep = "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3"
    assert normalize_fen(legal_ep).endswith(" d6")

    mate1 = _score_to_cp(chess.engine.PovScore(chess.engine.Mate(1), chess.WHITE).pov(chess.WHITE))[0]
    mate3 = _score_to_cp(chess.engine.PovScore(chess.engine.Mate(3), chess.WHITE).pov(chess.WHITE))[0]
    mated5 = _score_to_cp(chess.engine.PovScore(chess.engine.Mate(-5), chess.WHITE).pov(chess.WHITE))[0]
    mated1 = _score_to_cp(chess.engine.PovScore(chess.engine.Mate(-1), chess.WHITE).pov(chess.WHITE))[0]
    assert mate1 > mate3
    assert mated5 > mated1


def test_bot_cache_lru_eviction(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)
    monkeypatch.setattr(ai_bot_engine, "load_adapter_bundle", lambda _: None)
    for bid in ("b1", "b2", "b3"):
        bdir = tmp_path / bid
        bdir.mkdir(parents=True, exist_ok=True)
        (bdir / "profile.json").write_text(json.dumps({"id": bid}), encoding="utf-8")

    cache = ai_bot_engine.BotInferenceCache(max_bots=2)
    assert cache.get_bot("b1")["profile"]["id"] == "b1"
    assert cache.get_bot("b2")["profile"]["id"] == "b2"
    # Touch b1 so b2 becomes least-recently-used
    assert cache.get_bot("b1")["profile"]["id"] == "b1"
    assert cache.get_bot("b3")["profile"]["id"] == "b3"
    assert list(cache._bots.keys()) == ["b1", "b3"]


def test_save_job_status_evicts_finished_jobs_from_memory(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(Maia2Manager, "ensure_loaded", lambda self: None)
    monkeypatch.setattr(ai_main, "AI_INTERNAL_TOKEN", "")
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)

    done_id = "done-bot-1"
    ai_main._save_job_status(
        done_id,
        {
            "artifact_id": done_id,
            "status": "ready",
            "progress": {"stage": "ready", "percent": 100, "message": "ok"},
            "result": {"ok": True},
            "error": None,
        },
    )
    assert done_id not in ai_main._JOBS

    with TestClient(ai_main.app) as client:
        res = client.get(f"/jobs/{done_id}")
        assert res.status_code == 200
        assert res.json()["status"] == "ready"
        assert res.json()["result"] == {"ok": True}


def test_external_usernames_are_url_encoded(monkeypatch):
    requested_urls: list[str] = []

    async def fake_get(self, url, **kwargs):
        requested_urls.append(url)
        if "lichess.org" in url:
            return httpx.Response(200, text="")
        return httpx.Response(200, json={"archives": []})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    asyncio.run(ai_ingestion.fetch_lichess_games("../admin?x=1"))
    asyncio.run(ai_ingestion.fetch_chesscom_games("../admin?x=1"))

    assert requested_urls[0] == "https://lichess.org/api/games/user/..%2Fadmin%3Fx%3D1"
    assert requested_urls[1] == "https://api.chess.com/pub/player/..%2Fadmin%3Fx%3D1/games/archives"


def test_chesscom_archives_capped_and_batched(monkeypatch):
    sample_pgn = (
        '[Event "Live Chess"]\n'
        '[White "carlsen"]\n'
        '[Black "opp"]\n'
        '[Result "1-0"]\n'
        '[WhiteElo "2800"]\n'
        '[BlackElo "2700"]\n\n'
        "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1-0"
    )
    archives = [f"https://api.chess.com/pub/player/carlsen/games/2024/{m:02d}" for m in range(1, 31)]
    archive_calls: list[str] = []
    in_flight = 0
    max_in_flight = 0

    async def fake_get(self, url, **kwargs):
        nonlocal in_flight, max_in_flight
        if url.endswith("/games/archives"):
            return httpx.Response(200, json={"archives": archives})
        in_flight += 1
        max_in_flight = max(max_in_flight, in_flight)
        archive_calls.append(url)
        try:
            await asyncio.sleep(0.02)
        finally:
            in_flight -= 1
        return httpx.Response(200, json={"games": [{"rules": "chess", "pgn": sample_pgn}]})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    games = asyncio.run(ai_ingestion.fetch_chesscom_games("carlsen", max_games=300))
    assert len(archive_calls) == ai_ingestion.CHESSCOM_MAX_ARCHIVES
    assert archive_calls[:4] == list(reversed(archives))[:4]
    assert max_in_flight >= 2
    assert len(games) == ai_ingestion.CHESSCOM_MAX_ARCHIVES


def test_stockfish_pool_runs_concurrently_and_recovers_on_error(monkeypatch):
    import threading
    from concurrent.futures import ThreadPoolExecutor
    from app.analyzer import StockfishPool

    created: list[object] = []
    lock = threading.Lock()

    class FakeEngine:
        def __init__(self, idx: int) -> None:
            self.idx = idx
            self.quit_calls = 0

        def quit(self) -> None:
            self.quit_calls += 1

    def fake_popen(path: str):
        with lock:
            eng = FakeEngine(len(created))
            created.append(eng)
            return eng

    monkeypatch.setattr(chess.engine.SimpleEngine, "popen_uci", staticmethod(fake_popen))

    pool = StockfishPool(path="fake-sf", size=2)
    barrier = threading.Barrier(2, timeout=2.0)

    def _concurrent_task(eng):
        barrier.wait()
        return eng.idx

    with ThreadPoolExecutor(max_workers=2) as ex:
        f1 = ex.submit(pool.run, _concurrent_task)
        f2 = ex.submit(pool.run, _concurrent_task)
        results = sorted([f1.result(timeout=3.0), f2.result(timeout=3.0)])

    assert results == [0, 1]
    assert len(created) == 2

    attempts = 0

    def _flaky_task(eng):
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise RuntimeError("engine crashed")
        return ("recovered", eng.idx)

    status, second_idx = pool.run(_flaky_task)
    assert status == "recovered"
    assert attempts == 2
    assert any(e.quit_calls == 1 for e in created)

    # Pool spawns a replacement engine to maintain full concurrency after discarding broken one
    with ThreadPoolExecutor(max_workers=2) as ex:
        f1 = ex.submit(pool.run, _concurrent_task)
        f2 = ex.submit(pool.run, _concurrent_task)
        conc = sorted([f1.result(timeout=3.0), f2.result(timeout=3.0)])

    assert len(created) == 3
    assert len(conc) == 2 and conc[0] != conc[1] and second_idx in conc

    pool.shutdown()
    assert all(e.quit_calls == 1 for e in created)


def test_predict_bot_move_runs_neural_and_stockfish_in_parallel(monkeypatch):
    import threading

    cache = ai_bot_engine.get_cache()
    fake_bot = {
        "profile": {
            "estimated_rating": 1500,
            "sources": {"lichess_username": "test"},
            "skill_profile": {"overall_acpl": 40},
            "style_dna": {},
            "raw_features": {},
            "persona_lines": {},
        },
        "opening_book": {"white": {}, "black": {}},
        "adapter_bundle": None,
    }
    monkeypatch.setattr(cache, "get_bot", lambda _id: fake_bot)

    barrier = threading.Barrier(2, timeout=2.0)

    def fake_evaluate_multipv(board, multipv):
        barrier.wait()
        return []

    def fake_predict_neural_probs(**kwargs):
        barrier.wait()
        return {"e2e4": 0.9, "d2d4": 0.1}

    monkeypatch.setattr(cache, "evaluate_multipv", fake_evaluate_multipv)
    monkeypatch.setattr(ai_bot_engine, "predict_neural_probs", fake_predict_neural_probs)

    res = ai_bot_engine.predict_bot_move(
        "parallel-bot",
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        moves_uci=["e2e4"] * 30,
        opponent_elo=1500,
    )
    assert res["move_source"] == "neural_clone"
    assert res["best_move"] in ("e2e4", "d2d4")


def test_train_player_adapter_keeps_newest_positions(tmp_path: Path, monkeypatch):
    import app.neural_model as nm

    class FakeMgr:
        dim_in = 16
        vocab_size = 1880
        all_moves_dict = {"e2e4": 0, "d2d4": 1}

        def ensure_loaded(self):
            return None

        def encode_position(self, fen, es, eo):
            mask = torch.zeros(1880)
            mask[0] = 1.0
            mask[1] = 1.0
            # Encode fen marker into board tensor so we can inspect which games were kept
            marker = 1.0 if fen.startswith("NEWEST") else 0.0
            return torch.full((1, 1), marker), 0, 0, mask

        def extract_features_batch(self, boards, es, eo):
            self.seen_boards = boards.clone()
            n = boards.shape[0]
            return torch.zeros(n, 16), torch.zeros(n, 1880)

    fake_mgr = FakeMgr()
    monkeypatch.setattr(nm.Maia2Manager, "get_instance", staticmethod(lambda: fake_mgr))
    monkeypatch.setattr(nm, "DEVICE", "cuda")  # sets max_positions = 25000

    # Create 2 games newest-first: newest has 20000 moves, oldest has 10000 moves
    newest = ai_ingestion.NormalizedGame(
        source="lichess",
        white="p",
        black="o",
        player_color="white",
        player_elo=1500,
        opponent_elo=1500,
        maia_player_elo=1500,
        maia_opponent_elo=1500,
        result_score=1.0,
        opening_name="",
        eco="",
        moves_uci=["e2e4"] * 40,
        moves_san=["e4"] * 40,
        fens_before=["NEWEST w - - 0 1"] * 40,
    )
    oldest = ai_ingestion.NormalizedGame(
        source="lichess",
        white="p",
        black="o",
        player_color="white",
        player_elo=1500,
        opponent_elo=1500,
        maia_player_elo=1500,
        maia_opponent_elo=1500,
        result_score=1.0,
        opening_name="",
        eco="",
        moves_uci=["e2e4"] * 40,
        moves_san=["e4"] * 40,
        fens_before=["OLDEST w - - 0 1"] * 40,
    )
    # 1300 newest games (26000 white moves) + 50 oldest games (1000 white moves)
    games = [newest] * 1300 + [oldest] * 50
    nm.train_player_adapter(games, tmp_path)
    assert fake_mgr.seen_boards.shape[0] == 25000
    assert float(fake_mgr.seen_boards.min().item()) == 1.0


def test_atomic_torch_save_leaves_no_tmp_file(tmp_path: Path):
    import app.neural_model as nm

    target = tmp_path / "adapter.pt"
    nm._atomic_torch_save({"alpha": 0.5}, target)
    assert target.is_file()
    assert not target.with_suffix(".pt.tmp").exists()
    loaded = torch.load(target, map_location="cpu", weights_only=True)
    assert loaded["alpha"] == 0.5
