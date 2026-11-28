const { Chess } = require('chess.js');
const jwt = require('jsonwebtoken');
const Game = require('../models/Game');
const User = require('../models/User');
const { getJwtSecret } = require('../middleware/auth');
const { calculateEloRating } = require('../utils/elo');
const { updateTournamentStandings, pairArenaPlayers } = require('../utils/tournamentPairing');
const mongoose = require('mongoose');

async function updateRatings(game) {
    if (!game.result || !game.white_player || !game.black_player) return null;

    try {
        const [whiteUser, blackUser] = await Promise.all([
            User.findById(game.white_player),
            User.findById(game.black_player)
        ]);

        if (!whiteUser || !blackUser) return null;

        let whiteScore = 0.5;
        if (game.result === 'white_win') whiteScore = 1;
        else if (game.result === 'black_win') whiteScore = 0;

        const blackScore = 1 - whiteScore;

        const whiteNewRating = calculateEloRating(whiteUser.rating, blackUser.rating, whiteScore);
        const blackNewRating = calculateEloRating(blackUser.rating, whiteUser.rating, blackScore);
        const whiteDelta = whiteNewRating - whiteUser.rating;
        const blackDelta = blackNewRating - blackUser.rating;

        const whiteStatField = game.result === 'white_win' ? 'wins' : (game.result === 'black_win' ? 'losses' : 'draws');
        const blackStatField = game.result === 'black_win' ? 'wins' : (game.result === 'white_win' ? 'losses' : 'draws');

        const [updatedWhite, updatedBlack] = await Promise.all([
            User.findByIdAndUpdate(
                whiteUser._id,
                { $inc: { rating: whiteDelta, [`game_stats.${whiteStatField}`]: 1 } },
                { new: true }
            ),
            User.findByIdAndUpdate(
                blackUser._id,
                { $inc: { rating: blackDelta, [`game_stats.${blackStatField}`]: 1 } },
                { new: true }
            )
        ]);

        return {
            white_new_rating: updatedWhite?.rating ?? whiteNewRating,
            black_new_rating: updatedBlack?.rating ?? blackNewRating
        };
    } catch (err) {
        console.error('Error updating ratings:', err);
        return null;
    }
}

const abandonmentTimers = new Map();
// shortcut: in-memory per-process timers, move to a shared job queue when running multiple server instances
const clockTimers = new Map();
const pendingDrawOffers = new Map();

const matchmakingQueue = new Map();
let matchmakingInterval = null;
let isProcessingMatchmaking = false;

const MAX_RATING_RANGE = 1000;
const INITIAL_RANGE = 50;
const RANGE_EXPANSION = 50;
const MATCHING_INTERVAL = 2000;

async function broadcastStatusToFriends(io, userId, newStatus) {
    try {
        if (!mongoose.Types.ObjectId.isValid(userId)) return;

        const FriendRequest = mongoose.models.FriendRequest || require('../models/FriendRequest');
        const links = await FriendRequest.find({
            status: 'accepted',
            $or: [{ sender: userId }, { receiver: userId }]
        })
            .select('sender receiver')
            .lean();

        const uid = userId.toString();
        const isOnline = newStatus !== 'offline';
        for (const link of links) {
            const friendId = link.sender?.toString() === uid ? link.receiver : link.sender;
            if (friendId) {
                io.to(`user_${friendId}`).emit('friend_status_update', {
                    user_id: uid,
                    status: newStatus,
                    is_online: isOnline
                });
            }
        }
    } catch (err) {
        console.error('Error broadcasting status:', err);
    }
}

function broadcastSystemMessage(io, room_id, message) {
    io.to(room_id).emit('chat_system_message', {
        text: message,
        timestamp: new Date().toISOString(),
        type: 'system'
    });
}

