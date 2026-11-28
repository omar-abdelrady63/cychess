import { Chess } from 'chess.js';
import { API_URL, api, authHeaders } from '../config/api';
import stockfishService from './stockfish-service';

export const CLASSIFICATION_META = {
    Best: { label: 'Best', symbol: '★', color: '#34B37B', bg: 'rgba(52, 179, 123, 0.16)' },
    Excellent: { label: 'Excellent', symbol: '!', color: '#4ADE80', bg: 'rgba(74, 222, 128, 0.14)' },
    Good: { label: 'Good', symbol: '✓', color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.14)' },
    Inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#FACC15', bg: 'rgba(250, 204, 21, 0.15)' },
    Mistake: { label: 'Mistake', symbol: '?', color: '#FB923C', bg: 'rgba(251, 146, 60, 0.16)' },
    Blunder: { label: 'Blunder', symbol: '??', color: '#E55353', bg: 'rgba(229, 83, 83, 0.18)' },
    'Missed Win': { label: 'Missed Win', symbol: '×', color: '#F472B6', bg: 'rgba(244, 114, 182, 0.16)' },
};

const EMPTY_COUNTS = () => ({
    Best: 0,
    Excellent: 0,
    Good: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
    'Missed Win': 0,
});

export function winChance(cp) {
    if (!Number.isFinite(cp)) return 50;
    if (cp >= 9000) return 100;
    if (cp <= -9000) return 0;
    const clamped = Math.max(-1000, Math.min(1000, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function moveAccuracy(winBefore, winAfter) {
    const drop = Math.max(0, winBefore - winAfter);
    const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
    return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export function computeCpLoss(evalBefore, evalAfter) {
    if (evalAfter?.isMate && evalAfter.mateIn === 0) return 0;
    return Math.max(0, (evalBefore?.score ?? 0) + (evalAfter?.score ?? 0));
}

export function classifyMove(cpLoss, evalBefore, evalAfter, playedUci = '') {
    if (evalAfter?.isMate && evalAfter.mateIn === 0) return 'Best';
    if (playedUci && evalBefore?.bestMove && evalBefore.bestMove === playedUci) return 'Best';

    const winBefore = winChance(evalBefore?.score ?? 0);
    const winAfter = winChance(-(evalAfter?.score ?? 0));
    const winDrop = Math.max(0, winBefore - winAfter);

    const missedForcedMate =
        evalBefore?.isMate &&
        evalBefore.mateIn > 0 &&
        !(evalAfter?.isMate && evalAfter.mateIn <= 0);
    if (missedForcedMate || (winBefore >= 85 && winAfter <= 55)) {
        return 'Missed Win';
    }

    if (cpLoss <= 10) return 'Best';
    if (cpLoss >= 250 || winDrop >= 20) return 'Blunder';
    if (cpLoss >= 100 || winDrop >= 10) return 'Mistake';
    if (cpLoss >= 50 || winDrop >= 5) return 'Inaccuracy';
    if (cpLoss <= 25 && winDrop < 2.5) return 'Excellent';
    return 'Good';
}

export function uciLineToSan(fen, uciLine, maxPlies = 5) {
    if (!fen || !uciLine || typeof uciLine !== 'string') return '';
    const tokens = uciLine.trim().split(/\s+/).filter(Boolean).slice(0, maxPlies);
    if (tokens.length === 0) return '';
    try {
        const chess = new Chess(fen);
        const sans = [];
        for (const uci of tokens) {
            if (uci.length < 4) break;
            let move = null;
            try {
                move = chess.move({
                    from: uci.slice(0, 2),
                    to: uci.slice(2, 4),
                    promotion: uci.slice(4, 5) || undefined,
                });
            } catch {
                break;
            }
            if (!move) break;
            sans.push(move.san);
        }
        return sans.join(' ');
    } catch {
        return '';
    }
}

export function formatEval(whiteScore, isMate = false, whiteMateIn = 0) {
    if (isMate) {
        if (whiteMateIn === 0) return '#';
        return whiteMateIn > 0 ? `M${whiteMateIn}` : `-M${Math.abs(whiteMateIn)}`;
    }
    if (Math.abs(whiteScore) >= 9900) {
        return whiteScore > 0 ? '+M' : '-M';
    }
    if (Math.abs(whiteScore) < 5) return '0.0';
    return `${whiteScore > 0 ? '+' : ''}${(whiteScore / 100).toFixed(1)}`;
}

export function evalToWhitePct(whiteScore, isMate = false, whiteMateIn = 0) {
    if (isMate && whiteMateIn === 0) {
        return whiteScore >= 0 ? 100 : 0;
    }
    return Math.max(5, Math.min(95, winChance(whiteScore)));
}

function toWhiteEval(evalObj, sideToMove = 'w') {
    const sign = sideToMove === 'b' ? -1 : 1;
    const isMate = Boolean(evalObj?.isMate);
    const whiteScore = (evalObj?.score ?? 0) * sign;
    const whiteMateIn = isMate ? (evalObj?.mateIn ?? 0) * sign : 0;
    return {
        whiteScore,
        isMate,
        whiteMateIn,
        whiteWinPct: evalToWhitePct(whiteScore, isMate, whiteMateIn),
    };
}

export function parseGameMoves(pgn) {
    if (!pgn || typeof pgn !== 'string') return { startFen: new Chess().fen(), moves: [] };
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true });
    if (history.length === 0) return { startFen: chess.fen(), moves: [] };
    return {
        startFen: history[0].before,
        moves: history.map((m, i) => ({
            ply: i,
            moveNumber: Math.floor(i / 2) + 1,
            color: m.color,
            san: m.san,
            uci: m.from + m.to + (m.promotion || ''),
            from: m.from,
            to: m.to,
            fen: m.after,
            fenBefore: m.before,
        })),
    };
}

function buildMoveRecord(move, evalBefore, evalAfter) {
    const nextTurn = move.color === 'w' ? 'b' : 'w';
    const whiteEval = toWhiteEval(evalAfter, nextTurn);
    const cpLoss = computeCpLoss(evalBefore, evalAfter);
    const winBefore = winChance(evalBefore?.score ?? 0);
    const winAfter = winChance(-(evalAfter?.score ?? 0));
    const winDrop = Math.max(0, Math.round((winBefore - winAfter) * 10) / 10);
    const accuracy = moveAccuracy(winBefore, winAfter);
    const classification = classifyMove(cpLoss, evalBefore, evalAfter, move.uci);
    const bestMove = evalBefore?.bestMove || '';
    const bestMoveSan = uciLineToSan(move.fenBefore, bestMove, 1) || bestMove;
    const replyBestMove = evalAfter?.bestMove || '';
    const pvSource = evalAfter?.pv || replyBestMove;
    const pvSan = uciLineToSan(move.fen, pvSource, 5);

    return {
        ...move,
        evalBefore,
        evalAfter,
        ...whiteEval,
        cpLoss,
        winDrop,
        accuracy,
        classification,
        bestMove,
        bestMoveSan,
        replyBestMove,
        pvSan,
    };
}

async function streamServerAnalysis(pgn, depth, startIndex, signal, onEvalPair) {
    const response = await fetch(`${API_URL}/api/game/analyze-stream`, {
        method: 'POST',
        headers: authHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ pgn, startIndex, depth }),
        signal,
    });
    if (!response.ok || !response.body) {
        throw new Error(`Stream endpoint unavailable (${response.status})`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const drainBuffer = (flushAll) => {
        const parts = buffer.split('\n');
        buffer = flushAll ? '' : (parts.pop() || '');
        for (const raw of parts) {
            const line = raw.trim();
            if (!line) continue;
            const parsed = JSON.parse(line);
            if (parsed.error) throw new Error(parsed.error);
            if (typeof parsed.index === 'number' && parsed.evalBefore && parsed.evalAfter) {
                onEvalPair(parsed);
            }
        }
    };

    while (true) {
        if (signal?.aborted) throw new Error('Analysis aborted');
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        drainBuffer(false);
    }
    buffer += decoder.decode();
    drainBuffer(true);
}

export async function analyzePosition(fen, depth = 14, signal = null) {
    if (!fen || typeof fen !== 'string') throw new Error('Valid FEN required');
    if (signal?.aborted) throw new Error('Analysis aborted');

    let raw = null;
    let engine = 'browser';

    if (typeof fetch === 'function') {
        try {
            const res = await fetch(`${API_URL}/api/game/analyze-fen`, {
                method: 'POST',
                headers: authHeaders(true),
                credentials: 'include',
                body: JSON.stringify({ fen, depth }),
                signal,
            });
            if (res.ok) {
                raw = await res.json();
                engine = raw.engine || 'server';
            }
        } catch (err) {
            if (signal?.aborted || err?.name === 'AbortError') {
                throw new Error('Analysis aborted');
            }
        }
    }

    if (!raw) {
        if (signal?.aborted) throw new Error('Analysis aborted');
        raw = await stockfishService.analyzePosition(fen, depth);
        engine = 'browser';
    }

    let turn = 'w';
    try {
        turn = new Chess(fen).turn();
    } catch {
        // Default white turn on partial FEN
    }

    const whiteEval = toWhiteEval(raw, turn);
    const bestMove = raw.bestMove || '';
    const bestMoveSan = uciLineToSan(fen, bestMove, 1) || bestMove;
    const pv = raw.pv || '';
    const pvSan = uciLineToSan(fen, pv || bestMove, 5);

    return {
        score: raw.score ?? 0,
        bestMove,
        bestMoveSan,
        pv,
        pvSan,
        engine,
        ...whiteEval,
    };
}

export async function analyzeGame(pgn, onMoveOrOpts = null, signalArg = null, startIndexArg = 0) {
    const opts =
        typeof onMoveOrOpts === 'function' || onMoveOrOpts === null
            ? { onMove: onMoveOrOpts, signal: signalArg, startIndex: startIndexArg, depth: 12 }
            : onMoveOrOpts || {};

    const { onMove = null, signal = null, startIndex = 0, depth = 12 } = opts;

    const { moves } = parseGameMoves(pgn);
    if (moves.length === 0 || startIndex >= moves.length || signal?.aborted) return [];

    const results = [];

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
        try {
            await streamServerAnalysis(pgn, depth, startIndex, signal, ({ index, evalBefore, evalAfter }) => {
                const move = moves[index];
                if (!move) return;
                const record = buildMoveRecord(move, evalBefore, evalAfter);
                results[index - startIndex] = record;
                onMove?.(record, index + 1, moves.length);
            });
            return results.filter(Boolean);
        } catch (err) {
            if (signal?.aborted || err?.name === 'AbortError' || err?.message === 'Analysis aborted') {
                return results.filter(Boolean);
            }
        }
    }

    if (results.length > 0 && results.length >= moves.length - startIndex) {
        return results;
    }

    const resumeAt = startIndex + results.length;
    if (resumeAt >= moves.length) return results;

    const sliceFens = [moves[resumeAt].fenBefore, ...moves.slice(resumeAt).map((m) => m.fen)];

    if (typeof Worker !== 'undefined') {
        const evals = new Array(sliceFens.length).fill(null);
        let cursor = 0;

        await stockfishService.analyzeBatch(
            sliceFens,
            depth,
            (fenIdx, evalRes) => {
                evals[fenIdx] = evalRes;
                while (cursor < moves.length - resumeAt && evals[cursor] && evals[cursor + 1]) {
                    const globalIdx = resumeAt + cursor;
                    const record = buildMoveRecord(moves[globalIdx], evals[cursor], evals[cursor + 1]);
                    results.push(record);
                    onMove?.(record, globalIdx + 1, moves.length);
                    cursor += 1;
                }
            },
            signal
        );
        return results;
    }

    let prevEval = await stockfishService.analyzePosition(sliceFens[0], depth);
    for (let k = 0; k < sliceFens.length - 1; k++) {
        if (signal?.aborted) break;
        const nextEval = await stockfishService.analyzePosition(sliceFens[k + 1], depth);
        const globalIdx = resumeAt + k;
        const record = buildMoveRecord(moves[globalIdx], prevEval, nextEval);
        results.push(record);
        onMove?.(record, globalIdx + 1, moves.length);
        prevEval = nextEval;
    }

    return results;
}

export async function fetchGameForAnalysis(gameId, apiClient = api) {
    const { data } = await apiClient.get(`/api/game/id/${gameId}`);
    const game = data.game || data;
    let pgn = game.pgn;
    if (!pgn) {
        const pgnRes = await apiClient.get(`/api/game/${gameId}/pgn`);
        pgn = pgnRes.data.pgn;
    }
    if (!pgn) throw new Error('No PGN record exists for this game.');
    return { pgn, game };
}

export function getAnalysisSummary(moves) {
    const emptySide = () => ({ accuracy: 100, avgCpLoss: 0, counts: EMPTY_COUNTS() });
    if (!Array.isArray(moves) || moves.length === 0) {
        return { white: emptySide(), black: emptySide(), keyMoments: [] };
    }

    const sideStats = (color) => {
        const sideMoves = moves.filter((m) => m.color === color);
        const counts = EMPTY_COUNTS();
        if (sideMoves.length === 0) return { accuracy: 100, avgCpLoss: 0, counts };

        let accSum = 0;
        let cpSum = 0;
        for (const m of sideMoves) {
            if (counts[m.classification] !== undefined) {
                counts[m.classification] += 1;
            }
            accSum += m.accuracy ?? 100;
            cpSum += m.cpLoss ?? 0;
        }
        return {
            accuracy: Math.round((accSum / sideMoves.length) * 10) / 10,
            avgCpLoss: Math.round((cpSum / sideMoves.length) * 10) / 10,
            counts,
        };
    };

    const keyMoments = moves
        .filter((m) => m.classification === 'Blunder' || m.classification === 'Mistake' || m.classification === 'Missed Win')
        .sort((a, b) => (b.winDrop || 0) - (a.winDrop || 0) || (b.cpLoss || 0) - (a.cpLoss || 0))
        .slice(0, 5)
        .map((m) => ({
            ply: m.ply,
            moveNumber: m.moveNumber,
            color: m.color,
            san: m.san,
            classification: m.classification,
            bestMoveSan: m.bestMoveSan,
            winDrop: m.winDrop,
        }));

    return {
        white: sideStats('w'),
        black: sideStats('b'),
        keyMoments,
    };
}
