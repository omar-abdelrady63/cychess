from __future__ import annotations

import asyncio
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

import chess
import chess.pgn
import httpx

LICHESS_HEADERS = {
    "Accept": "application/x-chess-pgn",
    "User-Agent": "CyChessAI/1.0 (https://github.com/omar-abdelrady63/cychess)",
}
CHESSCOM_HEADERS = {
    "User-Agent": "CyChessAI/1.0 (https://github.com/omar-abdelrady63/cychess)",
}
CHESSCOM_MAX_ARCHIVES = 24
CHESSCOM_BATCH_SIZE = 4

CLK_REGEX = re.compile(r"\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]")


@dataclass
class NormalizedGame:
    source: str  # "lichess" | "chesscom" | "cychess" | "pgn"
    white: str
    black: str
    player_color: str  # "white" | "black"
    player_elo: int
    opponent_elo: int
    maia_player_elo: int
    maia_opponent_elo: int
    result_score: float  # 1.0 win, 0.5 draw, 0.0 loss (from player's perspective)
    opening_name: str
    eco: str
    moves_uci: list[str]
    moves_san: list[str]
    fens_before: list[str]
    clocks_sec: list[float | None] = field(default_factory=list)
    has_real_elo: bool = True


def _parse_int_elo(val: Any, default: int = 1200) -> tuple[int, bool]:
    try:
        parsed = int(str(val).strip())
        if 100 <= parsed <= 3500:
            return parsed, True
    except (ValueError, TypeError):
        pass
    return default, False


def _result_to_score(result_str: str | None, player_color: str) -> float:
    if not result_str:
        return 0.5
    r = result_str.strip().lower()
    if r in ("1-0", "white_win"):
        return 1.0 if player_color == "white" else 0.0
    if r in ("0-1", "black_win"):
        return 1.0 if player_color == "black" else 0.0
    return 0.5


def _parse_clock_seconds(node: chess.pgn.GameNode) -> float | None:
    try:
        clk = node.clock()
        if clk is not None:
            return float(clk)
    except Exception:
        pass
    if node.comment:
        m = CLK_REGEX.search(node.comment)
        if m:
            hrs = int(m.group(1) or 0)
            mins = int(m.group(2))
            secs = float(m.group(3))
            return hrs * 3600.0 + mins * 60.0 + secs
    return None


def _extract_pgn_game(
    game: chess.pgn.Game,
    source: str,
    player_color: str,
    elo_offset_for_maia: int = 0,
) -> NormalizedGame | None:
    headers = game.headers
    variant = headers.get("Variant", "").strip()
    if variant not in ("", "Standard", "From Position"):
        return None
    if headers.get("SetUp") == "1" and headers.get("FEN"):
        # Skip non-standard starting positions (e.g. Chess960 / odds)
        if headers.get("FEN").split()[:4] != chess.STARTING_FEN.split()[:4]:
            return None

    board = game.board()
    moves_uci: list[str] = []
    moves_san: list[str] = []
    fens_before: list[str] = []
    clocks_sec: list[float | None] = []

    node = game
    while node.variations:
        next_node = node.variation(0)
        move = next_node.move
        if move not in board.legal_moves:
            return None
        fens_before.append(board.fen())
        moves_san.append(board.san(move))
        moves_uci.append(move.uci())
        clocks_sec.append(_parse_clock_seconds(next_node))
        board.push(move)
        node = next_node

    if len(moves_uci) < 6:
        return None

    white = headers.get("White", "White")
    black = headers.get("Black", "Black")
    white_elo, w_ok = _parse_int_elo(headers.get("WhiteElo"), 1200)
    black_elo, b_ok = _parse_int_elo(headers.get("BlackElo"), 1200)

    player_elo = white_elo if player_color == "white" else black_elo
    opponent_elo = black_elo if player_color == "white" else white_elo
    has_real_elo = w_ok if player_color == "white" else b_ok

    maia_player_elo = player_elo + elo_offset_for_maia
    maia_opponent_elo = opponent_elo + elo_offset_for_maia

    opening_name = headers.get("Opening", "").strip()
    eco = headers.get("ECO", "").strip()
    result_score = _result_to_score(headers.get("Result"), player_color)

    return NormalizedGame(
        source=source,
        white=white,
        black=black,
        player_color=player_color,
        player_elo=player_elo,
        opponent_elo=opponent_elo,
        maia_player_elo=maia_player_elo,
        maia_opponent_elo=maia_opponent_elo,
        result_score=result_score,
        opening_name=opening_name,
        eco=eco,
        moves_uci=moves_uci,
        moves_san=moves_san,
        fens_before=fens_before,
        clocks_sec=clocks_sec,
        has_real_elo=has_real_elo,
    )


