const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { Chess } = require('chess.js');
const auth = require('../middleware/auth');
const { optionalAuth } = auth;
const Game = require('../models/Game');
const User = require('../models/User');
const Notification = require('../models/Notification');
const stockfishPool = require('../utils/stockfishPool');
const { extractPgnTag } = require('../utils/text');
const { createRateLimiter } = require('../middleware/rateLimit');

router.post('/create', auth, async (req, res) => {
    try {
        const { time_control, increment, preferred_color } = req.body;

        const minutes = time_control === undefined || time_control === null || time_control === ''
            ? 10
            : Number(time_control);
        const inc = increment === undefined || increment === null || increment === ''
            ? 0
            : Number(increment);

        if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) {
            return res.status(400).json({ error: 'time_control must be between 1 and 180 minutes' });
        }
        if (!Number.isFinite(inc) || inc < 0 || inc > 60) {
            return res.status(400).json({ error: 'increment must be between 0 and 60 seconds' });
        }

        const totalSeconds = Math.round(minutes) * 60;
        const safeInc = Math.round(inc);
        let whitePlayerId = req.userId;
        let blackPlayerId = null;

        if (preferred_color === 'black') {
            whitePlayerId = null;
            blackPlayerId = req.userId;
        } else if (preferred_color === 'random') {
            const isWhite = Math.random() < 0.5;
            if (!isWhite) {
                whitePlayerId = null;
                blackPlayerId = req.userId;
            }
        }

        const game = new Game({
            room_id: uuidv4(),
            white_player: whitePlayerId,
            black_player: blackPlayerId,
            time_control: {
                initial: totalSeconds,
                increment: safeInc
            },
            white_time: totalSeconds,
            black_time: totalSeconds,
            last_move_time: null
        });

        await game.save();

        res.json({
            success: true,
            room_id: game.room_id,
            url: `/game/${game.room_id}`,
            your_color: (whitePlayerId && whitePlayerId.toString() === req.userId.toString()) ? 'white' : 'black'
        });

    } catch (error) {
        console.error('Create game error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

async function joinWaitingGame(room_id, userId, io) {
    if (typeof room_id !== 'string' || !room_id.trim()) {
        return { status: 400, body: { error: 'Room ID is required' } };
    }

    const game = await Game.findOne({ room_id });
    if (!game) {
        return { status: 404, body: { error: 'Game not found' } };
    }

    const userIdStr = userId.toString();
    const isWhite = Boolean(game.white_player && game.white_player.toString() === userIdStr);
    const isBlack = Boolean(game.black_player && game.black_player.toString() === userIdStr);

    if (isWhite || isBlack) {
        return {
            status: 200,
            body: { success: true, message: 'Rejoined game', your_color: isWhite ? 'white' : 'black' }
        };
    }

    if (game.status !== 'waiting') {
        return { status: 400, body: { error: 'Game is not open for joining' } };
    }

    const seatField = !game.white_player ? 'white_player' : (!game.black_player ? 'black_player' : null);
    if (!seatField) {
        return { status: 400, body: { error: 'Game is full' } };
    }

    const otherField = seatField === 'white_player' ? 'black_player' : 'white_player';
    const startsNow = Boolean(game[otherField]);
    const now = new Date();

    const updated = await Game.findOneAndUpdate(
        { room_id, status: 'waiting', [seatField]: null },
        {
            $set: {
                [seatField]: userId,
                ...(startsNow ? { status: 'active', last_move_time: now } : {})
            }
        },
        { new: true }
    );

    if (!updated) {
        return { status: 409, body: { error: 'Game is already full or no longer waiting' } };
    }

    if (updated.status === 'active') {
        io?.scheduleClockTimeout?.(updated);
        await updated.populate('white_player', 'username discriminator rating avatar');
        await updated.populate('black_player', 'username discriminator rating avatar');

        if (io) {
            io.to(room_id).emit('game_start', {
                white_player: updated.white_player,
                black_player: updated.black_player,
                white_time: updated.white_time,
                black_time: updated.black_time,
                fen: updated.fen,
                message: 'Game started!'
            });

            io.to(room_id).emit('chat_system_message', {
                text: 'Game Started',
                timestamp: now.toISOString(),
                type: 'system'
            });
        }
    }

    const userColor = seatField === 'white_player' ? 'white' : 'black';
    return { status: 200, body: { success: true, message: `Joined as ${userColor}`, your_color: userColor } };
}

router.post('/join', auth, async (req, res) => {
    try {
        const result = await joinWaitingGame(req.body.room_id, req.userId, req.app.get('io'));
        return res.status(result.status).json(result.body);
    } catch (error) {
        console.error('Join game error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/history', auth, async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const perPage = Math.min(50, Math.max(1, parseInt(req.query.per_page, 10) || 10));
        const skip = (page - 1) * perPage;

        const query = {
            $or: [
                { white_player: req.userId },
                { black_player: req.userId }
            ],
            status: 'completed'
        };

        const [total, games] = await Promise.all([
            Game.countDocuments(query),
            Game.find(query)
                .sort({ completed_at: -1 })
                .skip(skip)
                .limit(perPage)
                .select('-moves')
                .populate('white_player', 'username discriminator')
                .populate('black_player', 'username discriminator')
                .lean()
        ]);

        const gamesData = games.map(game => ({
            id: game._id,
            room_id: game.room_id,
            white_player_id: game.white_player?._id || null,
            black_player_id: game.black_player?._id || null,
            white_player_username: game.white_player?.username || extractPgnTag(game.pgn, 'White') || 'AI',
            black_player_username: game.black_player?.username || extractPgnTag(game.pgn, 'Black') || 'AI',
            status: game.status,
            result: game.result,
            created_at: game.created_at,
            completed_at: game.completed_at
        }));

        res.json({
            games: gamesData,
            pagination: {
                page,
                per_page: perPage,
                total,
                pages: Math.ceil(total / perPage),
                has_next: page < Math.ceil(total / perPage),
                has_prev: page > 1
            }
        });

    } catch (error) {
        console.error('Get history error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

function resolveGamePgn(game) {
    if (game.pgn && game.pgn.trim()) return game.pgn;
    if (!Array.isArray(game.moves) || game.moves.length === 0) return '';
    return game.moves
        .map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san))
        .join(' ');
}

function sendGameDetails(game, req, res) {
    if (!game) {
        return res.status(404).json({ error: 'Game not found' });
    }

    const isWhite = game.white_player && game.white_player._id.toString() === req.userId.toString();
    const isBlack = game.black_player && game.black_player._id.toString() === req.userId.toString();
    const { white_time, black_time } = Game.getLiveClocks(game);

    return res.json({
        success: true,
        is_player: isWhite || isBlack,
        user_side: isWhite ? 'white' : (isBlack ? 'black' : 'spectator'),
        game: {
            id: game._id,
            room_id: game.room_id,
            white_player: game.white_player,
            black_player: game.black_player,
            fen: game.fen,
            pgn: resolveGamePgn(game),
            status: game.status,
            white_time,
            black_time,
            time_control: game.time_control,
            current_turn: game.current_turn,
            last_move_time: game.last_move_time,
            result: game.result,
            termination_reason: game.termination_reason
        }
    });
}

router.get('/id/:gameId', auth, async (req, res) => {
    try {
        const game = await Game.findById(req.params.gameId)
            .populate('white_player', 'username discriminator rating avatar')
            .populate('black_player', 'username discriminator rating avatar')
            .populate('winner', 'username');

        sendGameDetails(game, req, res);
    } catch (error) {
        console.error('Get game by ID error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:roomId', auth, async (req, res) => {
    try {
        const game = await Game.findOne({ room_id: req.params.roomId })
            .populate('white_player', 'username discriminator rating avatar')
            .populate('black_player', 'username discriminator rating avatar')
            .populate('winner', 'username');

        sendGameDetails(game, req, res);
    } catch (error) {
        console.error('Get game error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:roomId/moves', auth, async (req, res) => {
    try {
        const game = await Game.findOne({ room_id: req.params.roomId });
        if (!game) return res.status(404).json({ error: 'Game not found' });

        const moves = game.moves.map((m, index) => ({
            move_number: index + 1,
            san: m.san,
            uci: m.from + m.to,
            fen: m.fen_after
        }));

        res.json({ success: true, moves });

    } catch (error) {
        console.error('Get moves error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/invite/:friendId', auth, async (req, res) => {
    try {
        const { room_id } = req.body;

        if (!room_id) {
            return res.status(400).json({ error: 'Room ID required' });
        }

        const game = await Game.findOne({ room_id });
        if (!game) {
            return res.status(404).json({ error: 'Game not found' });
        }

        const isCreator = (game.white_player && game.white_player.toString() === req.userId.toString()) ||
            (game.black_player && game.black_player.toString() === req.userId.toString());

        if (!isCreator) {
            return res.status(403).json({ error: 'Only room creator can invite' });
        }

        const friend = await User.findById(req.params.friendId);
        if (!friend) {
            return res.status(404).json({ error: 'Friend not found' });
        }

        const isBlocked =
            (req.user.blockedUsers || []).some((id) => id.toString() === friend._id.toString()) ||
            (friend.blockedUsers || []).some((id) => id.toString() === req.userId.toString());
        if (isBlocked) {
            return res.status(403).json({ error: 'Cannot invite this user' });
        }

        const notification = new Notification({
            user: friend._id,
            type: 'game_invite',
            title: 'Game Invitation',
            message: `${req.user.username} invited you to play chess`,
            data: {
                room_id: room_id,
                sender_id: req.userId,
                sender_username: req.user.username
            }
        });
        await notification.save();

        req.app.get('io').to(`user_${friend._id}`).emit('new_notification', {
            id: notification._id,
            type: 'game_invite',
            title: 'Game Invitation',
            message: `${req.user.username} invited you to play chess`,
            data: notification.data
        });

        res.json({
            success: true,
            message: `Invite sent to ${friend.username}`,
            invite_url: `/game/${room_id}`
        });

    } catch (error) {
        console.error('Invite error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:gameId/pgn', auth, async (req, res) => {
    try {
        const game = await Game.findById(req.params.gameId);

        if (!game) {
            return res.status(404).json({ error: 'Game not found' });
        }

        const isPlayer = (game.white_player && game.white_player.toString() === req.userId.toString()) ||
            (game.black_player && game.black_player.toString() === req.userId.toString());

        if (game.status !== 'completed' && !isPlayer) {
            return res.status(403).json({ error: 'Unauthorized' });
        }

        res.json({
            success: true,
            pgn: resolveGamePgn(game)
        });

    } catch (error) {
        console.error('Get PGN error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/friend/:friendId/active-game', auth, async (req, res) => {
    try {
        const friendId = req.params.friendId;

        const game = await Game.findOne({
            $or: [
                { white_player: friendId },
                { black_player: friendId }
            ],
            status: 'active'
        });

        if (!game) {
            return res.status(404).json({ error: 'No active game found' });
        }

        res.json({
            success: true,
            room_id: game.room_id
        });

    } catch (error) {
        console.error('Get friend active game error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

const VALID_AI_RESULTS = new Set(['white_win', 'black_win', 'draw']);
const VALID_TERMINATION_REASONS = new Set([
    'checkmate',
    'stalemate',
    'insufficient_material',
    'threefold_repetition',
    'fifty_move_rule',
    'draw',
    'agreement',
    'draw_agreement',
    'resignation',
    'timeout',
    'abandoned'
]);

// Save a completed AI game to history
router.post('/save-ai', auth, async (req, res) => {
    try {
        const { pgn, result, termination_reason, opponent_name, player_color } = req.body;

        if (!['white', 'black'].includes(player_color)) {
            return res.status(400).json({ error: 'player_color must be white or black' });
        }
        if (!VALID_AI_RESULTS.has(result)) {
            return res.status(400).json({ error: 'Invalid game result' });
        }
        const normalizedReason = !termination_reason || termination_reason === 'normal'
            ? null
            : termination_reason;
        if (normalizedReason !== null && !VALID_TERMINATION_REASONS.has(normalizedReason)) {
            return res.status(400).json({ error: 'Invalid termination_reason' });
        }

        const playerId = req.userId;
        const whiteId = player_color === 'white' ? playerId : null;
        const blackId = player_color === 'black' ? playerId : null;
        const safePgn = pgn || (opponent_name ? `[Opponent "${String(opponent_name)}"]\n` : '');

        const game = new Game({
            room_id: uuidv4(),
            white_player: whiteId,
            black_player: blackId,
            status: 'completed',
            result,
            termination_reason: normalizedReason,
            pgn: safePgn,
            completed_at: new Date(),
            moves: [],
            time_control: { initial: 0, increment: 0 },
            white_time: 0,
            black_time: 0,
        });

        await game.save();

        res.json({ success: true, game_id: game._id });
    } catch (error) {
        console.error('Save AI game error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

const streamLimiter = createRateLimiter(
    parseInt(process.env.ANALYZE_STREAM_RPM, 10) || 6,
    60_000,
    'Too many analysis requests, please wait a moment'
);
const fenLimiter = createRateLimiter(
    parseInt(process.env.ANALYZE_FEN_RPM, 10) || 30,
    60_000,
    'Too many analysis requests, please wait a moment'
);

// Stream fast native Stockfish evaluations for every ply of a PGN
router.post('/analyze-stream', optionalAuth, streamLimiter, async (req, res) => {
    const { pgn, startIndex: rawStart = 0, depth: rawDepth = 12 } = req.body || {};

    if (typeof pgn !== 'string' || !pgn.trim() || pgn.length > 200000) {
        return res.status(400).json({ error: 'Valid PGN string is required' });
    }

    const startIndex = Math.max(0, parseInt(rawStart, 10) || 0);
    const depth = Math.min(16, Math.max(8, parseInt(rawDepth, 10) || 12));

    const chess = new Chess();
    try {
        chess.loadPgn(pgn);
    } catch {
        return res.status(400).json({ error: 'Invalid PGN format' });
    }

    const history = chess.history({ verbose: true });
    if (history.length === 0 || history.length > 500) {
        return res.status(400).json({ error: 'PGN must contain between 1 and 500 moves' });
    }

    if (!stockfishPool.isAvailable()) {
        return res.status(503).json({ error: 'Native Stockfish engine unavailable' });
    }

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
    }

    if (startIndex >= history.length) {
        return res.end();
    }

    let closed = false;
    res.on('close', () => {
        if (!res.writableEnded) {
            closed = true;
        }
    });

    const fens = [history[startIndex].before];
    for (let i = startIndex; i < history.length; i++) {
        fens.push(history[i].after);
    }

    const evals = new Array(fens.length).fill(null);
    let cursor = 0;
    let nextIdx = 0;
    const workerCount = Math.min(4, fens.length);

    try {
        await Promise.all(
            Array.from({ length: workerCount }, async () => {
                while (!closed) {
                    const k = nextIdx++;
                    if (k >= fens.length) break;
                    const resEval = await stockfishPool.evaluateFen(fens[k], depth, () => closed);
                    if (closed || !resEval) return;
                    evals[k] = resEval;

                    while (!closed && cursor < fens.length - 1 && evals[cursor] && evals[cursor + 1]) {
                        res.write(
                            JSON.stringify({
                                index: startIndex + cursor,
                                evalBefore: evals[cursor],
                                evalAfter: evals[cursor + 1],
                            }) + '\n'
                        );
                        cursor += 1;
                    }
                }
            })
        );
        if (!closed) {
            res.end();
        }
    } catch (error) {
        console.error('Analyze stream error:', error);
        if (!closed) {
            res.write(JSON.stringify({ error: error.message || 'Analysis failed' }) + '\n');
            res.end();
        }
    }
});

// Evaluate a single FEN position using the native Stockfish pool
router.post('/analyze-fen', optionalAuth, fenLimiter, async (req, res) => {
    const { fen, depth: rawDepth = 15 } = req.body || {};

    if (typeof fen !== 'string' || !fen.trim()) {
        return res.status(400).json({ error: 'Valid FEN string is required' });
    }

    try {
        new Chess(fen);
    } catch {
        return res.status(400).json({ error: 'Invalid FEN format' });
    }

    if (!stockfishPool.isAvailable()) {
        return res.status(503).json({ error: 'Native Stockfish engine unavailable' });
    }

    const depth = Math.min(18, Math.max(8, parseInt(rawDepth, 10) || 15));

    try {
        const result = await stockfishPool.evaluateFen(fen, depth);
        res.json({ success: true, engine: 'native', ...result, pv: result.pv || '' });
    } catch (error) {
        console.error('Analyze FEN error:', error);
        const status = error?.code === 'QUEUE_FULL' ? 503 : 500;
        res.status(status).json({ error: error.message || 'FEN analysis failed' });
    }
});

router.joinWaitingGame = joinWaitingGame;
router.resetAnalysisLimiters = () => {
    streamLimiter.reset();
    fenLimiter.reset();
};

module.exports = router;
