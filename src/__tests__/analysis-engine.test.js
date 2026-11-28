import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
    analyzeGame,
    analyzePosition,
    classifyMove,
    computeCpLoss,
    evalToWhitePct,
    fetchGameForAnalysis,
    formatEval,
    getAnalysisSummary,
    moveAccuracy,
    uciLineToSan,
    winChance,
} from '../services/analysis-engine';
import stockfishService from '../services/stockfish-service';

describe('analysis-engine', () => {
    const origFetch = globalThis.fetch;

    beforeEach(() => {
        vi.restoreAllMocks();
        if (typeof globalThis.localStorage === 'undefined') {
            globalThis.localStorage = { getItem: () => null };
        }
    });

    afterEach(() => {
        vi.restoreAllMocks();
        globalThis.fetch = origFetch;
    });

    it('computes bounded monotonic winChance and moveAccuracy', () => {
        expect(winChance(0)).toBeCloseTo(50, 1);
        expect(winChance(400)).toBeGreaterThan(winChance(100));
        expect(winChance(-400)).toBeLessThan(winChance(0));
        expect(winChance(10000)).toBe(100);
        expect(winChance(-10000)).toBe(0);

        expect(moveAccuracy(50, 50)).toBe(100);
        expect(moveAccuracy(60, 45)).toBeLessThan(moveAccuracy(60, 58));
        expect(moveAccuracy(95, 5)).toBeGreaterThanOrEqual(0);
    });

    it('computes non-negative cpLoss and handles checkmate delivery', () => {
        expect(computeCpLoss({ score: 50 }, { score: -80 })).toBe(0);
        expect(computeCpLoss({ score: 120 }, { score: -20 })).toBe(100);
        expect(computeCpLoss({ score: 900 }, { score: -10000, isMate: true, mateIn: 0 })).toBe(0);
    });

    it('classifies moves accurately across all tiers', () => {
        expect(classifyMove(0, { score: 20, bestMove: 'e2e4' }, { score: -25 }, 'e2e4')).toBe('Best');
        expect(classifyMove(0, { score: 40 }, { score: -10000, isMate: true, mateIn: 0 }, 'd8h4')).toBe('Best');
        expect(classifyMove(8, { score: 20 }, { score: -12 }, 'd2d4')).toBe('Best');
        expect(classifyMove(20, { score: 20 }, { score: 0 }, 'g1f3')).toBe('Excellent');
        expect(classifyMove(40, { score: 20 }, { score: 20 }, 'b1c3')).toBe('Good');
        expect(classifyMove(75, { score: 20 }, { score: 55 }, 'a2a3')).toBe('Inaccuracy');
        expect(classifyMove(150, { score: 30 }, { score: 120 }, 'f2f3')).toBe('Mistake');
        expect(classifyMove(350, { score: 50 }, { score: 300 }, 'g2g4')).toBe('Blunder');
        expect(
            classifyMove(800, { score: 10000, isMate: true, mateIn: 2 }, { score: 10, isMate: false, mateIn: 0 }, 'a2a3')
        ).toBe('Missed Win');
    });

    it('converts UCI lines to SAN and formats white evaluations cleanly', () => {
        const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        expect(uciLineToSan(startFen, 'e2e4 e7e5 g1f3', 5)).toBe('e4 e5 Nf3');
        expect(uciLineToSan(startFen, 'e2e4 badmove g1f3', 5)).toBe('e4');

        expect(formatEval(140, false, 0)).toBe('+1.4');
        expect(formatEval(-30, false, 0)).toBe('-0.3');
        expect(formatEval(2, false, 0)).toBe('0.0');
        expect(formatEval(10000, true, 3)).toBe('M3');
        expect(formatEval(-10000, true, -2)).toBe('-M2');
        expect(formatEval(10000, true, 0)).toBe('#');

        expect(evalToWhitePct(10000, true, 0)).toBe(100);
        expect(evalToWhitePct(-10000, true, 0)).toBe(0);
        expect(evalToWhitePct(10000, true, 2)).toBe(95);
    });

    it('aggregates accuracy, ACPL, counts, and sorted keyMoments in getAnalysisSummary', () => {
        const summary = getAnalysisSummary([
            { ply: 0, moveNumber: 1, color: 'w', san: 'e4', classification: 'Best', cpLoss: 0, accuracy: 100, winDrop: 0, bestMoveSan: 'e4' },
            { ply: 1, moveNumber: 1, color: 'b', san: 'f6', classification: 'Mistake', cpLoss: 130, accuracy: 64, winDrop: 14.5, bestMoveSan: 'e5' },
            { ply: 2, moveNumber: 2, color: 'w', san: 'd4', classification: 'Good', cpLoss: 30, accuracy: 88, winDrop: 3.1, bestMoveSan: 'Qh5' },
            { ply: 3, moveNumber: 2, color: 'b', san: 'g5', classification: 'Blunder', cpLoss: 500, accuracy: 12, winDrop: 41.2, bestMoveSan: 'd5' },
        ]);

        expect(summary.white.accuracy).toBe(94);
        expect(summary.white.avgCpLoss).toBe(15);
        expect(summary.black.accuracy).toBe(38);
        expect(summary.black.counts.Mistake).toBe(1);
        expect(summary.black.counts.Blunder).toBe(1);
        expect(summary.keyMoments.map((k) => k.san)).toEqual(['g5', 'f6']);
    });

    it('analyzes a PGN sequentially reusing neighbor evals and supports startIndex/abort', async () => {
        const pgn = '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#';
        const spy = vi
            .spyOn(stockfishService, 'analyzePosition')
            .mockResolvedValue({ score: 25, bestMove: 'e2e4', isMate: false, mateIn: 0 });

        const streamed = [];
        const full = await analyzeGame(pgn, {
            depth: 10,
            onMove: (m) => streamed.push(m.san),
        });

        expect(full).toHaveLength(7);
        expect(streamed).toHaveLength(7);
        // 8 FENs total across 7 moves -> reused adjacent evals -> 8 calls
        expect(spy).toHaveBeenCalledTimes(8);

        spy.mockClear();
        const resumed = await analyzeGame(pgn, { startIndex: 4, depth: 10 });
        expect(resumed).toHaveLength(3);
        expect(spy).toHaveBeenCalledTimes(4);

        const controller = new AbortController();
        controller.abort();
        const aborted = await analyzeGame(pgn, { signal: controller.signal });
        expect(aborted).toHaveLength(0);
    });

    it('falls back to browser stockfishService in analyzePosition when server endpoint fails', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
        const spy = vi
            .spyOn(stockfishService, 'analyzePosition')
            .mockResolvedValue({ score: 35, bestMove: 'e7e5', isMate: false, mateIn: 0 });

        const result = await analyzePosition('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 12);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(result.engine).toBe('browser');
        expect(result.whiteScore).toBe(-35);
        expect(result.bestMoveSan).toBe('e5');
    });

    it('fetchGameForAnalysis unwraps data.game and falls back to /api/game/:gameId/pgn', async () => {
        const mockApi = {
            get: vi
                .fn()
                .mockResolvedValueOnce({
                    data: {
                        game: {
                            id: 'g1',
                            pgn: '1. e4 e5 *',
                            white_player: { username: 'Alice' },
                            black_player: { username: 'Bob' },
                        },
                    },
                })
                .mockResolvedValueOnce({
                    data: {
                        game: {
                            id: 'g2',
                            pgn: '',
                            white_player: { username: 'Alice' },
                            black_player: { username: 'AI' },
                        },
                    },
                })
                .mockResolvedValueOnce({
                    data: { pgn: '1. d4 d5 *' },
                }),
        };

        const direct = await fetchGameForAnalysis('g1', mockApi);
        expect(direct.pgn).toBe('1. e4 e5 *');
        expect(direct.game.white_player.username).toBe('Alice');
        expect(mockApi.get).toHaveBeenCalledWith('/api/game/id/g1');

        const fallback = await fetchGameForAnalysis('g2', mockApi);
        expect(fallback.pgn).toBe('1. d4 d5 *');
        expect(mockApi.get).toHaveBeenCalledWith('/api/game/id/g2');
        expect(mockApi.get).toHaveBeenCalledWith('/api/game/g2/pgn');
    });
});