def _match_player_color(white: str, black: str, target_username: str) -> str | None:
    target = target_username.strip().lower()
    w = (white or "").strip().lower()
    b = (black or "").strip().lower()
    if w == target:
        return "white"
    if b == target:
        return "black"
    if target and target in w and target not in b:
        return "white"
    if target and target in b and target not in w:
        return "black"
    return None


async def fetch_lichess_games(username: str, max_games: int = 300) -> list[NormalizedGame]:
    clean_user = username.strip()
    if not clean_user:
        raise ValueError("Lichess username is required.")
    url = f"https://lichess.org/api/games/user/{quote(clean_user, safe='')}"
    params = {
        "max": max_games,
        "pgnInJson": "false",
        "clocks": "true",
        "opening": "true",
        "perfType": "ultraBullet,bullet,blitz,rapid,classical",
    }

    async with httpx.AsyncClient(timeout=45.0, follow_redirects=True) as client:
        resp = await client.get(url, params=params, headers=LICHESS_HEADERS)
        if resp.status_code == 404:
            raise ValueError(f"Lichess user '{clean_user}' not found.")
        if resp.status_code == 429:
            raise ValueError("Lichess rate limit reached. Please retry in a moment.")
        if resp.status_code >= 400:
            raise ValueError(f"Lichess API error (HTTP {resp.status_code}).")
        pgn_text = resp.text

    games: list[NormalizedGame] = []
    pgn_io = io.StringIO(pgn_text)
    while len(games) < max_games:
        game = chess.pgn.read_game(pgn_io)
        if game is None:
            break
        color = _match_player_color(
            game.headers.get("White", ""),
            game.headers.get("Black", ""),
            clean_user,
        )
        if not color:
            continue
        # Maia-2 was trained on Lichess Elo ratings directly
        norm = _extract_pgn_game(game, source="lichess", player_color=color, elo_offset_for_maia=0)
        if norm:
            games.append(norm)
    return games


async def fetch_chesscom_games(username: str, max_games: int = 300) -> list[NormalizedGame]:
    clean_user = username.strip().lower()
    if not clean_user:
        raise ValueError("Chess.com username is required.")
    archives_url = f"https://api.chess.com/pub/player/{quote(clean_user, safe='')}/games/archives"

    async with httpx.AsyncClient(timeout=45.0, follow_redirects=True) as client:
        arch_resp = await client.get(archives_url, headers=CHESSCOM_HEADERS)
        if arch_resp.status_code == 404:
            raise ValueError(f"Chess.com user '{username.strip()}' not found.")
        if arch_resp.status_code == 429:
            raise ValueError("Chess.com rate limit reached. Please retry in a moment.")
        if arch_resp.status_code >= 400:
            raise ValueError(f"Chess.com API error (HTTP {arch_resp.status_code}).")

        archives = arch_resp.json().get("archives", [])
        if not archives:
            return []

        recent_archives = list(reversed(archives))[:CHESSCOM_MAX_ARCHIVES]
        games: list[NormalizedGame] = []
        # Fetch most recent archives first in bounded concurrent batches
        for i in range(0, len(recent_archives), CHESSCOM_BATCH_SIZE):
            if len(games) >= max_games:
                break
            batch = recent_archives[i : i + CHESSCOM_BATCH_SIZE]
            responses = await asyncio.gather(
                *(client.get(url, headers=CHESSCOM_HEADERS) for url in batch),
                return_exceptions=True,
            )
            for m_resp in responses:
                if len(games) >= max_games:
                    break
                if isinstance(m_resp, Exception) or m_resp.status_code != 200:
                    continue
                raw_games = m_resp.json().get("games", [])
                for g in reversed(raw_games):
                    if len(games) >= max_games:
                        break
                    if g.get("rules") != "chess" or not g.get("pgn"):
                        continue
                    parsed = chess.pgn.read_game(io.StringIO(g["pgn"]))
                    if parsed is None:
                        continue
                    color = _match_player_color(
                        parsed.headers.get("White", ""),
                        parsed.headers.get("Black", ""),
                        clean_user,
                    )
                    if not color:
                        continue
                    # Chess.com ratings tend to be ~120 pts lower than Lichess in club range
                    norm = _extract_pgn_game(parsed, source="chesscom", player_color=color, elo_offset_for_maia=120)
                    if norm:
                        games.append(norm)
    return games


