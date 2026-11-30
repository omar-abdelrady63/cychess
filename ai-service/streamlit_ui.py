from __future__ import annotations

import asyncio
import json
import os
import shutil
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable

# Keep memory footprint bounded for Streamlit Community Cloud before importing app modules.
os.environ.setdefault("AI_STOCKFISH_POOL_SIZE", "1")
os.environ.setdefault("AI_MAX_CACHED_BOTS", "4")

APP_ROOT = Path(__file__).resolve().parent
if str(APP_ROOT) not in sys.path:
    sys.path.insert(0, str(APP_ROOT))

import chess
import chess.svg
import streamlit as st

import app.analyzer as analyzer
import app.bot_engine as bot_engine
import app.config as ai_config
import app.ingestion as ingestion
import app.neural_model as neural_model


@st.cache_resource(show_spinner="Loading Maia-2 neural engine...")
def load_maia2_manager():
    mgr = neural_model.Maia2Manager.get_instance()
    mgr.ensure_loaded()
    return mgr


def _atomic_write_text(path: Path, content: str) -> None:
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_text(content, encoding="utf-8")
    os.replace(tmp_path, path)


def _run_async(coro: Any) -> Any:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, coro).result()


def _list_bots() -> list[tuple[str, dict[str, Any]]]:
    bots_dir = ai_config.BOTS_DIR
    if not bots_dir.is_dir():
        return []
    items: list[tuple[str, dict[str, Any]]] = []
    for entry in bots_dir.iterdir():
        if not entry.is_dir():
            continue
        profile_path = entry / "profile.json"
        if not profile_path.is_file():
            continue
        try:
            profile = json.loads(profile_path.read_text(encoding="utf-8"))
            if isinstance(profile, dict):
                items.append((entry.name, profile))
        except (OSError, json.JSONDecodeError):
            continue
    items.sort(key=lambda pair: str(pair[1].get("bot_name", pair[0])).lower())
    return items


