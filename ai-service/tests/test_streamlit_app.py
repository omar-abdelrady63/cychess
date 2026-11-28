import json
import sys
from pathlib import Path

from streamlit.testing.v1 import AppTest

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

import app.bot_engine as bot_engine
import app.config as ai_config

APP_FILE = str(AI_SERVICE_ROOT / "streamlit_app.py")


def test_streamlit_app_renders_empty_state(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)

    at = AppTest.from_file(APP_FILE).run(timeout=30)
    assert not at.exception
    assert any("CyChess AI" in t.value for t in at.title)
    assert any("No saved clone bots yet" in msg.value for msg in at.info)


def test_streamlit_app_renders_bot_profile_and_plays_move(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(ai_config, "BOTS_DIR", tmp_path)

    bot_dir = tmp_path / "demo_bot"
    bot_dir.mkdir(parents=True, exist_ok=True)
    profile = {
        "artifact_id": "demo_bot",
        "bot_name": "Demo Clone",
        "estimated_rating": 1480,
        "archetype": "Tactical Attacker",
        "style_summary": "Aggressive tactical style.",
        "games_analyzed": {"total": 20, "total_positions": 540},
        "style_dna": {
            "aggression": 72,
            "tactical_sharpness": 68,
            "trade_appetite": 45,
            "pawn_play": 55,
            "endgame_precision": 61,
        },
        "skill_profile": {
            "overall_acpl": 38.4,
            "best_move_rate": 51.2,
            "blunder_rate": 4.1,
        },
        "openings": {
            "white": [{"name": "Italian Game", "eco": "C50", "games": 10, "win_rate": 60.0}],
            "black": [{"name": "Sicilian Defense", "eco": "B20", "games": 10, "win_rate": 50.0}],
        },
        "neural_metrics": {"positions_used": 540, "val_accuracy": 0.48},
    }
    (bot_dir / "profile.json").write_text(json.dumps(profile), encoding="utf-8")

    def _fake_predict(artifact_id: str, fen: str, moves_uci=None, opponent_elo: int = 1200):
        assert artifact_id == "demo_bot"
        return {
            "best_move": "e7e5",
            "san": "e5",
            "move_source": "opening_book",
            "confidence": 0.9,
            "top_candidates": [{"uci": "e7e5", "san": "e5", "prob": 0.9}],
            "think_time_ms": 400,
            "speech_line": "Classic response.",
        }

    monkeypatch.setattr(bot_engine, "predict_bot_move", _fake_predict)

    at = AppTest.from_file(APP_FILE).run(timeout=30)
    assert not at.exception
    assert any("Demo Clone" in sub.value for sub in at.subheader)

    at.button(key="play_move_btn").click().run(timeout=30)
    assert not at.exception
    moves_uci = list(at.session_state["moves_uci"])
    assert len(moves_uci) == 2
    assert moves_uci[1] == "e7e5"
