from __future__ import annotations

import asyncio
import hmac
import json
import os
import shutil
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .analyzer import analyze_player_corpus
from .bot_engine import get_cache, predict_bot_move
from .config import AI_INTERNAL_TOKEN, DEVICE, STOCKFISH_PATH, resolve_bot_dir
from .ingestion import collect_player_games
from .neural_model import Maia2Manager, train_player_adapter


class TrainRequest(BaseModel):
    artifact_id: str | None = None
    bot_name: str = Field(..., min_length=1, max_length=60)
    lichess_username: str | None = None
    chesscom_username: str | None = None
    cychess_username: str | None = None
    cychess_games: list[dict[str, Any]] | None = None
    pgn_text: str | None = None
    pgn_player_username: str | None = None
    max_games_per_source: int = Field(default=300, ge=10, le=1500)


class MoveRequest(BaseModel):
    fen: str
    moves_uci: list[str] = Field(default_factory=list)
    opponent_elo: int = 1200
    profile_fallback: dict[str, Any] | None = None


_JOBS_LOCK = threading.Lock()
_JOBS: dict[str, dict[str, Any]] = {}
_ACTIVE_TRAINING: set[str] = set()
_EXECUTOR = ThreadPoolExecutor(max_workers=2)


def _atomic_write_text(path: Path, content: str) -> None:
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_text(content, encoding="utf-8")
    os.replace(tmp_path, path)