async function processMatchmakingQueue(io) {
    if (isProcessingMatchmaking || matchmakingQueue.size === 0) return;
    isProcessingMatchmaking = true;

    try {
        const queueArray = Array.from(matchmakingQueue.entries());
        const matched = new Set();

        for (const [userId, userData] of queueArray) {
            if (matched.has(userId)) continue;

            userData.currentRange += RANGE_EXPANSION;

            if (userData.currentRange > MAX_RATING_RANGE) {
                io.to(`user_${userId}`).emit('match_cancelled', {
                    message: 'No players found in your rating range'
                });
                matchmakingQueue.delete(userId);
                console.log(`❌ Matchmaking cancelled for user ${userId} - max range exceeded`);
                continue;
            }

            for (const [otherUserId, otherUserData] of queueArray) {
                if (userId === otherUserId || matched.has(otherUserId)) continue;

                if (userData.timeControl !== otherUserData.timeControl) continue;

                const ratingDiff = Math.abs(userData.rating - otherUserData.rating);
                const withinUser1Range = ratingDiff <= userData.currentRange;
                const withinUser2Range = ratingDiff <= otherUserData.currentRange;

                if (withinUser1Range && withinUser2Range) {
                    matched.add(userId);
                    matched.add(otherUserId);
                    matchmakingQueue.delete(userId);
                    matchmakingQueue.delete(otherUserId);

                    try {
                        await createMatchmakingGame(io, userId, otherUserId, userData.timeControl);
                    } catch (error) {
                        console.error('Error creating matchmaking game:', error);
                        io.to(`user_${userId}`).emit('match_cancelled', { message: 'Failed to create match' });
                        io.to(`user_${otherUserId}`).emit('match_cancelled', { message: 'Failed to create match' });
                    }

                    break;
                }
            }

            if (!matched.has(userId)) {
                const minRating = userData.rating - userData.currentRange;
                const maxRating = userData.rating + userData.currentRange;
                io.to(`user_${userId}`).emit('rating_range_update', {
                    minRating,
                    maxRating,
                    currentRange: userData.currentRange
                });
            }
        }
    } finally {
        isProcessingMatchmaking = false;
    }
}

async function createMatchmakingGame(io, userId1, userId2, timeControl) {
    const { v4: uuidv4 } = require('uuid');

    const isUser1White = Math.random() < 0.5;
    const whitePlayerId = isUser1White ? userId1 : userId2;
    const blackPlayerId = isUser1White ? userId2 : userId1;

    const totalSeconds = timeControl * 60;

    const game = new Game({
        room_id: uuidv4(),
        white_player: whitePlayerId,
        black_player: blackPlayerId,
        time_control: {
            initial: totalSeconds,
            increment: 0
        },
        white_time: totalSeconds,
        black_time: totalSeconds,
        status: 'active',
        last_move_time: new Date()
    });

    await game.save();
    scheduleClockTimeout(io, game);
    await game.populate('white_player', 'username discriminator rating avatar');
    await game.populate('black_player', 'username discriminator rating avatar');

    io.to(`user_${userId1}`).emit('match_found', {
        room_id: game.room_id,
        your_color: isUser1White ? 'white' : 'black',
        opponent: isUser1White ? game.black_player : game.white_player,
        white_player: game.white_player,
        black_player: game.black_player
    });

    io.to(`user_${userId2}`).emit('match_found', {
        room_id: game.room_id,
        your_color: isUser1White ? 'black' : 'white',
        opponent: isUser1White ? game.white_player : game.black_player,
        white_player: game.white_player,
        black_player: game.black_player
    });

    console.log(`✓ Match created: ${game.room_id} - ${whitePlayerId} (white) vs ${blackPlayerId} (black)`);
}

function startMatchmakingInterval(io) {
    if (matchmakingInterval) return;

    matchmakingInterval = setInterval(() => {
        if (matchmakingQueue.size === 0) {
            clearInterval(matchmakingInterval);
            matchmakingInterval = null;
            return;
        }
        processMatchmakingQueue(io);
    }, MATCHING_INTERVAL);
    if (typeof matchmakingInterval.unref === 'function') {
        matchmakingInterval.unref();
    }

    console.log('✓ Matchmaking interval started');
}

function isGamePlayer(game, userId) {
    if (!game || !userId) return false;
    const uid = userId.toString();
    const whiteId = game.white_player?._id || game.white_player;
    const blackId = game.black_player?._id || game.black_player;
    return Boolean((whiteId && whiteId.toString() === uid) || (blackId && blackId.toString() === uid));
}

const START_FEN_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

function fenPrefix(fen) {
    return typeof fen === 'string' ? fen.split(' ').slice(0, 4).join(' ') : '';
}

function isThreefoldFromHistory(moves, nextFen) {
    const target = fenPrefix(nextFen);
    if (!target) return false;
    let count = (target === START_FEN_KEY ? 1 : 0) + 1;
    for (const m of moves || []) {
        if (fenPrefix(m?.fen_after) === target) {
            count += 1;
            if (count >= 3) return true;
        }
    }
    return false;
}

function clearClockTimer(roomId) {
    if (!roomId) return;
    const existing = clockTimers.get(roomId);
    if (existing) {
        clearTimeout(existing);
        clockTimers.delete(roomId);
    }
}

