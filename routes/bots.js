const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const auth = require('../middleware/auth');
const { optionalAuth } = auth;
const PlayerBot = require('../models/PlayerBot');
const User = require('../models/User');
const Game = require('../models/Game');
const { escapeRegex } = require('../utils/text');

const streamlitCookies = new Map();
let cachedStreamlitPrefix = null;
let cachedStreamlitOrigin = '';

function getAiBaseConfig() {
    const raw = (process.env.AI_SERVICE_URL || 'http://localhost:8000').trim().replace(/\/+$/, '');
    const isRemote = /^https:\/\//i.test(raw);
    const isStreamlit = /\.streamlit\.app(\/|$)/i.test(raw);
    const originBase = isStreamlit ? raw.replace(/\/~\/\+$/, '') : raw;
    return { raw, originBase, isRemote, isStreamlit };
}

function aiHeaders(json = false) {
    const headers = json ? { 'Content-Type': 'application/json' } : {};
    if (process.env.AI_INTERNAL_TOKEN) {
        headers['X-Internal-Token'] = process.env.AI_INTERNAL_TOKEN;
    }
    return headers;
}

function storeCookies(hostname, res) {
    const setCookies = typeof res.headers?.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    if (!setCookies.length) return;
    let jar = streamlitCookies.get(hostname);
    if (!jar) {
        jar = new Map();
        streamlitCookies.set(hostname, jar);
    }
    for (const rawCookie of setCookies) {
        const pair = String(rawCookie).split(';')[0];
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
            jar.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
        }
    }
}