def _safe_bot_dir(artifact_id: str) -> Path:
    try:
        return resolve_bot_dir(artifact_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid artifact_id")


def _save_job_status(artifact_id: str, payload: dict[str, Any]) -> None:
    bot_dir = resolve_bot_dir(artifact_id)
    bot_dir.mkdir(parents=True, exist_ok=True)
    _atomic_write_text(bot_dir / "job_status.json", json.dumps(payload, indent=2))
    with _JOBS_LOCK:
        if payload.get("status") in ("ready", "failed"):
            _JOBS.pop(artifact_id, None)
        else:
            _JOBS[artifact_id] = payload


def _update_progress(artifact_id: str, stage: str, percent: int, message: str) -> None:
    _save_job_status(
        artifact_id,
        {
            "artifact_id": artifact_id,
            "status": "training",
            "progress": {"stage": stage, "percent": percent, "message": message},
            "result": None,
            "error": None,
        },
    )


def _run_training_pipeline(artifact_id: str, req: TrainRequest) -> None:
    bot_dir = resolve_bot_dir(artifact_id)
    bot_dir.mkdir(parents=True, exist_ok=True)

    try:
        _update_progress(artifact_id, "fetching", 10, "Fetching and normalizing player games...")

        games, source_counts = asyncio.run(
            collect_player_games(
                lichess_username=req.lichess_username,
                chesscom_username=req.chesscom_username,
                cychess_username=req.cychess_username,
                cychess_games=req.cychess_games,
                pgn_text=req.pgn_text,
                pgn_player_username=req.pgn_player_username,
                max_games_per_source=req.max_games_per_source,
            )
        )

        _update_progress(
            artifact_id,
            "analyzing",
            25,
            f"Loaded {len(games)} games. Running Stockfish & style profiling...",
        )

        analysis = analyze_player_corpus(
            games=games,
            stockfish_path=STOCKFISH_PATH,
            progress_cb=lambda pct, msg: _update_progress(artifact_id, "analyzing", pct, msg),
        )

        _update_progress(artifact_id, "training", 68, "Preparing Maia-2 neural embeddings...")

        neural_metrics = train_player_adapter(
            games=games,
            artifact_dir=bot_dir,
            progress_cb=lambda pct, msg: _update_progress(artifact_id, "training", pct, msg),
        )

        style_summary = analysis["_summary_helper"](req.bot_name)
        opening_book = analysis["opening_book"]

        profile = {
            "artifact_id": artifact_id,
            "bot_name": req.bot_name,
            "sources": {
                "cychess_username": req.cychess_username or "",
                "lichess_username": req.lichess_username or "",
                "chesscom_username": req.chesscom_username or "",
                "has_pgn_upload": bool(req.pgn_text and req.pgn_text.strip()),
            },
            "games_analyzed": {
                "total": len(games),
                "cychess": source_counts.get("cychess", 0),
                "lichess": source_counts.get("lichess", 0),
                "chesscom": source_counts.get("chesscom", 0),
                "pgn": source_counts.get("pgn", 0),
                "total_positions": analysis["total_player_moves"],
            },
            "estimated_rating": analysis["estimated_rating"],
            "archetype": analysis["archetype"],
            "style_summary": style_summary,
            "style_dna": analysis["style_dna"],
            "skill_profile": analysis["skill_profile"],
            "openings": analysis["openings"],
            "raw_features": analysis["raw_features"],
            "neural_metrics": neural_metrics,
            "persona_lines": analysis["persona_lines"],
        }

        _atomic_write_text(bot_dir / "opening_book.json", json.dumps(opening_book))
        _atomic_write_text(bot_dir / "profile.json", json.dumps(profile, indent=2))
        get_cache().evict(artifact_id)

        _save_job_status(
            artifact_id,
            {
                "artifact_id": artifact_id,
                "status": "ready",
                "progress": {"stage": "ready", "percent": 100, "message": "Player clone bot is ready."},
                "result": profile,
                "error": None,
            },
        )
    except Exception as exc:
        _save_job_status(
            artifact_id,
            {
                "artifact_id": artifact_id,
                "status": "failed",
                "progress": {"stage": "failed", "percent": 100, "message": str(exc)},
                "result": None,
                "error": str(exc),
            },
        )
    finally:
        with _JOBS_LOCK:
            _ACTIVE_TRAINING.discard(artifact_id)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    def _warmup_maia2() -> None:
        try:
            Maia2Manager.get_instance().ensure_loaded()
        except Exception as exc:
            print(f"[ai-service] Deferred Maia-2 load error: {exc}")

    threading.Thread(target=_warmup_maia2, daemon=True).start()
    yield
    get_cache().shutdown()
    _EXECUTOR.shutdown(wait=False)


api_router = APIRouter()


@api_router.get("/health")
def health() -> dict[str, Any]:
    mgr = Maia2Manager.get_instance()
    return {
        "status": "ok",
        "device": DEVICE,
        "maia2_loaded": mgr.model is not None,
        "stockfish_available": bool(STOCKFISH_PATH),
    }


@api_router.post("/jobs/train")
def start_training_job(req: TrainRequest) -> dict[str, Any]:
    has_source = any(
        [
            bool(req.lichess_username and req.lichess_username.strip()),
            bool(req.chesscom_username and req.chesscom_username.strip()),
            bool(req.cychess_games),
            bool(req.pgn_text and req.pgn_text.strip()),
        ]
    )
    if not has_source:
        raise HTTPException(status_code=400, detail="Provide at least one game source (Lichess, Chess.com, CyChess, or PGN).")

    artifact_id = (req.artifact_id or str(uuid.uuid4())).strip()
    _safe_bot_dir(artifact_id)
    with _JOBS_LOCK:
        if artifact_id in _ACTIVE_TRAINING:
            raise HTTPException(status_code=409, detail="Bot is already training.")
        _ACTIVE_TRAINING.add(artifact_id)

    try:
        _update_progress(artifact_id, "queued", 5, "Training job queued...")
        _EXECUTOR.submit(_run_training_pipeline, artifact_id, req)
    except Exception:
        with _JOBS_LOCK:
            _ACTIVE_TRAINING.discard(artifact_id)
        raise
    return {"artifact_id": artifact_id, "status": "training"}


@api_router.get("/jobs/{artifact_id}")
def get_job_status(artifact_id: str) -> dict[str, Any]:
    bot_dir = _safe_bot_dir(artifact_id)
    with _JOBS_LOCK:
        if artifact_id in _JOBS:
            return _JOBS[artifact_id]
        is_active = artifact_id in _ACTIVE_TRAINING

    status_file = bot_dir / "job_status.json"
    if status_file.is_file():
        data = json.loads(status_file.read_text(encoding="utf-8"))
        if data.get("status") == "training" and not is_active:
            failed_payload = {
                "artifact_id": artifact_id,
                "status": "failed",
                "progress": {"stage": "failed", "percent": 100, "message": "Training interrupted by service restart"},
                "result": None,
                "error": "Training interrupted by service restart",
            }
            _atomic_write_text(status_file, json.dumps(failed_payload, indent=2))
            return failed_payload
        return data

    profile_file = bot_dir / "profile.json"
    if profile_file.is_file():
        profile = json.loads(profile_file.read_text(encoding="utf-8"))
        return {
            "artifact_id": artifact_id,
            "status": "ready",
            "progress": {"stage": "ready", "percent": 100, "message": "Ready"},
            "result": profile,
            "error": None,
        }

    raise HTTPException(status_code=404, detail="Training job not found.")


@api_router.get("/bots/{artifact_id}")
def get_bot_profile(artifact_id: str) -> dict[str, Any]:
    bot_dir = _safe_bot_dir(artifact_id)
    profile_file = bot_dir / "profile.json"
    if not profile_file.is_file():
        raise HTTPException(status_code=404, detail="Bot profile not found.")
    return json.loads(profile_file.read_text(encoding="utf-8"))


@api_router.post("/bots/{artifact_id}/move")
def get_bot_move(artifact_id: str, req: MoveRequest) -> dict[str, Any]:
    bot_dir = _safe_bot_dir(artifact_id)
    profile_path = bot_dir / "profile.json"
    if not profile_path.is_file() and isinstance(req.profile_fallback, dict):
        bot_dir.mkdir(parents=True, exist_ok=True)
        _atomic_write_text(profile_path, json.dumps(req.profile_fallback, indent=2))
    try:
        return predict_bot_move(
            artifact_id=artifact_id,
            fen=req.fen,
            moves_uci=req.moves_uci,
            opponent_elo=req.opponent_elo,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Move generation failed: {exc}")


@api_router.delete("/bots/{artifact_id}")
def delete_bot_artifact(artifact_id: str) -> dict[str, Any]:
    bot_dir = _safe_bot_dir(artifact_id)
    with _JOBS_LOCK:
        _JOBS.pop(artifact_id.strip(), None)
    get_cache().evict(artifact_id)
    if bot_dir.is_dir():
        shutil.rmtree(bot_dir, ignore_errors=True)
    return {"success": True, "artifact_id": artifact_id}


def register_api(target_app: FastAPI) -> None:
    @target_app.middleware("http")
    async def verify_internal_token(request: Request, call_next):
        token = os.getenv("AI_INTERNAL_TOKEN", AI_INTERNAL_TOKEN).strip()
        path = request.url.path
        protected = path.startswith(("/jobs", "/bots", "/~/+/jobs", "/~/+/bots"))
        if token and protected:
            supplied = request.headers.get("x-internal-token", "")
            if not hmac.compare_digest(supplied, token):
                return JSONResponse(status_code=401, content={"detail": "Unauthorized"})
        return await call_next(request)

    target_app.include_router(api_router)
    target_app.include_router(api_router, prefix="/~/+", include_in_schema=False)


app = FastAPI(title="CyChess Player-Clone AI Service", version="1.0.0", lifespan=lifespan)
register_api(app)
