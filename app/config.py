import os
import re
import shutil
from pathlib import Path
import torch

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("AI_DATA_DIR", str(BASE_DIR / "data"))).resolve()
BOTS_DIR = DATA_DIR / "bots"
MAIA2_DIR = DATA_DIR / "maia2_models"
AI_INTERNAL_TOKEN = os.getenv("AI_INTERNAL_TOKEN", "").strip()
_ARTIFACT_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")

BOTS_DIR.mkdir(parents=True, exist_ok=True)
MAIA2_DIR.mkdir(parents=True, exist_ok=True)


def resolve_bot_dir(artifact_id: str) -> Path:
    """Validate artifact_id and resolve its directory strictly inside BOTS_DIR."""
    clean = (artifact_id or "").strip()
    if not _ARTIFACT_ID_RE.fullmatch(clean):
        raise ValueError("Invalid artifact_id")
    bots_root = BOTS_DIR.resolve()
    bot_dir = (bots_root / clean).resolve()
    if bot_dir.parent != bots_root:
        raise ValueError("Invalid artifact_id")
    return bot_dir


def resolve_stockfish_path() -> str | None:
    candidates = [
        os.getenv("STOCKFISH_PATH"),
        shutil.which("stockfish"),
        str(BASE_DIR / "bin" / "stockfish.exe"),
        str(BASE_DIR / "bin" / "stockfish"),
        "/usr/games/stockfish",
        "/usr/local/bin/stockfish",
        "/usr/bin/stockfish",
    ]
    for cand in candidates:
        if cand and Path(cand).is_file():
            return str(Path(cand).resolve())
    return None


STOCKFISH_PATH = resolve_stockfish_path()
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