def parse_cychess_games(cychess_games: list[dict[str, Any]], target_username: str) -> list[NormalizedGame]:
    results: list[NormalizedGame] = []
    for item in cychess_games or []:
        player_color = item.get("player_color")
        if player_color not in ("white", "black"):
            continue
        player_elo, p_ok = _parse_int_elo(item.get("player_elo"), 1200)
        opponent_elo, _ = _parse_int_elo(item.get("opponent_elo"), 1200)
        result_score = _result_to_score(item.get("result"), player_color)

        raw_moves = item.get("moves") or []
        moves_uci: list[str] = []
        moves_san: list[str] = []
        fens_before: list[str] = []
        clocks_sec: list[float | None] = []

        if raw_moves:
            board = chess.Board()
            valid = True
            for m in raw_moves:
                fens_before.append(board.fen())
                san_str = m.get("san")
                move_obj = None
                if san_str:
                    try:
                        move_obj = board.parse_san(san_str)
                    except ValueError:
                        move_obj = None
                if move_obj is None and m.get("from") and m.get("to"):
                    try:
                        uci_guess = f"{m['from']}{m['to']}{m.get('promotion', '')}"
                        move_obj = chess.Move.from_uci(uci_guess)
                        if move_obj not in board.legal_moves:
                            move_obj = None
                    except ValueError:
                        move_obj = None
                if move_obj is None or move_obj not in board.legal_moves:
                    valid = False
                    break
                moves_san.append(board.san(move_obj))
                moves_uci.append(move_obj.uci())
                clocks_sec.append(None)
                board.push(move_obj)
            if valid and len(moves_uci) >= 6:
                results.append(
                    NormalizedGame(
                        source="cychess",
                        white=target_username if player_color == "white" else "Opponent",
                        black=target_username if player_color == "black" else "Opponent",
                        player_color=player_color,
                        player_elo=player_elo,
                        opponent_elo=opponent_elo,
                        maia_player_elo=player_elo + 120,
                        maia_opponent_elo=opponent_elo + 120,
                        result_score=result_score,
                        opening_name="",
                        eco="",
                        moves_uci=moves_uci,
                        moves_san=moves_san,
                        fens_before=fens_before,
                        clocks_sec=clocks_sec,
                        has_real_elo=p_ok,
                    )
                )
                continue

        pgn_str = item.get("pgn") or ""
        if pgn_str.strip():
            parsed = chess.pgn.read_game(io.StringIO(pgn_str))
            if parsed:
                norm = _extract_pgn_game(
                    parsed,
                    source="cychess",
                    player_color=player_color,
                    elo_offset_for_maia=120,
                )
                if norm:
                    norm.player_elo = player_elo
                    norm.opponent_elo = opponent_elo
                    norm.maia_player_elo = player_elo + 120
                    norm.maia_opponent_elo = opponent_elo + 120
                    norm.result_score = result_score
                    results.append(norm)
    return results


