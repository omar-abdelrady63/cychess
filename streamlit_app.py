from __future__ import annotations

import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

os.environ.setdefault("AI_STOCKFISH_POOL_SIZE", "1")
os.environ.setdefault("AI_MAX_CACHED_BOTS", "4")

APP_ROOT = Path(__file__).resolve().parent
if str(APP_ROOT) not in sys.path:
    sys.path.insert(0, str(APP_ROOT))

from fastapi import FastAPI
import streamlit as st
from streamlit.runtime.scriptrunner_utils.script_run_context import get_script_run_ctx

from app.main import lifespan as api_lifespan, register_api
from streamlit_ui import load_maia2_manager, main

if get_script_run_ctx() is not None:
    main()
else:
    ui_app = st.App(str(APP_ROOT / "streamlit_ui.py"))
    _ui_lifespan = ui_app.lifespan()

    @asynccontextmanager
    async def _combined_lifespan(fastapi_app: FastAPI):
        async with _ui_lifespan(fastapi_app):
            async with api_lifespan(fastapi_app):
                yield

    app = FastAPI(
        title="CyChess Player-Clone AI Service",
        version="1.0.0",
        lifespan=_combined_lifespan,
    )
    register_api(app)
    app.mount("/", ui_app)