def _train_clone_bot(
    bot_name: str,
    lichess_username: str | None = None,
    chesscom_username: str | None = None,
    pgn_text: str | None = None,
    pgn_player_username: str | None = None,
    max_games_per_source: int = 100,
    progress_cb: Callable[[int, str], None] | None = None,
) -> tuple[str, dict[str, Any]]:
    def _report(pct: int, msg: str) -> None:
        if progress_cb is not None:
            progress_cb(max(0, min(100, int(pct))), msg)

    artifact_id = str(uuid.uuid4())
    bot_dir = ai_config.resolve_bot_dir(artifact_id)
    bot_dir.mkdir(parents=True, exist_ok=True)

    try:
        _report(10, "Fetching and normalizing player games...")
        games, source_counts = _run_async(
            ingestion.collect_player_games(
                lichess_username=lichess_username or None,
                chesscom_username=chesscom_username or None,
                pgn_text=pgn_text or None,
                pgn_player_username=pgn_player_username or None,
                max_games_per_source=max_games_per_source,
            )
        )

        _report(25, f"Loaded {len(games)} games. Running Stockfish & style profiling...")
        analysis = analyzer.analyze_player_corpus(
            games=games,
            stockfish_path=ai_config.STOCKFISH_PATH,
            progress_cb=lambda pct, msg: _report(pct, msg),
        )

        _report(68, "Loading Maia-2 and training player style adapter...")
        load_maia2_manager()
        neural_metrics = neural_model.train_player_adapter(
            games=games,
            artifact_dir=bot_dir,
            progress_cb=lambda pct, msg: _report(pct, msg),
        )

        style_summary = analysis["_summary_helper"](bot_name)
        opening_book = analysis["opening_book"]
        profile = {
            "artifact_id": artifact_id,
            "bot_name": bot_name,
            "sources": {
                "cychess_username": "",
                "lichess_username": (lichess_username or "").strip(),
                "chesscom_username": (chesscom_username or "").strip(),
                "has_pgn_upload": bool(pgn_text and pgn_text.strip()),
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
        _atomic_write_text(
            bot_dir / "job_status.json",
            json.dumps(
                {
                    "artifact_id": artifact_id,
                    "status": "ready",
                    "progress": {"stage": "ready", "percent": 100, "message": "Player clone bot is ready."},
                    "result": profile,
                    "error": None,
                },
                indent=2,
            ),
        )
        bot_engine.get_cache().evict(artifact_id)
        _report(100, "Player clone bot is ready.")
        return artifact_id, profile
    except Exception:
        shutil.rmtree(bot_dir, ignore_errors=True)
        raise


def _reset_game_state(bot_id: str | None) -> None:
    st.session_state["board_fen"] = chess.STARTING_FEN
    st.session_state["moves_uci"] = []
    st.session_state["last_bot_reply"] = None
    st.session_state["game_bot_id"] = bot_id


def _ensure_game_state(bot_id: str | None) -> None:
    if "board_fen" not in st.session_state or st.session_state.get("game_bot_id") != bot_id:
        _reset_game_state(bot_id)
    st.session_state.setdefault("human_color", "White")
    st.session_state.setdefault("opponent_elo", 1200)
    st.session_state.setdefault("moves_uci", [])
    st.session_state.setdefault("last_bot_reply", None)


def _format_move_history(moves_uci: list[str]) -> str:
    if not moves_uci:
        return "No moves played yet."
    board = chess.Board()
    parts: list[str] = []
    for idx, uci in enumerate(moves_uci):
        move = chess.Move.from_uci(uci)
        san = board.san(move)
        if idx % 2 == 0:
            parts.append(f"{idx // 2 + 1}. {san}")
        else:
            parts.append(san)
        board.push(move)
    return " ".join(parts)


def main() -> None:
    st.set_page_config(page_title="CyChess AI — Player Clone Lab", page_icon="♟️", layout="wide")
    st.title("♟️ CyChess AI — Player Clone Lab")
    st.caption("Train Maia-2 + Stockfish player-clone bots from Lichess, Chess.com, or PGN games and play against them.")

    bots = _list_bots()
    bot_map = dict(bots)

    with st.sidebar:
        st.header("Engine Status")
        mgr = neural_model.Maia2Manager.get_instance()
        maia_loaded = mgr.model is not None
        st.write(f"**Device:** `{ai_config.DEVICE}`")
        st.write(f"**Stockfish:** {'Ready' if ai_config.STOCKFISH_PATH else 'Unavailable (neural-only fallback)'}")
        st.write(f"**Maia-2:** {'Loaded' if maia_loaded else 'Lazy (loads on demand)'}")
        if not maia_loaded and st.button("Preload Maia-2", use_container_width=True):
            load_maia2_manager()
            st.rerun()

        st.divider()
        st.header("Saved Clones")
        selected_bot_id: str | None = None
        if bots:
            bot_ids = [bid for bid, _ in bots]
            current_id = st.session_state.get("selected_bot_id")
            if current_id not in bot_map:
                st.session_state["selected_bot_id"] = bot_ids[0]
            selected_bot_id = st.selectbox(
                "Select a bot",
                options=bot_ids,
                key="selected_bot_id",
                format_func=lambda bid: f"{bot_map[bid].get('bot_name', bid)} ({bot_map[bid].get('estimated_rating', '?')} Elo)",
            )
            if st.button("Delete Selected Bot", use_container_width=True):
                target_dir = ai_config.resolve_bot_dir(selected_bot_id)
                bot_engine.get_cache().evict(selected_bot_id)
                shutil.rmtree(target_dir, ignore_errors=True)
                st.session_state.pop("selected_bot_id", None)
                _reset_game_state(None)
                st.rerun()
        else:
            st.info("No saved clone bots yet. Train one in the first tab.")

    selected_profile = bot_map.get(selected_bot_id) if selected_bot_id else None

    tab_train, tab_profile, tab_play = st.tabs(["Train Clone", "Profile & Style DNA", "Play vs Clone"])

    with tab_train:
        st.subheader("Train a Player Clone")
        with st.form("train_bot_form"):
            bot_name = st.text_input("Bot Name *", max_chars=60, placeholder="e.g. Tal Clone")
            col1, col2 = st.columns(2)
            with col1:
                lichess_username = st.text_input("Lichess Username", placeholder="e.g. DrNykterstein")
            with col2:
                chesscom_username = st.text_input("Chess.com Username", placeholder="e.g. MagnusCarlsen")

            pgn_file = st.file_uploader("Upload PGN file", type=["pgn", "txt"])
            pgn_text_area = st.text_area("Or paste PGN games", height=150)
            pgn_player_username = st.text_input(
                "Player name inside PGN (optional)",
                placeholder="Required if PGN has multiple players",
            )
            max_games_per_source = st.slider("Max games per source", min_value=10, max_value=500, value=100, step=10)
            submitted = st.form_submit_button("Train Clone Bot", type="primary")

        if submitted:
            clean_name = bot_name.strip()
            uploaded_pgn = pgn_file.getvalue().decode("utf-8", errors="ignore") if pgn_file is not None else ""
            combined_pgn = "\n\n".join(part for part in (uploaded_pgn.strip(), pgn_text_area.strip()) if part)
            has_source = any(
                [
                    bool(lichess_username.strip()),
                    bool(chesscom_username.strip()),
                    bool(combined_pgn),
                ]
            )
            if not clean_name:
                st.error("Please enter a bot name.")
            elif not has_source:
                st.error("Provide at least one game source (Lichess, Chess.com, or PGN).")
            else:
                progress_bar = st.progress(5, text="Starting training pipeline...")
                status_placeholder = st.empty()

                def _on_progress(pct: int, msg: str) -> None:
                    progress_bar.progress(pct, text=msg)
                    status_placeholder.caption(msg)

                try:
                    artifact_id, profile = _train_clone_bot(
                        bot_name=clean_name,
                        lichess_username=lichess_username.strip() or None,
                        chesscom_username=chesscom_username.strip() or None,
                        pgn_text=combined_pgn or None,
                        pgn_player_username=pgn_player_username.strip() or None,
                        max_games_per_source=max_games_per_source,
                        progress_cb=_on_progress,
                    )
                except Exception as exc:
                    st.error(f"Training failed: {exc}")
                else:
                    st.session_state["selected_bot_id"] = artifact_id
                    _reset_game_state(artifact_id)
                    st.success(f"Trained **{profile['bot_name']}** ({profile['estimated_rating']} Elo).")
                    st.rerun()

    with tab_profile:
        if not selected_profile:
            st.info("Train or select a clone bot to inspect its style DNA and opening repertoire.")
        else:
            st.subheader(f"{selected_profile['bot_name']} — {selected_profile.get('archetype', 'Clone')}")
            if selected_profile.get("style_summary"):
                st.write(selected_profile["style_summary"])

            games_info = selected_profile.get("games_analyzed") or {}
            skill = selected_profile.get("skill_profile") or {}
            m1, m2, m3, m4, m5, m6 = st.columns(6)
            m1.metric("Estimated Rating", selected_profile.get("estimated_rating", "—"))
            m2.metric("Games Analyzed", games_info.get("total", "—"))
            m3.metric("Positions", games_info.get("total_positions", "—"))
            m4.metric("Overall ACPL", skill.get("overall_acpl", "—"))
            m5.metric("Best Move %", f"{skill.get('best_move_rate', 0)}%")
            m6.metric("Blunder %", f"{skill.get('blunder_rate', 0)}%")

            dna = selected_profile.get("style_dna") or {}
            if dna:
                st.markdown("#### 5-Dimension Style DNA")
                dna_chart = {
                    "Aggression": dna.get("aggression", 0),
                    "Tactical Sharpness": dna.get("tactical_sharpness", 0),
                    "Trade Appetite": dna.get("trade_appetite", 0),
                    "Pawn Play": dna.get("pawn_play", 0),
                    "Endgame Precision": dna.get("endgame_precision", 0),
                }
                st.bar_chart(dna_chart)

            openings = selected_profile.get("openings") or {}
            oc1, oc2 = st.columns(2)
            with oc1:
                st.markdown("#### Top White Openings")
                white_ops = openings.get("white") or []
                if white_ops:
                    st.dataframe(white_ops, use_container_width=True, hide_index=True)
                else:
                    st.caption("No White opening data available.")
            with oc2:
                st.markdown("#### Top Black Openings")
                black_ops = openings.get("black") or []
                if black_ops:
                    st.dataframe(black_ops, use_container_width=True, hide_index=True)
                else:
                    st.caption("No Black opening data available.")

            with st.expander("Neural Adapter Metrics"):
                st.json(selected_profile.get("neural_metrics") or {})

    with tab_play:
        if not selected_profile or not selected_bot_id:
            st.info("Train or select a clone bot to start a game.")
        else:
            _ensure_game_state(selected_bot_id)
            board = chess.Board(st.session_state["board_fen"])
            moves_uci: list[str] = list(st.session_state["moves_uci"])

            ctrl1, ctrl2, ctrl3, ctrl4 = st.columns([1.2, 1.8, 1, 1])
            with ctrl1:
                human_color = st.radio("Play as", ["White", "Black"], horizontal=True, key="human_color")
            with ctrl2:
                opponent_elo = st.slider("Opponent Elo", min_value=600, max_value=2400, value=1200, step=50, key="opponent_elo")
            with ctrl3:
                if st.button("New Game", use_container_width=True):
                    _reset_game_state(selected_bot_id)
                    st.rerun()
            with ctrl4:
                if st.button("Undo", use_container_width=True, disabled=len(moves_uci) == 0):
                    trim = 2 if len(moves_uci) >= 2 else 1
                    remaining = moves_uci[:-trim]
                    rebuilt = chess.Board()
                    for u in remaining:
                        rebuilt.push(chess.Move.from_uci(u))
                    st.session_state["moves_uci"] = remaining
                    st.session_state["board_fen"] = rebuilt.fen()
                    st.session_state["last_bot_reply"] = None
                    st.rerun()

            human_turn_color = chess.WHITE if human_color == "White" else chess.BLACK
            last_move = chess.Move.from_uci(moves_uci[-1]) if moves_uci else None

            board_col, info_col = st.columns([1.15, 1])
            with board_col:
                svg = chess.svg.board(
                    board,
                    orientation=human_turn_color,
                    lastmove=last_move,
                    size=420,
                )
                st.markdown(f'<div style="max-width:440px">{svg}</div>', unsafe_allow_html=True)

            with info_col:
                st.markdown(f"#### Playing vs {selected_profile['bot_name']}")
                if board.is_game_over():
                    outcome = board.outcome()
                    result_str = outcome.result() if outcome else "*"
                    reason = outcome.termination.name.replace("_", " ").title() if outcome else "Finished"
                    st.success(f"Game Over — **{result_str}** ({reason})")
                elif board.turn == human_turn_color:
                    legal_moves = list(board.legal_moves)
                    move_labels = [f"{board.san(m)} ({m.uci()})" for m in legal_moves]
                    chosen_idx = st.selectbox(
                        "Choose your move",
                        options=list(range(len(legal_moves))),
                        format_func=lambda idx: move_labels[idx],
                        key="human_move_select",
                    )
                    if st.button("Play Move", type="primary", key="play_move_btn", use_container_width=True):
                        human_move = legal_moves[chosen_idx]
                        board.push(human_move)
                        moves_uci.append(human_move.uci())
                        st.session_state["board_fen"] = board.fen()
                        st.session_state["moves_uci"] = moves_uci

                        if not board.is_game_over():
                            reply = bot_engine.predict_bot_move(
                                artifact_id=selected_bot_id,
                                fen=board.fen(),
                                moves_uci=list(moves_uci),
                                opponent_elo=int(opponent_elo),
                            )
                            bot_move = chess.Move.from_uci(reply["best_move"])
                            board.push(bot_move)
                            moves_uci.append(bot_move.uci())
                            st.session_state["board_fen"] = board.fen()
                            st.session_state["moves_uci"] = moves_uci
                            st.session_state["last_bot_reply"] = reply
                        st.rerun()
                else:
                    st.info("It is the bot's turn to move.")
                    if st.button("Ask Bot to Move", type="primary", key="bot_move_btn", use_container_width=True):
                        reply = bot_engine.predict_bot_move(
                            artifact_id=selected_bot_id,
                            fen=board.fen(),
                            moves_uci=list(moves_uci),
                            opponent_elo=int(opponent_elo),
                        )
                        bot_move = chess.Move.from_uci(reply["best_move"])
                        board.push(bot_move)
                        moves_uci.append(bot_move.uci())
                        st.session_state["board_fen"] = board.fen()
                        st.session_state["moves_uci"] = moves_uci
                        st.session_state["last_bot_reply"] = reply
                        st.rerun()

                last_reply = st.session_state.get("last_bot_reply")
                if last_reply:
                    st.divider()
                    st.markdown(
                        f"**Last Bot Move:** `{last_reply.get('san', last_reply.get('best_move'))}` "
                        f"· Source: `{last_reply.get('move_source', 'unknown')}` "
                        f"· Confidence: `{round(float(last_reply.get('confidence', 0.0)) * 100, 1)}%`"
                    )
                    if last_reply.get("speech_line"):
                        st.caption(f"💬 \"{last_reply['speech_line']}\"")
                    candidates = last_reply.get("top_candidates") or []
                    if candidates:
                        st.dataframe(candidates, use_container_width=True, hide_index=True)

                st.divider()
                st.markdown("**Move History**")
                st.code(_format_move_history(moves_uci), language=None)


if __name__ == "__main__":
    main()