function scheduleClockTimeout(io, game) {
    clearClockTimer(game?.room_id);
    if (!game || game.status !== 'active') return;
    if (game.time_control && game.time_control.initial <= 0) return;

    const isWhite = game.current_turn === 'white';
    const base = isWhite ? game.white_time : game.black_time;
    if (!Number.isFinite(base)) return;

    const elapsed = game.last_move_time
        ? Math.max(0, (Date.now() - new Date(game.last_move_time).getTime()) / 1000)
        : 0;
    const delayMs = Math.max(0, Math.ceil((base - elapsed) * 1000)) + 250;
    const roomId = game.room_id;

    const timeout = setTimeout(() => {
        clockTimers.delete(roomId);
        checkAndFinalizeTimeout(io, roomId).catch((err) => console.error('Clock timeout error:', err));
    }, delayMs);
    timeout.unref?.();
    clockTimers.set(roomId, timeout);
}

async function checkAndFinalizeTimeout(io, roomId) {
    const game = await Game.findOne({ room_id: roomId });
    if (!game || game.status !== 'active') return false;

    const isWhite = game.current_turn === 'white';
    const base = isWhite ? game.white_time : game.black_time;
    if (!Number.isFinite(base) || (game.time_control && game.time_control.initial <= 0)) {
        return false;
    }

    const elapsed = game.last_move_time
        ? Math.max(0, (Date.now() - new Date(game.last_move_time).getTime()) / 1000)
        : 0;
    const remaining = base - elapsed;

    if (remaining > 0.05) {
        scheduleClockTimeout(io, game);
        return false;
    }

    const finalized = await finalizeGame(io, roomId, {
        result: isWhite ? 'black_win' : 'white_win',
        termination_reason: 'timeout',
        winner: isWhite ? game.black_player : game.white_player,
        extraSet: {
            white_time: isWhite ? 0 : game.white_time,
            black_time: isWhite ? game.black_time : 0
        },
        systemMessage: `${isWhite ? 'White' : 'Black'} ran out of time`
    });
    return Boolean(finalized);
}

async function finalizeGame(io, room_id, {
    result,
    termination_reason,
    winner = null,
    extraFilter = {},
    extraSet = {},
    movePush = null,
    emitGameOver = true,
    systemMessage = null
}) {
    const updateDoc = {
        $set: {
            status: 'completed',
            result,
            termination_reason,
            winner,
            completed_at: new Date(),
            ...extraSet
        }
    };
    if (movePush) {
        updateDoc.$push = { moves: movePush };
    }

    const updatedGame = await Game.findOneAndUpdate(
        { room_id, status: 'active', ...extraFilter },
        updateDoc,
        { new: true }
    );
    if (!updatedGame) return null;

    pendingDrawOffers.delete(room_id);
    clearClockTimer(room_id);
    if (abandonmentTimers.has(room_id)) {
        clearTimeout(abandonmentTimers.get(room_id).timeout);
        abandonmentTimers.delete(room_id);
    }

    let tournamentUpdate = null;
    try {
        tournamentUpdate = await updateTournamentStandings(updatedGame._id);
        if (tournamentUpdate) {
            io.to(`tournament_${tournamentUpdate.tournamentId}`).emit('tournament_match_completed', {
                match_id: tournamentUpdate.matchId,
                result: updatedGame.result
            });
            io.to(`tournament_${tournamentUpdate.tournamentId}`).emit('tournament_leaderboard_update', {
                tournament_id: tournamentUpdate.tournamentId
            });
            if (tournamentUpdate.format === 'arena') {
                pairArenaPlayers(tournamentUpdate.tournamentId, io).catch((e) =>
                    console.error('Arena pairing error:', e)
                );
            }
        }
    } catch (err) {
        console.error('Error updating tournament standings:', err);
    }

    const newRatings = (!tournamentUpdate || tournamentUpdate.isRanked)
        ? await updateRatings(updatedGame)
        : null;

    if (emitGameOver) {
        io.to(room_id).emit('game_over', {
            result: updatedGame.result,
            reason: termination_reason,
            winner: updatedGame.winner,
            new_ratings: newRatings
        });
    }

    if (systemMessage) {
        broadcastSystemMessage(io, room_id, systemMessage);
    }

    const whiteId = updatedGame.white_player?._id || updatedGame.white_player;
    const blackId = updatedGame.black_player?._id || updatedGame.black_player;
    for (const pid of [whiteId, blackId]) {
        if (pid && mongoose.Types.ObjectId.isValid(pid)) {
            await User.findByIdAndUpdate(pid, { status: 'online' });
            await broadcastStatusToFriends(io, pid, 'online');
        }
    }

    return { game: updatedGame, newRatings };
}