function buildCookieHeader(hostname) {
    const jar = streamlitCookies.get(hostname);
    if (!jar || jar.size === 0) return '';
    return Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

async function fetchWithCookies(targetUrl, init, timeoutMs, replayed = false) {
    const signal = AbortSignal.timeout(timeoutMs);
    let currentUrl = targetUrl;
    let method = init.method || 'GET';
    let body = init.body;

    for (let hop = 0; hop < 6; hop += 1) {
        const parsed = new URL(currentUrl);
        const headers = { ...(init.headers || {}) };
        const cookieStr = buildCookieHeader(parsed.hostname);
        if (cookieStr) headers.Cookie = cookieStr;

        const res = await fetch(currentUrl, {
            method,
            headers,
            body,
            redirect: 'manual',
            signal
        });
        storeCookies(parsed.hostname, res);

        if (res.status >= 301 && res.status <= 308) {
            const loc = res.headers?.get?.('location');
            if (!loc) return res;
            const nextUrl = new URL(loc, currentUrl).toString();
            if ((init.method === 'POST' || init.method === 'DELETE') && !replayed && (res.status === 301 || res.status === 302 || res.status === 303)) {
                await fetchWithCookies(nextUrl, { method: 'GET', headers: {} }, timeoutMs, true);
                return fetchWithCookies(targetUrl, init, timeoutMs, true);
            }
            if (res.status === 301 || res.status === 302 || res.status === 303) {
                method = 'GET';
                body = undefined;
            }
            currentUrl = nextUrl;
            continue;
        }
        return res;
    }
    throw new Error('Too many redirects from AI service');
}

async function resolveStreamlitPrefix(originBase, timeoutMs) {
    if (cachedStreamlitOrigin !== originBase) {
        cachedStreamlitOrigin = originBase;
        cachedStreamlitPrefix = null;
    }
    if (cachedStreamlitPrefix !== null) return cachedStreamlitPrefix;
    for (const prefix of ['/~/+', '']) {
        try {
            const res = await fetchWithCookies(`${originBase}${prefix}/health`, { method: 'GET', headers: aiHeaders() }, timeoutMs);
            const ct = res.headers?.get?.('content-type') || '';
            if (res.ok && !ct.includes('text/html')) {
                const data = await res.clone().json().catch(() => null);
                if (data?.status === 'ok') {
                    cachedStreamlitPrefix = prefix;
                    return prefix;
                }
            }
        } catch {
            // Try next prefix
        }
    }
    return '/~/+';
}

async function aiFetch(subpath, { method = 'GET', json = false, body, timeoutMs } = {}) {
    const { raw, originBase, isRemote, isStreamlit } = getAiBaseConfig();
    const effectiveTimeout = timeoutMs ?? (isRemote ? 15000 : 5000);
    const init = {
        method,
        headers: aiHeaders(json),
        ...(body !== undefined ? { body } : {})
    };
    if (!isStreamlit) {
        return fetch(`${raw}${subpath}`, {
            ...init,
            signal: AbortSignal.timeout(effectiveTimeout)
        });
    }
    if (subpath === '/health' && (cachedStreamlitOrigin !== originBase || cachedStreamlitPrefix === null)) {
        cachedStreamlitOrigin = originBase;
        cachedStreamlitPrefix = null;
        let lastRes = null;
        for (const prefix of ['/~/+', '']) {
            try {
                const res = await fetchWithCookies(`${originBase}${prefix}/health`, init, effectiveTimeout);
                lastRes = res;
                const ct = res.headers?.get?.('content-type') || '';
                if (res.ok && !ct.includes('text/html')) {
                    const data = await res.clone().json().catch(() => null);
                    if (data?.status === 'ok') {
                        cachedStreamlitPrefix = prefix;
                        return res;
                    }
                }
            } catch {
                // Try next prefix
            }
        }
        if (lastRes) return lastRes;
    }
    const prefix = await resolveStreamlitPrefix(originBase, effectiveTimeout);
    return fetchWithCookies(`${originBase}${prefix}${subpath}`, init, effectiveTimeout);
}

function canAccessBot(bot, userId) {
    if (bot.is_public) return true;
    return Boolean(userId && bot.creator && bot.creator.toString() === userId.toString());
}

async function extractCyChessGamesForUsername(username, maxGames = 300) {
    const clean = (username || '').trim();
    if (!clean) return { user: null, games: [] };

    const targetUser = await User.findByIdentifier(clean);

    if (!targetUser) {
        return { user: null, games: [] };
    }

    const dbGames = await Game.find({
        $or: [{ white_player: targetUser._id }, { black_player: targetUser._id }],
        status: 'completed'
    })
        .sort({ completed_at: -1, created_at: -1 })
        .limit(maxGames)
        .populate('white_player', 'username rating')
        .populate('black_player', 'username rating');

    const games = dbGames.map((g) => {
        const isWhite = g.white_player && g.white_player._id.toString() === targetUser._id.toString();
        const playerColor = isWhite ? 'white' : 'black';
        const playerElo = (isWhite ? g.white_player?.rating : g.black_player?.rating) || targetUser.rating || 1200;
        const opponentElo = (isWhite ? g.black_player?.rating : g.white_player?.rating) || 1200;

        return {
            pgn: g.pgn || '',
            moves: (g.moves || []).map((m) => ({
                san: m.san,
                from: m.from,
                to: m.to
            })),
            player_color: playerColor,
            player_elo: playerElo,
            opponent_elo: opponentElo,
            result: g.result
        };
    });

    return { user: targetUser, games };
}

async function checkAiHealth() {
    try {
        const { isRemote } = getAiBaseConfig();
        const resp = await aiFetch('/health', {
            timeoutMs: isRemote ? 10000 : 1500
        });
        if (!resp.ok) return false;
        const data = await resp.json();
        return data?.status === 'ok';
    } catch {
        return false;
    }
}

async function syncBotStatusFromAi(bot) {
    if (!bot || bot.status !== 'training') return bot;
    const hadReadyProfile = Boolean((bot.games_analyzed?.total || 0) > 0);
    try {
        const { isRemote } = getAiBaseConfig();
        const resp = await aiFetch(`/jobs/${bot.ai_artifact_id}`, {
            timeoutMs: isRemote ? 15000 : 5000
        });
        if (resp.status === 404) {
            if (hadReadyProfile) {
                bot.status = 'ready';
                bot.progress = { stage: 'ready', percent: 100, message: 'Retrain failed; previous model kept.' };
                bot.error_message = 'Training job not found on AI service';
            } else {
                bot.status = 'failed';
                bot.error_message = 'Training job not found on AI service';
            }
            await bot.save();
            return bot;
        }
        if (!resp.ok) return bot;
        const job = await resp.json();

        if (job.progress) {
            bot.progress = {
                stage: job.progress.stage || bot.progress?.stage || 'training',
                percent: job.progress.percent ?? bot.progress?.percent ?? 10,
                message: job.progress.message || bot.progress?.message || ''
            };
        }

        if (job.status === 'ready' && job.result) {
            const p = job.result;
            bot.status = 'ready';
            bot.games_analyzed = p.games_analyzed || bot.games_analyzed;
            bot.estimated_rating = p.estimated_rating ?? bot.estimated_rating;
            bot.archetype = p.archetype || '';
            bot.style_summary = p.style_summary || '';
            bot.style_dna = p.style_dna || bot.style_dna;
            bot.skill_profile = p.skill_profile || {};
            bot.openings = p.openings || { white: [], black: [] };
            bot.neural_metrics = p.neural_metrics || {};
            bot.persona_lines = p.persona_lines || { thinking: [], move: [], win: [], loss: [] };
            bot.raw_features = p.raw_features || {};
            bot.error_message = '';
            await bot.save();
        } else if (job.status === 'failed') {
            const errMsg = job.error || job.progress?.message || 'Training failed';
            if (hadReadyProfile) {
                bot.status = 'ready';
                bot.progress = { stage: 'ready', percent: 100, message: 'Retrain failed; previous model kept.' };
                bot.error_message = errMsg;
            } else {
                bot.status = 'failed';
                bot.error_message = errMsg;
            }
            await bot.save();
        } else {
            await bot.save();
        }
    } catch (err) {
        console.error('Sync bot status error:', err.message);
    }
    return bot;
}

// GET /api/bots - List public ready bots (plus recent training jobs)
router.get('/', optionalAuth, async (req, res) => {
    try {
        const recentCutoff = new Date(Date.now() - 15 * 60 * 1000);
        const query = {
            $or: [
                { status: 'ready', is_public: true },
                ...(req.userId ? [{ creator: req.userId, status: 'training', created_at: { $gte: recentCutoff } }] : [])
            ]
        };

        const [bots, aiServiceOnline] = await Promise.all([
            PlayerBot.find(query).sort({ updated_at: -1 }).limit(50),
            checkAiHealth()
        ]);

        // Sync any still-training bots if AI service is up
        if (aiServiceOnline) {
            await Promise.all(
                bots.filter((b) => b.status === 'training').map((b) => syncBotStatusFromAi(b))
            );
        }

        res.json({
            success: true,
            ai_service_online: aiServiceOnline,
            bots
        });
    } catch (error) {
        console.error('List bots error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/bots/by-user/:username - Find latest ready clone for a CyChess user
router.get('/by-user/:username', optionalAuth, async (req, res) => {
    try {
        const clean = (req.params.username || '').trim();
        if (!clean) return res.json({ success: true, bot: null });

        const targetUser = await User.findByIdentifier(clean);
        const hasDiscriminator = /#[a-zA-Z0-9]{6}$/.test(clean);

        const orClauses = [{ 'sources.cychess_username': { $regex: new RegExp(`^${escapeRegex(clean)}$`, 'i') } }];
        if (targetUser) {
            orClauses.push({ owner_user: targetUser._id });
        } else if (hasDiscriminator) {
            return res.json({ success: true, bot: null });
        }

        const visibilityFilter = req.userId
            ? { $or: [{ is_public: true }, { creator: req.userId }] }
            : { is_public: true };

        const bot = await PlayerBot.findOne({
            $and: [{ $or: orClauses }, visibilityFilter],
            status: 'ready'
        }).sort({ updated_at: -1 });

        res.json({ success: true, bot: bot || null });
    } catch (error) {
        console.error('Get bot by user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/bots/train - Create and train a player clone from multiple sources
router.post('/train', auth, async (req, res) => {
    try {
        const {
            bot_name,
            cychess_username,
            lichess_username,
            chesscom_username,
            pgn_text,
            pgn_player_username,
            max_games_per_source
        } = req.body;

        const cleanCy = (cychess_username || '').trim();
        const cleanLi = (lichess_username || '').trim();
        const cleanCc = (chesscom_username || '').trim();
        const cleanPgn = (pgn_text || '').trim();
        const maxGames = Math.min(1500, Math.max(10, parseInt(max_games_per_source, 10) || 300));

        if (!cleanCy && !cleanLi && !cleanCc && !cleanPgn) {
            return res.status(400).json({
                error: 'Provide at least one source: CyChess username, Lichess username, Chess.com username, or PGN.'
            });
        }

        const onlyCyChess = Boolean(cleanCy) && !cleanLi && !cleanCc && !cleanPgn;
        let cyData = { user: null, games: [] };

        if (cleanCy) {
            cyData = await extractCyChessGamesForUsername(cleanCy, maxGames);
            if (onlyCyChess) {
                if (!cyData.user) {
                    return res.status(404).json({ error: `CyChess user '${cleanCy}' not found.` });
                }
                if (cyData.games.length < 3) {
                    return res.status(400).json({
                        error: `CyChess user '${cleanCy}' has ${cyData.games.length} completed games (need at least 3). Add a Lichess, Chess.com, or PGN source too!`
                    });
                }
            }
        }

        const primaryId = cleanCy || cleanLi || cleanCc || (pgn_player_username || '').trim() || 'Player';
        const resolvedName = (bot_name || '').trim() || `${primaryId}'s Clone`;
        const artifactId = uuidv4();

        const storedCyUsername = cyData.user
            ? (cyData.user.full_name || (cyData.user.discriminator ? `${cyData.user.username}#${cyData.user.discriminator}` : cleanCy))
            : cleanCy;

        const bot = new PlayerBot({
            creator: req.userId || null,
            owner_user: cyData.user ? cyData.user._id : null,
            bot_name: resolvedName.slice(0, 60),
            target_identifier: primaryId,
            avatar: cyData.user?.avatar || '',
            sources: {
                cychess_username: storedCyUsername,
                lichess_username: cleanLi,
                chesscom_username: cleanCc,
                has_pgn_upload: Boolean(cleanPgn)
            },
            max_games_per_source: maxGames,
            ai_artifact_id: artifactId,
            status: 'training',
            progress: {
                stage: 'queued',
                percent: 5,
                message: 'Sending games to AI training service...'
            }
        });

        await bot.save();

        try {
            const { isRemote } = getAiBaseConfig();
            const aiResp = await aiFetch('/jobs/train', {
                method: 'POST',
                json: true,
                timeoutMs: isRemote ? 60000 : 15000,
                body: JSON.stringify({
                    artifact_id: artifactId,
                    bot_name: bot.bot_name,
                    lichess_username: cleanLi || null,
                    chesscom_username: cleanCc || null,
                    cychess_username: cleanCy || null,
                    cychess_games: cyData.games,
                    pgn_text: cleanPgn || null,
                    pgn_player_username: (pgn_player_username || '').trim() || null,
                    max_games_per_source: maxGames
                })
            });

            if (!aiResp.ok) {
                const errBody = await aiResp.json().catch(() => ({}));
                await PlayerBot.findByIdAndDelete(bot._id);
                return res.status(aiResp.status).json({
                    error: errBody.detail || 'AI service rejected training request.'
                });
            }
        } catch (connErr) {
            await PlayerBot.findByIdAndDelete(bot._id);
            return res.status(503).json({
                error: 'AI training service is offline. Start the Python ai-service on port 8000 and retry.'
            });
        }

        res.status(202).json({ success: true, bot });
    } catch (error) {
        console.error('Train bot error:', error);
        res.status(500).json({ error: 'Server error starting bot training' });
    }
});

// GET /api/bots/:botId - Get bot details & sync training progress
router.get('/:botId', optionalAuth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.botId)) {
            return res.status(400).json({ error: 'Invalid bot ID' });
        }
        let bot = await PlayerBot.findById(req.params.botId);
        if (!bot) {
            return res.status(404).json({ error: 'Bot not found' });
        }
        if (!canAccessBot(bot, req.userId)) {
            return res.status(403).json({ error: 'Access denied' });
        }

        if (bot.status === 'training') {
            bot = await syncBotStatusFromAi(bot);
        }

        res.json({ success: true, bot });
    } catch (error) {
        console.error('Get bot error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/bots/:botId/retrain - Re-fetch fresh games from saved sources
router.post('/:botId/retrain', auth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.botId)) {
            return res.status(400).json({ error: 'Invalid bot ID' });
        }
        const bot = await PlayerBot.findById(req.params.botId);
        if (!bot) {
            return res.status(404).json({ error: 'Bot not found' });
        }
        if (!bot.creator || bot.creator.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Only the creator can retrain this bot' });
        }

        const { cychess_username, lichess_username, chesscom_username } = bot.sources || {};
        if (!cychess_username && !lichess_username && !chesscom_username) {
            return res.status(400).json({
                error: 'This bot was trained from a PGN upload only; create a new clone with updated PGN.'
            });
        }

        let cyData = { user: null, games: [] };
        if (cychess_username) {
            cyData = await extractCyChessGamesForUsername(cychess_username, bot.max_games_per_source || 300);
        }

        try {
            const { isRemote } = getAiBaseConfig();
            const aiResp = await aiFetch('/jobs/train', {
                method: 'POST',
                json: true,
                timeoutMs: isRemote ? 60000 : 15000,
                body: JSON.stringify({
                    artifact_id: bot.ai_artifact_id,
                    bot_name: bot.bot_name,
                    lichess_username: lichess_username || null,
                    chesscom_username: chesscom_username || null,
                    cychess_username: cychess_username || null,
                    cychess_games: cyData.games,
                    max_games_per_source: bot.max_games_per_source || 300
                })
            });

            if (!aiResp.ok) {
                const errBody = await aiResp.json().catch(() => ({}));
                return res.status(aiResp.status).json({ error: errBody.detail || 'Retrain failed' });
            }
        } catch {
            return res.status(503).json({ error: 'AI service is offline.' });
        }

        bot.status = 'training';
        bot.error_message = '';
        bot.progress = { stage: 'queued', percent: 5, message: 'Refreshing games and retraining...' };
        await bot.save();

        res.status(202).json({ success: true, bot });
    } catch (error) {
        console.error('Retrain bot error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/bots/:botId/move - Request live bot move
router.post('/:botId/move', optionalAuth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.botId)) {
            return res.status(400).json({ error: 'Invalid bot ID' });
        }
        const bot = await PlayerBot.findById(req.params.botId);
        if (!bot) {
            return res.status(404).json({ error: 'Bot not found' });
        }
        if (!canAccessBot(bot, req.userId)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        if (bot.status !== 'ready') {
            return res.status(400).json({ error: 'Bot is not ready yet' });
        }

        const { fen, moves_uci, opponent_elo } = req.body;
        if (!fen) {
            return res.status(400).json({ error: 'FEN is required' });
        }

        const { isRemote } = getAiBaseConfig();
        const aiResp = await aiFetch(`/bots/${bot.ai_artifact_id}/move`, {
            method: 'POST',
            json: true,
            timeoutMs: isRemote ? 60000 : 15000,
            body: JSON.stringify({
                fen,
                moves_uci: Array.isArray(moves_uci) ? moves_uci : [],
                opponent_elo: parseInt(opponent_elo, 10) || 1200,
                profile_fallback: {
                    artifact_id: bot.ai_artifact_id,
                    bot_name: bot.bot_name,
                    estimated_rating: bot.estimated_rating,
                    archetype: bot.archetype,
                    style_summary: bot.style_summary,
                    style_dna: bot.style_dna,
                    skill_profile: bot.skill_profile,
                    openings: bot.openings,
                    persona_lines: bot.persona_lines,
                    raw_features: bot.raw_features
                }
            })
        });

        if (!aiResp.ok) {
            const errBody = await aiResp.json().catch(() => ({}));
            return res.status(aiResp.status).json({ error: errBody.detail || 'AI move failed' });
        }

        const moveData = await aiResp.json();

        if (!Array.isArray(moves_uci) || moves_uci.length <= 1) {
            PlayerBot.updateOne({ _id: bot._id }, { $inc: { games_played_against: 1 } }).catch(() => {});
        }

        res.json({ success: true, ...moveData });
    } catch (error) {
        console.error('Bot move error:', error);
        res.status(502).json({ error: 'Failed to reach AI service for move generation.' });
    }
});

// DELETE /api/bots/:botId - Delete bot and AI artifact
router.delete('/:botId', auth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.botId)) {
            return res.status(400).json({ error: 'Invalid bot ID' });
        }
        const bot = await PlayerBot.findById(req.params.botId);
        if (!bot) {
            return res.status(404).json({ error: 'Bot not found' });
        }

        if (!bot.creator || bot.creator.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Only the creator can delete this bot' });
        }

        try {
            const { isRemote } = getAiBaseConfig();
            await aiFetch(`/bots/${bot.ai_artifact_id}`, {
                method: 'DELETE',
                timeoutMs: isRemote ? 10000 : 5000
            });
        } catch {
            // Proceed with DB deletion even if AI service is temporarily unreachable
        }

        await PlayerBot.findByIdAndDelete(bot._id);
        res.json({ success: true });
    } catch (error) {
        console.error('Delete bot error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
