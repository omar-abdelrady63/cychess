import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import stockfishService from '../services/stockfish-service';
import { THEMES, migrateLegacyTheme } from '../config/themes';
import { PIECE_CODES, PIECE_SETS, getPieceSetKeys, normalizePieceSet, renderPieceSvg } from '../config/pieceSets';
import { api, userHandle, profilePath } from '../config/api';
import { LEVELS, botToLevel } from '../config/aiBots';
import { GENDERS, AVATARS_BY_GENDER, getDefaultAvatar, isAvatarForGender } from '../config/avatars';
import { AuthProvider } from '../context/AuthContext';
import Verify from '../pages/Verify';
import NotificationList from '../components/NotificationList';

describe('Should-Fix Client Verification', () => {
    const origWindow = globalThis.window;
    const origWorker = globalThis.Worker;
    const origURL = globalThis.URL;

    beforeEach(() => {
        stockfishService.quit();
    });

    afterEach(() => {
        stockfishService.quit();
        globalThis.window = origWindow;
        globalThis.Worker = origWorker;
        globalThis.URL = origURL;
    });

    it('StockfishService.stop() rejects pending analyzePosition calls instead of hanging', async () => {
        const posted = [];
        stockfishService.engine = {
            postMessage: (cmd) => posted.push(cmd),
            terminate: vi.fn(),
        };
        stockfishService.isReady = true;

        const pending = stockfishService.analyzePosition(
            'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            10,
            5000
        );
        stockfishService.stop('Cancelled by test');

        await expect(pending).rejects.toThrow('Cancelled by test');
        expect(posted).toContain('stop');
    });

    it('StockfishService.init() shares one initPromise and recovers cleanly on Worker error', async () => {
        globalThis.window = { location: { origin: 'http://localhost:5173' } };
        globalThis.URL = { createObjectURL: () => 'blob:test', revokeObjectURL: vi.fn() };
        globalThis.Worker = vi.fn(() => {
            throw new Error('worker failed');
        });

        await expect(stockfishService.init()).rejects.toThrow('worker failed');
        expect(stockfishService.initPromise).toBeNull();
        expect(stockfishService.isReady).toBe(false);

        const workerInstance = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null };
        globalThis.Worker = vi.fn(() => workerInstance);
        const p1 = stockfishService.init();
        const p2 = stockfishService.init();
        expect(p1).toBe(p2);
        expect(globalThis.Worker).toHaveBeenCalledTimes(1);
        workerInstance.onmessage({ data: 'uciok' });
        await Promise.all([p1, p2]);
        expect(stockfishService.isReady).toBe(true);
    });

    it('StockfishService.analyzePosition short-circuits terminal checkmate and stalemate positions', async () => {
        const posted = [];
        stockfishService.engine = {
            postMessage: (cmd) => posted.push(cmd),
            terminate: vi.fn(),
        };
        stockfishService.isReady = true;

        const mateRes = await stockfishService.analyzePosition(
            'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4',
            12,
            5000
        );
        expect(mateRes).toEqual({ score: -10000, bestMove: '', isMate: true, mateIn: 0 });

        const stalemateRes = await stockfishService.analyzePosition(
            '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
            12,
            5000
        );
        expect(stalemateRes).toEqual({ score: 0, bestMove: '', isMate: false, mateIn: 0 });
        expect(posted).toHaveLength(0);
    });

    it('StockfishService ignores stale bestmove before readyok after stop()', async () => {
        const posted = [];
        stockfishService.engine = {
            postMessage: (cmd) => posted.push(cmd),
            terminate: vi.fn(),
        };
        stockfishService.isReady = true;

        const p1 = stockfishService.analyzePosition(
            'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            10,
            5000
        );
        stockfishService.stop('Cancelled');
        await expect(p1).rejects.toThrow('Cancelled');

        posted.length = 0;
        let settled = false;
        const p2 = stockfishService.analyzePosition(
            'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
            10,
            5000
        ).then((res) => {
            settled = true;
            return res;
        });

        expect(posted[0]).toBe('isready');
        stockfishService.handleMessage('info depth 3 score cp 999');
        stockfishService.handleMessage('bestmove a2a3');
        await Promise.resolve();
        expect(settled).toBe(false);

        stockfishService.handleMessage('readyok');
        stockfishService.handleMessage('info depth 10 score cp 35');
        stockfishService.handleMessage('bestmove e7e5');
        await expect(p2).resolves.toEqual({ score: 35, bestMove: 'e7e5', isMate: false, mateIn: 0 });
    });

    it('StockfishService resets isMate when score cp follows score mate and waits for bestmove after info depth 0', async () => {
        stockfishService.engine = {
            postMessage: vi.fn(),
            terminate: vi.fn(),
        };
        stockfishService.isReady = true;

        let resolved = false;
        const p = stockfishService.analyzePosition(
            'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            12,
            5000
        ).then((res) => {
            resolved = true;
            return res;
        });

        stockfishService.handleMessage('info depth 0 score cp 0');
        await Promise.resolve();
        expect(resolved).toBe(false);

        stockfishService.handleMessage('info depth 6 score mate 4');
        stockfishService.handleMessage('info depth 10 score cp 120');
        stockfishService.handleMessage('bestmove e2e4');

        await expect(p).resolves.toEqual({ score: 120, bestMove: 'e2e4', isMate: false, mateIn: 0 });
    });

    it('Theme defaults include neon and legacy migration returns neon', () => {
        expect(THEMES).toHaveProperty('neon');
        expect(migrateLegacyTheme('shadowTimber')).toBe('neon');
    });

    it('Board themes define 6 sets with valid hex board square colors only', () => {
        const entries = Object.values(THEMES);
        expect(entries.length).toBeGreaterThanOrEqual(6);

        for (const theme of entries) {
            expect(theme.name).toBeTruthy();
            expect(theme.mode).toBeUndefined();
            expect(theme.colors).toBeUndefined();
            expect(theme.board.light).toMatch(/^#[0-9A-Fa-f]{6}$/);
            expect(theme.board.dark).toMatch(/^#[0-9A-Fa-f]{6}$/);
        }
    });

    it('Piece sets define custom cross-free renderers for all 6 sets and all 12 chess pieces', () => {
        const keys = getPieceSetKeys();
        expect(keys.length).toBeGreaterThanOrEqual(6);
        expect(keys).toEqual(expect.arrayContaining(['classic', 'neo', 'wood', 'engraved', 'minimal', 'algebraic']));

        expect(normalizePieceSet('unknown')).toBe('classic');
        expect(normalizePieceSet('wood')).toBe('wood');

        for (const key of keys) {
            expect(PIECE_SETS[key].name).toBeTruthy();
            expect(PIECE_SETS[key].description).toBeTruthy();

            for (const code of PIECE_CODES) {
                const svgNode = renderPieceSvg(key, code, 36);
                expect(svgNode).toBeTruthy();

                const fn = PIECE_SETS[key].customPieces?.[code];
                expect(typeof fn).toBe('function');
                const boardPiece = fn({ squareWidth: 48 });
                expect(boardPiece).toBeTruthy();

                const markup = renderToStaticMarkup(boardPiece);
                expect(markup).not.toContain('M22.5 5.5v9');
                expect(markup).not.toContain('M19 9h7');
                expect(markup).not.toContain('M 20,8 L 25,8');
                expect(markup).not.toContain('M 20,18 L 25,18');
            }
        }

        expect(renderToStaticMarkup(renderPieceSvg('classic', 'wK', 36))).not.toBe(
            renderToStaticMarkup(renderPieceSvg('neo', 'wK', 36))
        );
    });

    it('api wrapper sends Authorization header, returns { data, status }, and throws err.response on failure', async () => {
        const origFetch = globalThis.fetch;
        const origStorage = globalThis.localStorage;
        globalThis.localStorage = { getItem: (k) => (k === 'token' ? 'tok-123' : null) };

        try {
            globalThis.fetch = vi.fn().mockResolvedValueOnce({
                ok: true,
                status: 200,
                json: async () => ({ ok: true })
            });
            const okRes = await api.post('/api/game/create', { time_control: 10 });
            expect(okRes).toEqual({ data: { ok: true }, status: 200 });
            expect(globalThis.fetch).toHaveBeenCalledWith(
                expect.stringMatching(/\/api\/game\/create$/),
                expect.objectContaining({
                    method: 'POST',
                    headers: expect.objectContaining({
                        'Content-Type': 'application/json',
                        Authorization: 'Bearer tok-123'
                    })
                })
            );

            globalThis.fetch = vi.fn().mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ error: 'Forbidden' })
            });
            await expect(api.get('/api/friends')).rejects.toMatchObject({
                message: 'Forbidden',
                response: { status: 403, data: { error: 'Forbidden' } }
            });
        } finally {
            globalThis.fetch = origFetch;
            globalThis.localStorage = origStorage;
        }
    });

    it('aiBots config exports built-in LEVELS without difficulty labels and botToLevel mapper', () => {
        expect(LEVELS.map((l) => l.id)).toEqual(['sehs', 'khaled', 'sheks', 'yahia']);
        expect(LEVELS.map((l) => l.rating)).toEqual([450, 1050, 1200, 1900]);
        for (const lv of LEVELS) {
            expect(lv.subtitle).toBeUndefined();
            expect(lv.rating).toBeGreaterThan(0);
            expect(lv.depth).toBeGreaterThan(0);
            expect(lv.avatarSvg).toContain('<svg');
        }
        const sehs = LEVELS.find((l) => l.id === 'sehs');
        expect(sehs.avatarSvg).toContain('#16A34A');
        expect(sehs.avatarSvg).toContain('#E85D04');
        expect(sehs.avatarSvg).not.toContain('stroke="#444"');

        const custom = botToLevel({
            _id: 'bot-1',
            bot_name: 'TacticalClone',
            archetype: 'Attacker',
            estimated_rating: 1620,
            style_summary: 'Sharp gambit player.'
        });
        expect(custom).toMatchObject({
            id: 'custom_bot-1',
            botId: 'bot-1',
            isCustomBot: true,
            label: 'TacticalClone',
            subtitle: 'Attacker',
            rating: 1620,
            description: 'Sharp gambit player.'
        });
    });

    it('avatars config separates male and female avatars cleanly', () => {
        expect(GENDERS.map((g) => g.id)).toEqual(['male', 'female']);
        expect(AVATARS_BY_GENDER.male).toHaveLength(6);
        expect(AVATARS_BY_GENDER.female).toHaveLength(6);

        const maleUrls = AVATARS_BY_GENDER.male.map((a) => a.url);
        const femaleUrls = AVATARS_BY_GENDER.female.map((a) => a.url);
        expect(new Set([...maleUrls, ...femaleUrls]).size).toBe(12);

        expect(getDefaultAvatar('male')).toBe('/assets/avatars/male-1.svg');
        expect(getDefaultAvatar('female')).toBe('/assets/avatars/female-1.svg');
        expect(isAvatarForGender('/assets/avatars/male-3.svg', 'male')).toBe(true);
        expect(isAvatarForGender('/assets/avatars/male-3.svg', 'female')).toBe(false);
        expect(isAvatarForGender('/assets/avatars/female-2.svg', 'female')).toBe(true);
        expect(isAvatarForGender('/assets/avatars/female-2.svg', 'male')).toBe(false);
    });

    it('userHandle and profilePath encode username#discriminator for profile URLs', () => {
        expect(userHandle({ username: 'alex', discriminator: 'Ab12Cd' })).toBe('alex#Ab12Cd');
        expect(userHandle({ username: 'alex' })).toBe('alex');
        expect(profilePath({ username: 'alex', discriminator: 'Ab12Cd' })).toBe('/profile/alex%23Ab12Cd');
        expect(profilePath(null)).toBe('/dashboard');
    });

    it('Verify renders editable email input and resend verification control', () => {
        const origStorage = globalThis.localStorage;
        globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
        try {
            const html = renderToStaticMarkup(
                React.createElement(
                    MemoryRouter,
                    { initialEntries: ['/verify'] },
                    React.createElement(AuthProvider, null, React.createElement(Verify))
                )
            );
            expect(html).toContain('id="verify-email"');
            expect(html).toContain('id="verify-code"');
            expect(html).toContain('Resend verification code');
        } finally {
            globalThis.localStorage = origStorage;
        }
    });

    it('StockfishService extracts pv line, LEVELS has no profanity, and NotificationList renders read/delete actions', async () => {
        stockfishService.engine = {
            postMessage: vi.fn(),
            terminate: vi.fn(),
        };
        stockfishService.isReady = true;

        const p = stockfishService.analyzePosition(
            'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            12,
            5000
        );
        stockfishService.handleMessage('info depth 12 score cp 32 pv e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 d2d4');
        stockfishService.handleMessage('bestmove e2e4');
        await expect(p).resolves.toEqual({
            score: 32,
            bestMove: 'e2e4',
            isMate: false,
            mateIn: 0,
            pv: 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6',
        });

        for (const lv of LEVELS) {
            const allLines = [...(lv.thinkingLines || []), ...(lv.moveLines || []), ...(lv.winLines || []), ...(lv.lossLines || [])]
                .join(' ')
                .toLowerCase();
            expect(allLines).not.toMatch(/\b(fuck|fucking|bitch)\b/);
        }

        const html = renderToStaticMarkup(
            React.createElement(NotificationList, {
                notifications: [
                    { id: 'n1', title: 'Invite', message: 'Play chess', is_read: false, type: 'system' },
                    { id: 'n2', title: 'Old', message: 'Already seen', is_read: true, type: 'system' },
                ],
                onMarkRead: () => {},
                onDelete: () => {},
            })
        );
        expect(html.match(/aria-label="Mark as read"/g)).toHaveLength(1);
        expect(html.match(/aria-label="Delete notification"/g)).toHaveLength(2);
    });
});