function registerGameSocket(io) {
    io.scheduleClockTimeout = (game) => scheduleClockTimeout(io, game);
    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token ||
                socket.handshake.headers?.authorization?.replace('Bearer ', '');

            if (token) {
                const decoded = jwt.verify(token, getJwtSecret());
                const user = await User.findById(decoded.userId).select('_id');
                if (!user) {
                    return next(new Error('Authentication failed'));
                }
                socket.userId = user._id.toString();
                socket.isGuest = false;
                return next();
            }

            const guestId = socket.handshake.auth?.guestId;
            if (typeof guestId === 'string' && /^guest_[a-zA-Z0-9_-]{1,40}$/.test(guestId)) {
                socket.userId = guestId;
                socket.isGuest = true;
                return next();
            }

            return next(new Error('Authentication required'));
        } catch (err) {
            return next(new Error('Authentication failed'));
        }
    });

    async function activateSocketSession(socket) {
        if (!socket.userId || socket._sessionActivated) return;
        socket._sessionActivated = true;
        socket.join(`user_${socket.userId}`);

        if (!socket.isGuest && mongoose.Types.ObjectId.isValid(socket.userId)) {
            try {
                await User.findByIdAndUpdate(socket.userId, { status: 'online' });
                await broadcastStatusToFriends(io, socket.userId, 'online');
                const activeGame = await Game.findOne({
                    $or: [{ white_player: socket.userId }, { black_player: socket.userId }],
                    status: 'active'
                });
                if (activeGame) {
                    socket.emit('active_game_found', { room_id: activeGame.room_id });
                }
            } catch (err) {
                console.error('Error activating socket session:', err);
            }
        }
    }

    io.on('connection', (socket) => {
        console.log(` User connected: ${socket.id} (${socket.userId})`);
        activateSocketSession(socket);

        socket.on('authenticate', async () => {
            await activateSocketSession(socket);
        });

        socket.on('join_matchmaking_queue', async (data = {}) => {
            const { timeControl } = data;

            if (!socket.userId) {
                socket.emit('error', { message: 'Not authenticated' });
                return;
            }

            try {
                if (!mongoose.Types.ObjectId.isValid(socket.userId)) {
                    socket.emit('error', { message: 'Guests cannot join matchmaking' });
                    return;
                }

                const user = await User.findById(socket.userId);
                if (!user) {
                    socket.emit('error', { message: 'User not found' });
                    return;
                }

                const parsedTime = parseInt(timeControl, 10);
                if (!Number.isFinite(parsedTime) || parsedTime <= 0 || parsedTime > 180) {
                    socket.emit('error', { message: 'Invalid time control' });
                    return;
                }

                matchmakingQueue.set(socket.userId.toString(), {
                    rating: user.rating,
                    timeControl: parsedTime,
                    joinedAt: new Date(),
                    currentRange: INITIAL_RANGE
                });
                startMatchmakingInterval(io);

                await User.findByIdAndUpdate(socket.userId, { status: 'online' });

                console.log(`✓ User ${socket.userId} joined matchmaking queue (rating: ${user.rating}, time: ${timeControl}min)`);

                socket.emit('queue_joined', {
                    message: 'Searching for opponent...',
                    initialRange: INITIAL_RANGE
                });

            } catch (error) {
                console.error('Join matchmaking queue error:', error);
                socket.emit('error', { message: 'Failed to join queue' });
            }
        });

        socket.on('leave_matchmaking_queue', async () => {
            if (!socket.userId) return;

            const userId = socket.userId.toString();
            if (matchmakingQueue.has(userId)) {
                matchmakingQueue.delete(userId);
                console.log(`✓ User ${userId} left matchmaking queue`);

                socket.emit('queue_left', {
                    message: 'Matchmaking cancelled'
                });
            }
        });

        socket.on('join_game', async (data) => {
            const { room_id } = data;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game) {
                    socket.emit('error', { message: 'Game not found' });
                    return;
                }

                socket.join(room_id);
                socket.currentRoom = room_id;
                console.log(` User joined room: ${room_id}`);

                await Promise.all([
                    game.populate('white_player', 'username discriminator rating avatar'),
                    game.populate('black_player', 'username discriminator rating avatar')
                ]);

                if (socket.userId) {
                    const timerData = abandonmentTimers.get(room_id);
                    if (timerData && timerData.userId.toString() === socket.userId.toString()) {
                        clearTimeout(timerData.timeout);
                        abandonmentTimers.delete(room_id);
                        io.to(room_id).emit('abandonment_canceled');
                        console.log(`Abandonment canceled for room ${room_id} by user ${socket.userId}`);
                    }

                    const whiteId = game.white_player?._id?.toString() || game.white_player?.toString();
                    const blackId = game.black_player?._id?.toString() || game.black_player?.toString();
                    const isPlayer = (whiteId === socket.userId.toString()) || (blackId === socket.userId.toString());

                    if (isPlayer) {
                        if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                            await User.findByIdAndUpdate(socket.userId, { status: 'in_game' });
                            await broadcastStatusToFriends(io, socket.userId, 'in_game');
                        }
                    }
                }

                if (game.status === 'active' && !clockTimers.has(room_id)) {
                    scheduleClockTimeout(io, game);
                }

                const { white_time, black_time } = Game.getLiveClocks(game);

                socket.emit('player_joined', {
                    game_status: game.status,
                    fen: game.fen,
                    white_player: game.white_player,
                    black_player: game.black_player,
                    white_time,
                    black_time,
                    current_turn: game.current_turn,
                    last_move_time: game.last_move_time
                });

                if (game.status === 'active' && game.white_player && game.black_player) {
                    if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                        const joiningUser = await User.findById(socket.userId);
                        if (joiningUser) {
                            broadcastSystemMessage(io, room_id, `${joiningUser.username} joined the game`);
                        }
                    } else {
                        broadcastSystemMessage(io, room_id, `Guest joined the game`);
                    }
                }

                const existingTimer = abandonmentTimers.get(room_id);
                if (existingTimer) {
                    const abandoningUserId = existingTimer.userId.toString();
                    const whiteId = game.white_player?._id?.toString() || game.white_player?.toString();
                    const blackId = game.black_player?._id?.toString() || game.black_player?.toString();

                    let abandoningColor = null;
                    if (whiteId === abandoningUserId) abandoningColor = 'white';
                    if (blackId === abandoningUserId) abandoningColor = 'black';

                    if (abandoningColor) {
                        socket.emit('abandonment_warning', {
                            player_color: abandoningColor,
                            seconds_remaining: 30
                        });
                    }
                }

            } catch (error) {
                console.error('Join error:', error);
            }
        });

        socket.on('spectate_game', async (data = {}) => {
            const { room_id } = data;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game) {
                    socket.emit('error', { message: 'Game not found' });
                    return;
                }

                socket.join(room_id);
                socket.currentRoom = room_id;
                socket.isSpectator = true;

                if (socket.userId && mongoose.Types.ObjectId.isValid(socket.userId)) {
                    await User.findByIdAndUpdate(socket.userId, { status: 'spectating' });
                    await broadcastStatusToFriends(io, socket.userId, 'spectating');
                }

                console.log(`✓ User ${socket.userId} spectating room: ${room_id}`);

                await Promise.all([
                    game.populate('white_player', 'username discriminator rating avatar'),
                    game.populate('black_player', 'username discriminator rating avatar')
                ]);

                const { white_time, black_time } = Game.getLiveClocks(game);

                socket.emit('spectator_joined', {
                    game_status: game.status,
                    fen: game.fen,
                    white_player: game.white_player,
                    black_player: game.black_player,
                    white_time,
                    black_time,
                    current_turn: game.current_turn,
                    last_move_time: game.last_move_time,
                    result: game.result,
                    termination_reason: game.termination_reason
                });

            } catch (error) {
                console.error('Spectate error:', error);
            }
        });

        socket.on('leave_spectate', async (data = {}) => {
            const { room_id } = data;
            try {
                socket.leave(room_id);
                socket.isSpectator = false;
                socket.currentRoom = null;

                if (socket.userId && mongoose.Types.ObjectId.isValid(socket.userId)) {
                    await User.findByIdAndUpdate(socket.userId, { status: 'online' });
                    await broadcastStatusToFriends(io, socket.userId, 'online');
                }

                console.log(`✓ User ${socket.userId} left spectating room: ${room_id}`);
            } catch (error) {
                console.error('Leave spectate error:', error);
            }
        });

        socket.on('make_move', async (data = {}) => {
            const { room_id, move: moveUci } = data;

            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );

                if (!game || game.status !== 'active') {
                    socket.emit('error', { message: 'Game not active' });
                    return;
                }

                const isWhiteTurn = game.current_turn === 'white';
                const currentPlayerId = isWhiteTurn ? game.white_player : game.black_player;

                if (!socket.userId || !currentPlayerId || currentPlayerId.toString() !== socket.userId.toString()) {
                    if (!mongoose.Types.ObjectId.isValid(socket.userId)) {
                        socket.emit('error', { message: 'Guests cannot make moves' });
                        return;
                    }
                    socket.emit('error', { message: 'Not your turn or not your game' });
                    return;
                }

                if (abandonmentTimers.has(room_id)) {
                    const t = abandonmentTimers.get(room_id);
                    if (t.userId.toString() === socket.userId.toString()) {
                        clearTimeout(t.timeout);
                        abandonmentTimers.delete(room_id);
                        io.to(room_id).emit('abandonment_canceled');
                    }
                }

                const now = new Date();
                let timeElapsed = 0;

                if (game.last_move_time) {
                    timeElapsed = (now - new Date(game.last_move_time)) / 1000;
                }

                if (isWhiteTurn) {
                    game.white_time -= timeElapsed;
                } else {
                    game.black_time -= timeElapsed;
                }

                if (game.white_time <= 0 || game.black_time <= 0) {
                    await finalizeGame(io, room_id, {
                        result: isWhiteTurn ? 'black_win' : 'white_win',
                        termination_reason: 'timeout',
                        winner: isWhiteTurn ? game.black_player : game.white_player,
                        extraSet: {
                            white_time: Math.max(0, game.white_time),
                            black_time: Math.max(0, game.black_time)
                        }
                    });
                    return;
                }

                const increment = game.time_control?.increment || 0;
                if (isWhiteTurn) {
                    game.white_time += increment;
                } else {
                    game.black_time += increment;
                }

                const chess = new Chess(game.fen);

                let move;
                try {
                    move = chess.move(moveUci, { sloppy: true });
                } catch (e) { console.log(e); }

                if (!move) {
                    socket.emit('error', { message: 'Illegal move' });
                    return;
                }

                pendingDrawOffers.delete(room_id);

                const nextFen = chess.fen();
                const nextTurn = isWhiteTurn ? 'black' : 'white';
                const moveString = isWhiteTurn
                    ? `${Math.ceil((chess.moveNumber() || 1))}. ${move.san} `
                    : `${move.san} `;
                const updatedPgn = (game.pgn || '') + moveString;

                const moveRecord = {
                    from: move.from,
                    to: move.to,
                    color: nextTurn === 'white' ? 'black' : 'white',
                    piece: move.piece,
                    san: move.san,
                    fen_after: nextFen,
                    timestamp: now
                };

                let completedResult = null;
                let completedReason = null;
                let completedWinner = null;

                const isThreefold = isThreefoldFromHistory(game.moves, nextFen);
                if (chess.isCheckmate()) {
                    completedReason = 'checkmate';
                    completedResult = isWhiteTurn ? 'white_win' : 'black_win';
                    completedWinner = currentPlayerId;
                } else if (chess.isDraw() || isThreefold) {
                    completedResult = 'draw';
                    if (chess.isStalemate()) completedReason = 'stalemate';
                    else if (chess.isInsufficientMaterial()) completedReason = 'insufficient_material';
                    else if (isThreefold) completedReason = 'threefold_repetition';
                    else completedReason = 'fifty_move_rule';
                }

                let newRatings = null;
                let finalStatus = 'active';

                if (completedResult) {
                    const finalized = await finalizeGame(io, room_id, {
                        result: completedResult,
                        termination_reason: completedReason,
                        winner: completedWinner,
                        extraFilter: {
                            current_turn: game.current_turn,
                            fen: game.fen
                        },
                        extraSet: {
                            fen: nextFen,
                            current_turn: nextTurn,
                            last_move_time: now,
                            pgn: updatedPgn,
                            white_time: game.white_time,
                            black_time: game.black_time
                        },
                        movePush: moveRecord,
                        emitGameOver: false
                    });
                    if (!finalized) {
                        socket.emit('error', { message: 'Game already ended' });
                        return;
                    }
                    newRatings = finalized.newRatings;
                    finalStatus = 'completed';
                } else {
                    const updated = await Game.findOneAndUpdate(
                        { room_id, status: 'active', current_turn: game.current_turn, fen: game.fen },
                        {
                            $set: {
                                fen: nextFen,
                                current_turn: nextTurn,
                                last_move_time: now,
                                pgn: updatedPgn,
                                white_time: game.white_time,
                                black_time: game.black_time
                            },
                            $push: { moves: moveRecord }
                        },
                        { new: true }
                    );
                    if (!updated) {
                        socket.emit('error', { message: 'Move already processed or game ended' });
                        return;
                    }
                    scheduleClockTimeout(io, updated);
                }

                io.to(room_id).emit('move_made', {
                    move: move.from + move.to + (move.promotion || ''),
                    san: move.san,
                    fen: nextFen,
                    white_time: game.white_time,
                    black_time: game.black_time,
                    current_turn: nextTurn,
                    game_status: finalStatus,
                    result: completedResult,
                    termination_reason: completedReason,
                    game_over: finalStatus === 'completed',
                    new_ratings: newRatings
                });

            } catch (error) {
                console.error('Make move error:', error);
                socket.emit('error', { message: 'Failed to process move' });
            }
        });

        socket.on('resign', async (data = {}) => {
            const { room_id } = data;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game || game.status !== 'active') return;

                const whitePlayerId = game.white_player?._id || game.white_player;
                const blackPlayerId = game.black_player?._id || game.black_player;

                const isWhiteResigning = whitePlayerId && whitePlayerId.toString() === socket.userId?.toString();
                const isBlackResigning = blackPlayerId && blackPlayerId.toString() === socket.userId?.toString();

                if (!isWhiteResigning && !isBlackResigning) {
                    return;
                }

                let resigningUsername = 'Player';
                if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                    const resigningUser = await User.findById(socket.userId);
                    if (resigningUser) resigningUsername = resigningUser.username;
                }

                await finalizeGame(io, room_id, {
                    result: isWhiteResigning ? 'black_win' : 'white_win',
                    termination_reason: 'resignation',
                    winner: isWhiteResigning ? blackPlayerId : whitePlayerId,
                    systemMessage: `${resigningUsername} resigned`
                });
            } catch (error) {
                console.error('Resign error:', error);
            }
        });

        socket.on('offer_draw', async (data = {}) => {
            const { room_id } = data;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game || game.status !== 'active' || !isGamePlayer(game, socket.userId)) {
                    return;
                }

                pendingDrawOffers.set(room_id, socket.userId.toString());

                let senderName = 'Player';
                if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                    const sender = await User.findById(socket.userId);
                    if (sender) senderName = sender.username;
                }
                broadcastSystemMessage(io, room_id, `${senderName} offered a draw`);
                socket.to(room_id).emit('draw_offered', { sender_id: socket.userId });
            } catch (error) {
                console.error('Offer draw error:', error);
            }
        });

        socket.on('accept_draw', async (data = {}) => {
            const { room_id } = data;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game || game.status !== 'active' || !isGamePlayer(game, socket.userId)) {
                    return;
                }

                const offerer = pendingDrawOffers.get(room_id);
                if (!offerer || offerer === socket.userId.toString()) {
                    return;
                }

                await finalizeGame(io, room_id, {
                    result: 'draw',
                    termination_reason: 'agreement',
                    systemMessage: 'Draw accepted by agreement'
                });
            } catch (error) {
                console.error('Accept draw error:', error);
            }
        });

        socket.on('claim_timeout', async (data = {}) => {
            const { room_id } = data;
            if (!room_id || !socket.userId) return;
            try {
                const game = await Game.findOne({ room_id }).select('white_player black_player status');
                if (!game || game.status !== 'active' || !isGamePlayer(game, socket.userId)) {
                    return;
                }
                await checkAndFinalizeTimeout(io, room_id);
            } catch (error) {
                console.error('Claim timeout error:', error);
            }
        });

        socket.on('active_inactivity_start', async (data = {}) => {
            const { room_id } = data;
            if (!room_id || socket.isSpectator) return;
            const game = await Game.findOne({ room_id }).select('white_player black_player status current_turn');
            if (!game || game.status !== 'active' || !isGamePlayer(game, socket.userId)) return;
            socket.to(room_id).emit('opponent_inactivity_warning', { player_color: game.current_turn });
        });

        socket.on('active_inactivity_end', async (data = {}) => {
            const { room_id } = data;
            if (!room_id || socket.isSpectator) return;
            const game = await Game.findOne({ room_id }).select('white_player black_player status');
            if (!game || game.status !== 'active' || !isGamePlayer(game, socket.userId)) return;
            socket.to(room_id).emit('opponent_inactivity_canceled');
        });

        socket.on('send_chat_message', async (data) => {
            const { room_id, message } = data || {};
            if (typeof message !== 'string') return;
            const cleanMessage = message.trim().slice(0, 200);
            if (!cleanMessage) return;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game) return;

                const whitePlayerId = game.white_player?._id || game.white_player;
                const blackPlayerId = game.black_player?._id || game.black_player;

                const isWhite = whitePlayerId && whitePlayerId.toString() === socket.userId?.toString();
                const isBlack = blackPlayerId && blackPlayerId.toString() === socket.userId?.toString();

                if (!isWhite && !isBlack) {
                    console.log('User is not a player in this game, cannot send chat messages');
                    return;
                }

                let senderName = 'Guest';
                if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                    const sender = await User.findById(socket.userId);
                    if (sender) senderName = sender.username;
                }

                io.to(room_id).emit('chat_message', {
                    senderId: socket.userId.toString(),
                    senderName: senderName,
                    text: cleanMessage,
                    timestamp: new Date().toISOString(),
                    type: 'player'
                });
            } catch (error) {
                console.error('Send chat message error:', error);
            }
        });

        socket.on('client_game_abandoned', async (data = {}) => {
            const { room_id } = data;
            try {
                const game = await Game.findOne(
                    { room_id },
                    { 'moves.from': 0, 'moves.to': 0, 'moves.color': 0, 'moves.piece': 0, 'moves.san': 0, 'moves.timestamp': 0 }
                );
                if (!game || game.status !== 'active') return;

                const whitePlayerId = game.white_player?._id || game.white_player;
                const blackPlayerId = game.black_player?._id || game.black_player;

                const isWhite = whitePlayerId && whitePlayerId.toString() === socket.userId?.toString();
                const isBlack = blackPlayerId && blackPlayerId.toString() === socket.userId?.toString();

                if (!isWhite && !isBlack) return;

                let abandonMsg = null;
                if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                    const abandoningUser = await User.findById(socket.userId);
                    if (abandoningUser) {
                        abandonMsg = `${abandoningUser.username} abandoned the game`;
                    }
                }

                await finalizeGame(io, room_id, {
                    result: isWhite ? 'black_win' : 'white_win',
                    termination_reason: 'abandoned',
                    winner: isWhite ? blackPlayerId : whitePlayerId,
                    systemMessage: abandonMsg
                });

                console.log(`Game ${room_id} actively abandoned by user ${socket.userId} (inactivity)`);

            } catch (err) {
                console.error('Client game abandoned error:', err);
            }
        });

        socket.on('join_tournament_room', (data) => {
            const { tournament_id } = data;
            if (tournament_id) {
                socket.join(`tournament_${tournament_id}`);
                console.log(`✓ User ${socket.userId} joined tournament room: ${tournament_id}`);
            }
        });

        socket.on('leave_tournament_room', (data) => {
            const { tournament_id } = data;
            if (tournament_id) {
                socket.leave(`tournament_${tournament_id}`);
                console.log(`✓ User ${socket.userId} left tournament room: ${tournament_id}`);
            }
        });

        socket.on('disconnect', async () => {
            if (socket.userId) {
                const userId = socket.userId.toString();
                const remainingUserSockets = typeof io.in === 'function' && typeof io.in(`user_${userId}`)?.fetchSockets === 'function'
                    ? await io.in(`user_${userId}`).fetchSockets()
                    : [];
                const hasOtherConnection = remainingUserSockets.some((s) => s.id !== socket.id);

                if (!hasOtherConnection) {
                    if (matchmakingQueue.has(userId)) {
                        matchmakingQueue.delete(userId);
                        console.log(`✓ User ${userId} removed from matchmaking queue (disconnected)`);
                    }

                    if (mongoose.Types.ObjectId.isValid(socket.userId)) {
                        await User.findByIdAndUpdate(socket.userId, { status: 'offline', last_seen: new Date() });
                        await broadcastStatusToFriends(io, socket.userId, 'offline');
                    }
                }

                if (socket.currentRoom && !socket.isSpectator) {
                    try {
                        const remainingRoomSockets = typeof io.in === 'function' && typeof io.in(socket.currentRoom)?.fetchSockets === 'function'
                            ? await io.in(socket.currentRoom).fetchSockets()
                            : [];
                        const stillInRoom = remainingRoomSockets.some(
                            (s) => s.id !== socket.id && s.userId?.toString() === userId && !s.isSpectator
                        );
                        if (stillInRoom) return;

                        const game = await Game.findOne({ room_id: socket.currentRoom });

                        if (game && game.status === 'active') {
                            const whitePlayerId = game.white_player?._id || game.white_player;
                            const blackPlayerId = game.black_player?._id || game.black_player;

                            const isWhite = whitePlayerId && whitePlayerId.toString() === socket.userId.toString();
                            const isBlack = blackPlayerId && blackPlayerId.toString() === socket.userId.toString();

                            if (isWhite || isBlack) {
                                const roomId = socket.currentRoom;
                                const uid = socket.userId;

                                if (abandonmentTimers.has(roomId)) {
                                    clearTimeout(abandonmentTimers.get(roomId).timeout);
                                }

                                console.log(`Starting abandonment timer for room ${roomId}, user ${uid}`);
                                const timeout = setTimeout(async () => {
                                    try {
                                        await finalizeGame(io, roomId, {
                                            result: isWhite ? 'black_win' : 'white_win',
                                            termination_reason: 'abandoned',
                                            winner: isWhite ? blackPlayerId : whitePlayerId
                                        });
                                        console.log(`Game ${roomId} abandoned by ${uid}`);
                                    } catch (err) {
                                        console.error('Abandonment timeout error:', err);
                                    }
                                }, 30000);
                                timeout.unref?.();

                                abandonmentTimers.set(roomId, { timeout, userId: uid });

                                io.to(roomId).emit('abandonment_warning', {
                                    player_color: isWhite ? 'white' : 'black',
                                    seconds_remaining: 30
                                });
                            }
                        }
                    } catch (error) {
                        console.error('Disconnect error:', error);
                    }
                }
            }
        });
    });
}

registerGameSocket.scheduleClockTimeout = scheduleClockTimeout;
registerGameSocket.updateRatings = updateRatings;

module.exports = registerGameSocket;