def parse_raw_pgn(pgn_text: str, player_username: str | None = None, max_games: int = 1000) -> list[NormalizedGame]:
    if not pgn_text or not pgn_text.strip():
        return []

    parsed_games: list[chess.pgn.Game] = []
    pgn_io = io.StringIO(pgn_text)
    while len(parsed_games) < max_games:
        g = chess.pgn.read_game(pgn_io)
        if g is None:
            break
        parsed_games.append(g)

    if not parsed_games:
        return []

    target = (player_username or "").strip()
    if not target:
        counts: Counter[str] = Counter()
        for g in parsed_games:
            w = g.headers.get("White", "").strip()
            b = g.headers.get("Black", "").strip()
            if w and w != "?":
                counts[w] += 1
            if b and b != "?":
                counts[b] += 1
        if counts:
            target = counts.most_common(1)[0][0]

    results: list[NormalizedGame] = []
    for g in parsed_games:
        color = _match_player_color(g.headers.get("White", ""), g.headers.get("Black", ""), target) if target else "white"
        if not color:
            continue
        norm = _extract_pgn_game(g, source="pgn", player_color=color, elo_offset_for_maia=80)
        if norm:
            results.append(norm)
    return results


async def collect_player_games(
    lichess_username: str | None = None,
    chesscom_username: str | None = None,
    cychess_username: str | None = None,
    cychess_games: list[dict[str, Any]] | None = None,
    pgn_text: str | None = None,
    pgn_player_username: str | None = None,
    max_games_per_source: int = 300,
) -> tuple[list[NormalizedGame], dict[str, int]]:
    collected: list[NormalizedGame] = []
    source_errors: list[str] = []

    if cychess_games:
        try:
            collected.extend(parse_cychess_games(cychess_games, cychess_username or "CyChessPlayer"))
        except Exception as exc:
            source_errors.append(f"CyChess: {exc}")

    remote_tasks: list[tuple[str, Any]] = []
    if lichess_username and lichess_username.strip():
        remote_tasks.append(("Lichess", fetch_lichess_games(lichess_username, max_games=max_games_per_source)))
    if chesscom_username and chesscom_username.strip():
        remote_tasks.append(("Chess.com", fetch_chesscom_games(chesscom_username, max_games=max_games_per_source)))

    if remote_tasks:
        results = await asyncio.gather(*(coro for _, coro in remote_tasks), return_exceptions=True)
        for (label, _), outcome in zip(remote_tasks, results):
            if isinstance(outcome, Exception):
                source_errors.append(f"{label}: {outcome}")
            else:
                collected.extend(outcome)

    if pgn_text and pgn_text.strip():
        try:
            pgn_target = pgn_player_username or lichess_username or chesscom_username or cychess_username
            collected.extend(parse_raw_pgn(pgn_text, player_username=pgn_target, max_games=max(max_games_per_source, 500)))
        except Exception as exc:
            source_errors.append(f"PGN: {exc}")

    if not collected and source_errors:
        raise ValueError(" | ".join(source_errors))

    # Deduplicate across overlapping sources
    deduped: list[NormalizedGame] = []
    seen_keys: set[tuple[str, tuple[str, ...], int]] = set()
    counts = {"cychess": 0, "lichess": 0, "chesscom": 0, "pgn": 0}

    for g in collected:
        sig = (g.player_color, tuple(g.moves_uci[:40]), len(g.moves_uci))
        if sig in seen_keys:
            continue
        seen_keys.add(sig)
        deduped.append(g)
        counts[g.source] = counts.get(g.source, 0) + 1

    total_player_moves = sum(
        sum(
            1
            for ply in range(len(g.moves_uci))
            if (ply % 2 == 0 and g.player_color == "white")
            or (ply % 2 == 1 and g.player_color == "black")
        )
        for g in deduped
    )

    if len(deduped) < 3 or total_player_moves < 30:
        detail = f" ({' | '.join(source_errors)})" if source_errors else ""
        raise ValueError(
            f"Found only {len(deduped)} valid games ({total_player_moves} moves). "
            f"Need at least 3 games and 30 moves to analyze a player.{detail}"
        )

    return deduped, counts
