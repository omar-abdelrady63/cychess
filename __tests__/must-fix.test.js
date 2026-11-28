const http = require('http');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { io: ioClient } = require('../../client/node_modules/socket.io-client');

const authMiddleware = require('../middleware/auth');
const { getJwtSecret } = authMiddleware;
const authRoutes = require('../routes/auth');
const gameRoutes = require('../routes/game');
const notificationsRoutes = require('../routes/notifications');
const botsRoutes = require('../routes/bots');
const friendsRoutes = require('../routes/friends');
const usersRoutes = require('../routes/users');
const tournamentRoutes = require('../routes/tournament');
const registerGameSocket = require('../sockets/gameSocket');
const { pairPlayersForRound, isRoundComplete } = require('../utils/tournamentPairing');
const stockfishPool = require('../utils/stockfishPool');

const User = require('../models/User');
const Game = require('../models/Game');
const Notification = require('../models/Notification');
const PlayerBot = require('../models/PlayerBot');
const FriendRequest = require('../models/FriendRequest');
const Tournament = require('../models/Tournament');
const TournamentParticipant = require('../models/TournamentParticipant');
const TournamentMatch = require('../models/TournamentMatch');

const TEST_SECRET = 'test-secret-key-must-fix';

function makeToken(userId) {
    return jwt.sign({ userId: userId.toString() }, TEST_SECRET, { expiresIn: '1h' });
}

function buildApp() {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/game', gameRoutes);
    app.use('/api/notifications', notificationsRoutes);
    app.use('/api/bots', botsRoutes);
    app.use('/api/friends', friendsRoutes);
    app.use('/api/users', usersRoutes);
    app.use('/api/tournament', tournamentRoutes);
    return app;
}

describe('CyChess Must-Fix Server Verification', () => {
    const origSecretKey = process.env.SECRET_KEY;
    const origJwtSecret = process.env.JWT_SECRET;

    beforeEach(() => {
        process.env.SECRET_KEY = TEST_SECRET;
        delete process.env.JWT_SECRET;
        gameRoutes.resetAnalysisLimiters();
        authRoutes.resetAuthLimiters();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        process.env.SECRET_KEY = origSecretKey;
        process.env.JWT_SECRET = origJwtSecret;
    });

    afterAll(() => {
        stockfishPool.shutdownPool();
    });

    test('getJwtSecret throws when unset and accepts SECRET_KEY or JWT_SECRET', () => {
        delete process.env.SECRET_KEY;
        delete process.env.JWT_SECRET;
        expect(() => getJwtSecret()).toThrow(/SECRET_KEY/);

        process.env.JWT_SECRET = 'alt-secret';
        expect(getJwtSecret()).toBe('alt-secret');

        process.env.SECRET_KEY = TEST_SECRET;
        expect(getJwtSecret()).toBe(TEST_SECRET);
    });

    test('PUT /api/auth/update-profile enforces validation and redacts secrets', async () => {
        const userId = new mongoose.Types.ObjectId();
        const mockUser = {
            _id: userId,
            username: 'alice',
            discriminator: '1234',
            full_name: 'Alice',
            email: 'alice@example.com',
            avatar: 'https://example.com/a.png',
            rating: 1200,
            is_verified: true,
            is_online: true,
            created_at: new Date(),
            password_hash: '$2a$10$secret',
            verification_code: '999999',
            save: jest.fn().mockResolvedValue(true)
        };

        jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
        jest.spyOn(User, 'generateDiscriminator').mockResolvedValue('4321');

        const app = buildApp();
        const token = makeToken(userId);

        const badRes = await request(app)
            .put('/api/auth/update-profile')
            .set('Authorization', `Bearer ${token}`)
            .send({ username: 'ab' });
        expect(badRes.status).toBe(400);

        const okRes = await request(app)
            .put('/api/auth/update-profile')
            .set('Authorization', `Bearer ${token}`)
            .send({ username: 'alice_new' });
        expect(okRes.status).toBe(200);
        expect(okRes.body.user.username).toBe('alice_new');
        expect(okRes.body.user.password_hash).toBeUndefined();
        expect(okRes.body.user.verification_code).toBeUndefined();
    });

    test('POST /api/game/join handles ObjectId self-rejoin and rejects completed games', async () => {
        const userId = new mongoose.Types.ObjectId();
        const otherId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, username: 'alice' });

        const waitingOwnGame = {
            room_id: 'room-1',
            status: 'waiting',
            white_player: new mongoose.Types.ObjectId(userId.toString()),
            black_player: null
        };
        const completedAiGame = {
            room_id: 'room-ai',
            status: 'completed',
            white_player: otherId,
            black_player: null
        };

        jest.spyOn(Game, 'findOne')
            .mockResolvedValueOnce(waitingOwnGame)
            .mockResolvedValueOnce(completedAiGame);

        const app = buildApp();
        const token = makeToken(userId);

        const rejoinRes = await request(app)
            .post('/api/game/join')
            .set('Authorization', `Bearer ${token}`)
            .send({ room_id: 'room-1' });
        expect(rejoinRes.status).toBe(200);
        expect(rejoinRes.body.message).toBe('Rejoined game');
        expect(rejoinRes.body.your_color).toBe('white');

        const completedRes = await request(app)
            .post('/api/game/join')
            .set('Authorization', `Bearer ${token}`)
            .send({ room_id: 'room-ai' });
        expect(completedRes.status).toBe(400);
    });

    test('Bots routes require auth and enforce ownership on retrain and delete', async () => {
        const ownerId = new mongoose.Types.ObjectId();
        const attackerId = new mongoose.Types.ObjectId();
        const botId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockImplementation((id) =>
            Promise.resolve({ _id: new mongoose.Types.ObjectId(id.toString()), username: 'u' })
        );

        const app = buildApp();

        expect((await request(app).post('/api/bots/train').send({ lichess_username: 'hikaru' })).status).toBe(401);
        expect((await request(app).post(`/api/bots/${botId}/retrain`)).status).toBe(401);
        expect((await request(app).delete(`/api/bots/${botId}`)).status).toBe(401);

        const ownedBot = {
            _id: botId,
            creator: ownerId,
            status: 'ready',
            sources: { lichess_username: 'hikaru' },
            ai_artifact_id: 'art-1',
            save: jest.fn().mockResolvedValue(true)
        };
        const legacyBotNoCreator = {
            _id: botId,
            creator: null,
            status: 'ready',
            sources: { lichess_username: 'hikaru' },
            ai_artifact_id: 'art-2'
        };

        jest.spyOn(PlayerBot, 'findById')
            .mockResolvedValueOnce(ownedBot)
            .mockResolvedValueOnce(legacyBotNoCreator)
            .mockResolvedValueOnce(ownedBot);

        const attackerToken = makeToken(attackerId);
        expect((await request(app).post(`/api/bots/${botId}/retrain`).set('Authorization', `Bearer ${attackerToken}`)).status).toBe(403);
        expect((await request(app).delete(`/api/bots/${botId}`).set('Authorization', `Bearer ${attackerToken}`)).status).toBe(403);

        // Owner retrain when AI service is offline must NOT overwrite 'ready' -> 'failed'
        const origFetch = global.fetch;
        global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
        try {
            const ownerToken = makeToken(ownerId);
            const res = await request(app)
                .post(`/api/bots/${botId}/retrain`)
                .set('Authorization', `Bearer ${ownerToken}`);
            expect(res.status).toBe(503);
            expect(ownedBot.status).toBe('ready');
            expect(ownedBot.save).not.toHaveBeenCalled();
        } finally {
            global.fetch = origFetch;
        }
    });

    test('Swiss pairing floats odd score groups in Round 2 and isRoundComplete handles 0 matches', async () => {
        const tId = new mongoose.Types.ObjectId();
        const participants = [
            { _id: new mongoose.Types.ObjectId(), user_id: { _id: new mongoose.Types.ObjectId() }, total_points: 1, wins: 1 },
            { _id: new mongoose.Types.ObjectId(), user_id: { _id: new mongoose.Types.ObjectId() }, total_points: 0.5, wins: 0 },
            { _id: new mongoose.Types.ObjectId(), user_id: { _id: new mongoose.Types.ObjectId() }, total_points: 0.5, wins: 0 },
            { _id: new mongoose.Types.ObjectId(), user_id: { _id: new mongoose.Types.ObjectId() }, total_points: 0, wins: 0 }
        ];

        jest.spyOn(Tournament, 'findById').mockResolvedValue({ _id: tId, time_control: { initial: 300, increment: 0 } });
        jest.spyOn(TournamentParticipant, 'find').mockReturnValue({
            populate: () => ({ sort: () => Promise.resolve(participants) })
        });
        jest.spyOn(TournamentMatch, 'find').mockReturnValueOnce({
            select: () => Promise.resolve([
                { white_participant: participants[0]._id, black_participant: participants[3]._id },
                { white_participant: participants[1]._id, black_participant: participants[2]._id }
            ])
        });
        jest.spyOn(Game.prototype, 'save').mockResolvedValue(true);
        jest.spyOn(TournamentMatch.prototype, 'save').mockResolvedValue(true);
        jest.spyOn(TournamentMatch.prototype, 'populate').mockResolvedValue(true);

        const created = await pairPlayersForRound(tId, 2);
        expect(created).toHaveLength(2);

        jest.spyOn(TournamentMatch, 'find').mockResolvedValueOnce([]);
        expect(await isRoundComplete(tId, 2)).toBe(false);
    });

    test('Socket.IO rejects spoofed userId, enforces offer->accept draw, and finalizes atomically', async () => {
        const whiteId = new mongoose.Types.ObjectId();
        const blackId = new mongoose.Types.ObjectId();
        const server = http.createServer();
        const io = new Server(server);

        let finalizedOnce = false;
        jest.spyOn(User, 'findById').mockImplementation((id) => {
            const doc = {
                _id: new mongoose.Types.ObjectId(id.toString()),
                username: 'player',
                rating: 1200,
                getFriends: jest.fn().mockResolvedValue([])
            };
            return {
                select: () => Promise.resolve(doc),
                then: (resolve) => resolve(doc)
            };
        });
        jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
        jest.spyOn(FriendRequest, 'find').mockReturnValue({
            select: () => ({ lean: () => Promise.resolve([]) })
        });
        jest.spyOn(Game, 'findOne').mockImplementation(({ room_id }) => {
            if (!room_id) return Promise.resolve(null);
            const doc = {
                _id: new mongoose.Types.ObjectId(),
                room_id,
                status: finalizedOnce ? 'completed' : 'active',
                white_player: whiteId,
                black_player: blackId,
                populate: jest.fn().mockResolvedValue(true)
            };
            return Promise.resolve(doc);
        });

        const findOneAndUpdateSpy = jest.spyOn(Game, 'findOneAndUpdate').mockImplementation(() => {
            if (finalizedOnce) return Promise.resolve(null);
            finalizedOnce = true;
            return Promise.resolve({
                _id: new mongoose.Types.ObjectId(),
                room_id: 'room-sock',
                status: 'completed',
                result: 'draw',
                termination_reason: 'agreement',
                white_player: whiteId,
                black_player: blackId
            });
        });
        jest.spyOn(TournamentMatch, 'findOneAndUpdate').mockReturnValue({
            populate: () => Promise.resolve(null)
        });

        registerGameSocket(io);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const port = server.address().port;
        const url = `http://127.0.0.1:${port}`;

        try {
            // Spoofed connection without token/guestId must fail handshake
            await expect(new Promise((resolve, reject) => {
                const badSock = ioClient(url, { auth: { userId: whiteId.toString() }, reconnection: false });
                badSock.on('connect', () => { badSock.close(); resolve('connected'); });
                badSock.on('connect_error', (err) => { badSock.close(); reject(err); });
            })).rejects.toThrow();

            const whiteSock = ioClient(url, { auth: { token: makeToken(whiteId) }, reconnection: false });
            const blackSock = ioClient(url, { auth: { token: makeToken(blackId) }, reconnection: false });
            await Promise.all([
                new Promise((r) => whiteSock.on('connect', r)),
                new Promise((r) => blackSock.on('connect', r))
            ]);

            whiteSock.emit('join_game', { room_id: 'room-sock' });
            blackSock.emit('join_game', { room_id: 'room-sock' });
            await new Promise((r) => setTimeout(r, 80));

            // Unilateral accept_draw without prior offer must be ignored
            whiteSock.emit('accept_draw', { room_id: 'room-sock' });
            await new Promise((r) => setTimeout(r, 60));
            expect(findOneAndUpdateSpy).not.toHaveBeenCalled();

            // White offers draw, White tries to self-accept (ignored), then Black accepts + concurrent resign
            const gameOverPromise = new Promise((r) => blackSock.once('game_over', r));
            whiteSock.emit('offer_draw', { room_id: 'room-sock' });
            await new Promise((r) => setTimeout(r, 40));
            whiteSock.emit('accept_draw', { room_id: 'room-sock' });
            await new Promise((r) => setTimeout(r, 40));
            expect(findOneAndUpdateSpy).not.toHaveBeenCalled();

            blackSock.emit('accept_draw', { room_id: 'room-sock' });
            whiteSock.emit('resign', { room_id: 'room-sock' });
            const overPayload = await gameOverPromise;
            expect(overPayload.result).toBe('draw');
            expect(findOneAndUpdateSpy).toHaveBeenCalled();

            whiteSock.close();
            blackSock.close();
        } finally {
            await new Promise((resolve) => io.close(resolve));
            server.close();
        }
    });

    test('GET /api/bots/:botId marks training bot failed when AI job returns 404, and GET /api/game/:roomId returns consistent shape', async () => {
        const userId = new mongoose.Types.ObjectId();
        const botId = new mongoose.Types.ObjectId();
        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, username: 'alice' });

        const trainingBot = {
            _id: botId,
            creator: userId,
            is_public: true,
            status: 'training',
            ai_artifact_id: 'missing-art',
            progress: { stage: 'training', percent: 50, message: 'Working' },
            save: jest.fn().mockResolvedValue(true)
        };
        jest.spyOn(PlayerBot, 'findById').mockResolvedValue(trainingBot);

        const gameDoc = {
            _id: new mongoose.Types.ObjectId(),
            room_id: 'room-shared',
            white_player: { _id: userId, username: 'alice' },
            black_player: null,
            fen: 'start',
            pgn: '',
            status: 'waiting',
            white_time: 600,
            black_time: 600,
            time_control: { initial: 600, increment: 0 },
            current_turn: 'white',
            last_move_time: null,
            result: null,
            termination_reason: null
        };
        const chain = {
            populate: jest.fn().mockImplementation(() => chain),
            then: (resolve) => resolve(gameDoc)
        };
        jest.spyOn(Game, 'findOne').mockReturnValue(chain);

        const app = buildApp();
        const token = makeToken(userId);
        const origFetch = global.fetch;
        global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404 });

        try {
            const botRes = await request(app)
                .get(`/api/bots/${botId}`)
                .set('Authorization', `Bearer ${token}`);
            expect(botRes.status).toBe(200);
            expect(botRes.body.bot.status).toBe('failed');
            expect(trainingBot.save).toHaveBeenCalled();

            const gameRes = await request(app)
                .get('/api/game/room-shared')
                .set('Authorization', `Bearer ${token}`);
            expect(gameRes.status).toBe(200);
            expect(gameRes.body.is_player).toBe(true);
            expect(gameRes.body.user_side).toBe('white');
            expect(gameRes.body.game.room_id).toBe('room-shared');
        } finally {
            global.fetch = origFetch;
        }
    });

    test('friends search escapes regex and batches FriendRequest lookup, bots move uses AbortSignal, and OTP is 6 digits', async () => {
        const viewerId = new mongoose.Types.ObjectId();
        const u1 = new mongoose.Types.ObjectId();
        const u2 = new mongoose.Types.ObjectId();
        const u3 = new mongoose.Types.ObjectId();
        const u4 = new mongoose.Types.ObjectId();
        const botId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockResolvedValue({ _id: viewerId, username: 'viewer' });
        const matchedUsers = [
            { _id: u1, username: 'al[ice1', discriminator: '000001', full_name: 'al[ice1#000001', is_online: true, status: 'online', rating: 1200 },
            { _id: u2, username: 'al[ice2', discriminator: '000002', full_name: 'al[ice2#000002', is_online: false, status: 'offline', rating: 1300 },
            { _id: u3, username: 'al[ice3', discriminator: '000003', full_name: 'al[ice3#000003', is_online: true, status: 'online', rating: 1400 },
            { _id: u4, username: 'al[ice4', discriminator: '000004', full_name: 'al[ice4#000004', is_online: false, status: 'offline', rating: 1500 }
        ];
        jest.spyOn(User, 'find').mockReturnValue({
            limit: () => ({ select: () => Promise.resolve(matchedUsers) })
        });
        const frFindOneSpy = jest.spyOn(FriendRequest, 'findOne');
        const frFindSpy = jest.spyOn(FriendRequest, 'find').mockResolvedValue([
            { sender: viewerId, receiver: u1, status: 'accepted' },
            { sender: viewerId, receiver: u2, status: 'pending' },
            { sender: u3, receiver: viewerId, status: 'pending' }
        ]);
        jest.spyOn(PlayerBot, 'findById').mockResolvedValue({
            _id: botId,
            is_public: true,
            status: 'ready',
            ai_artifact_id: 'bot-art-1'
        });
        jest.spyOn(PlayerBot, 'updateOne').mockReturnValue({ catch: () => {} });

        const app = buildApp();
        const token = makeToken(viewerId);
        const origFetch = global.fetch;
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ best_move: 'e2e4', san: 'e4' })
        });

        try {
            const searchRes = await request(app)
                .get('/api/friends/search')
                .query({ q: 'al[ice' })
                .set('Authorization', `Bearer ${token}`);
            expect(searchRes.status).toBe(200);
            expect(frFindSpy).toHaveBeenCalledTimes(1);
            expect(frFindOneSpy).not.toHaveBeenCalled();
            expect(searchRes.body.users.map(u => u.friend_status)).toEqual(['friends', 'sent', 'received', 'none']);

            const moveRes = await request(app)
                .post(`/api/bots/${botId}/move`)
                .send({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' });
            expect(moveRes.status).toBe(200);
            expect(global.fetch).toHaveBeenCalledTimes(1);
            expect(global.fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);

            const code = new User({
                username: 'otpuser',
                discriminator: 'Ab12Cd',
                email: 'otp@example.com',
                password_hash: 'x'
            }).generateVerificationCode();
            expect(code).toMatch(/^\d{6}$/);
        } finally {
            global.fetch = origFetch;
        }
    });

    test('GET /api/game/:gameId/pgn reconstructs PGN from moves on completed games and blocks non-players on active games', async () => {
        const viewerId = new mongoose.Types.ObjectId();
        const p1 = new mongoose.Types.ObjectId();
        const p2 = new mongoose.Types.ObjectId();
        const completedId = new mongoose.Types.ObjectId();
        const activeId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockResolvedValue({ _id: viewerId, username: 'viewer' });
        jest.spyOn(Game, 'findById')
            .mockResolvedValueOnce({
                _id: completedId,
                status: 'completed',
                white_player: p1,
                black_player: p2,
                pgn: '',
                moves: [{ san: 'e4' }, { san: 'e5' }, { san: 'Nf3' }]
            })
            .mockResolvedValueOnce({
                _id: activeId,
                status: 'active',
                white_player: p1,
                black_player: p2,
                pgn: '1. e4 ',
                moves: [{ san: 'e4' }]
            });

        const app = buildApp();
        const token = makeToken(viewerId);

        const completedRes = await request(app)
            .get(`/api/game/${completedId}/pgn`)
            .set('Authorization', `Bearer ${token}`);
        expect(completedRes.status).toBe(200);
        expect(completedRes.body.pgn).toBe('1. e4 e5 2. Nf3');

        const activeRes = await request(app)
            .get(`/api/game/${activeId}/pgn`)
            .set('Authorization', `Bearer ${token}`);
        expect(activeRes.status).toBe(403);
    });

    test('POST /api/game/analyze-stream and /analyze-fen evaluate games with native Stockfish 19 pool', async () => {
        if (!stockfishPool.isAvailable()) {
            return;
        }
        const app = buildApp();
        const t0 = Date.now();

        const streamRes = await request(app)
            .post('/api/game/analyze-stream')
            .send({ pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#', depth: 10 });

        expect(streamRes.status).toBe(200);
        const lines = streamRes.text
            .trim()
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l));

        expect(lines).toHaveLength(7);
        expect(lines.map((l) => l.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(lines[6].evalAfter.isMate).toBe(true);
        expect(lines[6].evalAfter.score).toBe(-10000);
        expect(Date.now() - t0).toBeLessThan(10000);

        const fenRes = await request(app)
            .post('/api/game/analyze-fen')
            .send({ fen: 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4', depth: 10 });

        expect(fenRes.status).toBe(200);
        expect(fenRes.body.success).toBe(true);
        expect(fenRes.body.isMate).toBe(true);
        expect(fenRes.body.score).toBe(-10000);
    });

    test('POST /api/game/join returns 409 on seat race and /notifications/:id/accept-game fills white when host plays Black', async () => {
        const hostId = new mongoose.Types.ObjectId();
        const joinerId = new mongoose.Types.ObjectId();
        const notifId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockResolvedValue({ _id: joinerId, username: 'bob' });

        jest.spyOn(Game, 'findOne')
            .mockResolvedValueOnce({
                room_id: 'race-room',
                status: 'waiting',
                white_player: hostId,
                black_player: null
            })
            .mockResolvedValueOnce({
                room_id: 'black-host-room',
                status: 'waiting',
                white_player: null,
                black_player: hostId
            });

        const activatedDoc = {
            room_id: 'black-host-room',
            status: 'active',
            white_player: joinerId,
            black_player: hostId,
            white_time: 600,
            black_time: 600,
            fen: 'start',
            populate: jest.fn().mockResolvedValue(true)
        };
        const findOneAndUpdateSpy = jest.spyOn(Game, 'findOneAndUpdate')
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(activatedDoc);

        jest.spyOn(Notification, 'findById').mockResolvedValue({
            _id: notifId,
            user: joinerId,
            type: 'game_invite',
            data: { room_id: 'black-host-room' },
            is_read: false,
            save: jest.fn().mockResolvedValue(true)
        });

        const app = buildApp();
        const emitSpy = jest.fn();
        app.set('io', { to: jest.fn().mockReturnValue({ emit: emitSpy }) });
        const token = makeToken(joinerId);

        const raceRes = await request(app)
            .post('/api/game/join')
            .set('Authorization', `Bearer ${token}`)
            .send({ room_id: 'race-room' });
        expect(raceRes.status).toBe(409);

        const acceptRes = await request(app)
            .post(`/api/notifications/${notifId}/accept-game`)
            .set('Authorization', `Bearer ${token}`);
        expect(acceptRes.status).toBe(200);
        expect(acceptRes.body.your_color).toBe('white');
        expect(findOneAndUpdateSpy).toHaveBeenLastCalledWith(
            { room_id: 'black-host-room', status: 'waiting', white_player: null },
            expect.objectContaining({
                $set: expect.objectContaining({ white_player: joinerId, status: 'active' })
            }),
            { new: true }
        );
        expect(emitSpy).toHaveBeenCalledWith('game_start', expect.objectContaining({ fen: 'start' }));
    });

    test('POST /api/game/analyze-fen enforces rate limit and stockfishPool rejects newline FEN injection', async () => {
        await expect(
            stockfishPool.evaluateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1\nquit')
        ).rejects.toThrow(/Invalid FEN/);

        jest.spyOn(stockfishPool, 'isAvailable').mockReturnValue(true);
        jest.spyOn(stockfishPool, 'evaluateFen').mockResolvedValue({
            score: 20,
            bestMove: 'e2e4',
            isMate: false,
            mateIn: 0
        });

        const app = buildApp();
        const validFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        for (let i = 0; i < 30; i++) {
            const r = await request(app).post('/api/game/analyze-fen').send({ fen: validFen });
            expect(r.status).toBe(200);
        }
        const throttled = await request(app).post('/api/game/analyze-fen').send({ fen: validFen });
        expect(throttled.status).toBe(429);
    });

    test('Socket.IO make_move rejects atomic race conflict and claim_timeout verifies server clock', async () => {
        const whiteId = new mongoose.Types.ObjectId();
        const blackId = new mongoose.Types.ObjectId();
        const server = http.createServer();
        const io = new Server(server);

        jest.spyOn(User, 'findById').mockImplementation((id) => {
            const doc = {
                _id: new mongoose.Types.ObjectId(id.toString()),
                username: 'player',
                rating: 1200,
                getFriends: jest.fn().mockResolvedValue([])
            };
            return {
                select: () => Promise.resolve(doc),
                then: (resolve) => resolve(doc)
            };
        });
        jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
        jest.spyOn(FriendRequest, 'find').mockReturnValue({
            select: () => ({ lean: () => Promise.resolve([]) })
        });
        jest.spyOn(Game, 'findById').mockResolvedValue(null);
        jest.spyOn(TournamentMatch, 'findOneAndUpdate').mockReturnValue({
            populate: () => Promise.resolve(null)
        });

        const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        const activeFresh = {
            _id: new mongoose.Types.ObjectId(),
            room_id: 'room-race-clock',
            status: 'active',
            white_player: whiteId,
            black_player: blackId,
            current_turn: 'white',
            fen: startFen,
            pgn: '',
            moves: [],
            time_control: { initial: 600, increment: 0 },
            white_time: 600,
            black_time: 600,
            last_move_time: new Date(),
            populate: jest.fn().mockResolvedValue(true)
        };
        const activeExpired = {
            ...activeFresh,
            white_time: 1,
            last_move_time: new Date(Date.now() - 5000)
        };

        const findOneSpy = jest.spyOn(Game, 'findOne')
            // activateSocketSession activeGame check
            .mockResolvedValueOnce(null)
            // join_game
            .mockResolvedValueOnce(activeFresh)
            // make_move
            .mockResolvedValueOnce(activeFresh)
            // claim_timeout #1 (unexpired): auth select + checkAndFinalizeTimeout
            .mockImplementationOnce(() => ({ select: () => Promise.resolve(activeFresh) }))
            .mockResolvedValueOnce(activeFresh)
            // claim_timeout #2 (expired): auth select + checkAndFinalizeTimeout
            .mockImplementationOnce(() => ({ select: () => Promise.resolve(activeExpired) }))
            .mockResolvedValueOnce(activeExpired)
            // disconnect / fallback
            .mockResolvedValue(null);

        const findOneAndUpdateSpy = jest.spyOn(Game, 'findOneAndUpdate')
            .mockResolvedValueOnce(null) // make_move conflict
            .mockResolvedValueOnce({
                ...activeExpired,
                status: 'completed',
                result: 'black_win',
                termination_reason: 'timeout',
                winner: blackId,
                white_time: 0
            });

        registerGameSocket(io);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const port = server.address().port;
        const url = `http://127.0.0.1:${port}`;

        try {
            const whiteSock = ioClient(url, { auth: { token: makeToken(whiteId) }, reconnection: false });
            await new Promise((r) => whiteSock.on('connect', r));

            whiteSock.emit('join_game', { room_id: 'room-race-clock' });
            await new Promise((r) => setTimeout(r, 60));

            let moveMadeFired = false;
            whiteSock.on('move_made', () => { moveMadeFired = true; });
            const conflictErr = new Promise((r) => whiteSock.once('error', r));
            whiteSock.emit('make_move', { room_id: 'room-race-clock', move: 'e2e4' });
            const errPayload = await conflictErr;
            expect(errPayload.message).toMatch(/already processed/i);
            expect(moveMadeFired).toBe(false);

            // Unexpired clock should NOT finalize
            whiteSock.emit('claim_timeout', { room_id: 'room-race-clock' });
            await new Promise((r) => setTimeout(r, 60));
            expect(findOneAndUpdateSpy).toHaveBeenCalledTimes(1);

            // Expired clock SHOULD finalize with timeout
            const gameOverPromise = new Promise((r) => whiteSock.once('game_over', r));
            whiteSock.emit('claim_timeout', { room_id: 'room-race-clock' });
            const overPayload = await gameOverPromise;
            expect(overPayload.result).toBe('black_win');
            expect(overPayload.reason).toBe('timeout');
            expect(findOneSpy).toHaveBeenCalled();

            whiteSock.close();
        } finally {
            await new Promise((resolve) => io.close(resolve));
            server.close();
        }
    });

    test('Blocking prevents friend requests and game invites, and reject deletes the request', async () => {
        const senderId = new mongoose.Types.ObjectId();
        const receiverId = new mongoose.Types.ObjectId();
        const requestId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById')
            .mockResolvedValueOnce({ _id: senderId, username: 'alice', blockedUsers: [receiverId] })
            .mockResolvedValueOnce({ _id: receiverId, username: 'bob', blockedUsers: [] })
            .mockResolvedValueOnce({ _id: senderId, username: 'alice', blockedUsers: [] })
            .mockResolvedValueOnce({ _id: receiverId, username: 'bob', blockedUsers: [senderId] })
            .mockResolvedValueOnce({ _id: receiverId, username: 'bob', blockedUsers: [] });

        jest.spyOn(Game, 'findOne').mockResolvedValueOnce({
            room_id: 'invite-room',
            white_player: senderId,
            black_player: null
        });

        const deleteOneSpy = jest.fn().mockResolvedValue(true);
        jest.spyOn(FriendRequest, 'findById').mockResolvedValueOnce({
            _id: requestId,
            sender: senderId,
            receiver: receiverId,
            status: 'pending',
            deleteOne: deleteOneSpy
        });

        const app = buildApp();
        const senderToken = makeToken(senderId);
        const receiverToken = makeToken(receiverId);

        const reqBlocked = await request(app)
            .post('/api/friends/send-request')
            .set('Authorization', `Bearer ${senderToken}`)
            .send({ receiver_id: receiverId.toString() });
        expect(reqBlocked.status).toBe(403);

        const inviteBlocked = await request(app)
            .post(`/api/game/invite/${receiverId}`)
            .set('Authorization', `Bearer ${senderToken}`)
            .send({ room_id: 'invite-room' });
        expect(inviteBlocked.status).toBe(403);

        const rejectRes = await request(app)
            .post(`/api/friends/reject/${requestId}`)
            .set('Authorization', `Bearer ${receiverToken}`);
        expect(rejectRes.status).toBe(200);
        expect(deleteOneSpy).toHaveBeenCalledTimes(1);
    });

    test('DELETE /api/auth/delete-account cleans up requests/notifications and /friends/pending skips null senders', async () => {
        const userId = new mongoose.Types.ObjectId();
        const activeSenderId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, username: 'alice' });
        const frDeleteMany = jest.spyOn(FriendRequest, 'deleteMany').mockResolvedValue({ deletedCount: 2 });
        const notifDeleteMany = jest.spyOn(Notification, 'deleteMany').mockResolvedValue({ deletedCount: 3 });
        const tFindSpy = jest.spyOn(Tournament, 'find').mockReturnValueOnce({
            select: () => ({ lean: () => Promise.resolve([{ _id: new mongoose.Types.ObjectId() }]) })
        });
        const tpDeleteMany = jest.spyOn(TournamentParticipant, 'deleteMany').mockResolvedValue({ deletedCount: 1 });
        const botDeleteMany = jest.spyOn(PlayerBot, 'deleteMany').mockResolvedValue({ deletedCount: 1 });
        const botUpdateMany = jest.spyOn(PlayerBot, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
        const userDelete = jest.spyOn(User, 'findByIdAndDelete').mockResolvedValue({ _id: userId });

        jest.spyOn(FriendRequest, 'find').mockReturnValueOnce({
            populate: () => Promise.resolve([
                { _id: new mongoose.Types.ObjectId(), sender: null },
                {
                    _id: new mongoose.Types.ObjectId(),
                    sender: {
                        _id: activeSenderId,
                        username: 'bob',
                        discriminator: '123456',
                        full_name: 'bob#123456'
                    }
                }
            ])
        });

        const app = buildApp();
        const token = makeToken(userId);

        const pendingRes = await request(app)
            .get('/api/friends/pending')
            .set('Authorization', `Bearer ${token}`);
        expect(pendingRes.status).toBe(200);
        expect(pendingRes.body.requests).toHaveLength(1);
        expect(pendingRes.body.requests[0].sender_username).toBe('bob');

        const delRes = await request(app)
            .delete('/api/auth/delete-account')
            .set('Authorization', `Bearer ${token}`);
        expect(delRes.status).toBe(200);
        expect(frDeleteMany).toHaveBeenCalledTimes(1);
        expect(notifDeleteMany).toHaveBeenCalledTimes(1);
        expect(tFindSpy).toHaveBeenCalledWith({ status: 'waiting' });
        expect(tpDeleteMany).toHaveBeenCalledTimes(1);
        expect(botDeleteMany).toHaveBeenCalledWith({ creator: userId });
        expect(botUpdateMany).toHaveBeenCalledTimes(1);
        expect(userDelete).toHaveBeenCalledWith(userId);
    });

    test('Socket.IO make_move detects threefold_repetition from fen_after history without move replay', async () => {
        const whiteId = new mongoose.Types.ObjectId();
        const blackId = new mongoose.Types.ObjectId();
        const server = http.createServer();
        const io = new Server(server);

        jest.spyOn(User, 'findById').mockImplementation((id) => {
            const doc = {
                _id: new mongoose.Types.ObjectId(id.toString()),
                username: 'player',
                rating: 1200,
                getFriends: jest.fn().mockResolvedValue([])
            };
            return {
                select: () => Promise.resolve(doc),
                then: (resolve) => resolve(doc)
            };
        });
        jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
        jest.spyOn(FriendRequest, 'find').mockReturnValue({
            select: () => ({ lean: () => Promise.resolve([]) })
        });
        jest.spyOn(Game, 'findById').mockResolvedValue(null);
        jest.spyOn(TournamentMatch, 'findOneAndUpdate').mockReturnValue({
            populate: () => Promise.resolve(null)
        });

        const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        const repeatedGame = {
            _id: new mongoose.Types.ObjectId(),
            room_id: 'room-threefold',
            status: 'active',
            white_player: whiteId,
            black_player: blackId,
            current_turn: 'black',
            fen: 'rnbqkb1r/pppppppp/5n2/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 7 4',
            pgn: '',
            // Deliberately omit valid san to prove make_move loads game.fen instead of replaying moves
            moves: [{ fen_after: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 4 3' }],
            time_control: { initial: 600, increment: 0 },
            white_time: 600,
            black_time: 600,
            last_move_time: new Date(),
            populate: jest.fn().mockResolvedValue(true)
        };

        jest.spyOn(Game, 'findOne')
            .mockResolvedValueOnce(null) // activateSocketSession activeGame check
            .mockResolvedValueOnce(repeatedGame) // join_game
            .mockResolvedValueOnce(repeatedGame) // make_move
            .mockResolvedValue(null); // disconnect / fallback

        const findOneAndUpdateSpy = jest.spyOn(Game, 'findOneAndUpdate').mockResolvedValueOnce({
            ...repeatedGame,
            status: 'completed',
            result: 'draw',
            termination_reason: 'threefold_repetition',
            winner: null,
            fen: startFen
        });

        registerGameSocket(io);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const url = `http://127.0.0.1:${server.address().port}`;

        const blackSock = ioClient(url, { auth: { token: makeToken(blackId) }, reconnection: false });
        try {
            await new Promise((r) => blackSock.on('connect', r));

            blackSock.emit('join_game', { room_id: 'room-threefold' });
            await new Promise((r) => setTimeout(r, 60));

            const moveMadePromise = new Promise((r) => blackSock.once('move_made', r));
            blackSock.emit('make_move', { room_id: 'room-threefold', move: 'f6g8' });
            const movePayload = await moveMadePromise;

            expect(movePayload.game_over).toBe(true);
            expect(movePayload.game_status).toBe('completed');
            expect(movePayload.result).toBe('draw');
            expect(movePayload.termination_reason).toBe('threefold_repetition');
            expect(findOneAndUpdateSpy).toHaveBeenCalledWith(
                expect.objectContaining({ room_id: 'room-threefold', status: 'active' }),
                expect.objectContaining({
                    $set: expect.objectContaining({
                        status: 'completed',
                        result: 'draw',
                        termination_reason: 'threefold_repetition'
                    })
                }),
                { new: true }
            );
        } finally {
            blackSock.close();
            await new Promise((resolve) => io.close(resolve));
            server.close();
        }
    });

    test('stockfishPool.makeCacheKey normalizes transpositions below halfmove 80 and broadcastStatusToFriends uses lean FriendRequest query', async () => {
        const stockfishPool = require('../utils/stockfishPool');
        const k1 = stockfishPool.makeCacheKey(12, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 2 4');
        const k2 = stockfishPool.makeCacheKey(12, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 10 12');
        expect(k1).toBe('12|rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
        expect(k2).toBe(k1);

        const k80 = stockfishPool.makeCacheKey(12, '8/8/8/8/8/8/4K3/4k2R w - - 80 90');
        const k85 = stockfishPool.makeCacheKey(12, '8/8/8/8/8/8/4K3/4k2R w - - 85 95');
        expect(k80).not.toBe(k85);

        const userId = new mongoose.Types.ObjectId();
        const friendId = new mongoose.Types.ObjectId();
        const server = http.createServer();
        const io = new Server(server);

        const findByIdSpy = jest.spyOn(User, 'findById').mockImplementation((id) => {
            const doc = { _id: new mongoose.Types.ObjectId(id.toString()), username: 'u', rating: 1200 };
            return { select: () => Promise.resolve(doc), then: (r) => r(doc) };
        });
        jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
        jest.spyOn(Game, 'findOne').mockResolvedValue(null);
        const frFindSpy = jest.spyOn(FriendRequest, 'find').mockReturnValue({
            select: () => ({
                lean: () => Promise.resolve([{ sender: userId, receiver: friendId }])
            })
        });

        registerGameSocket(io);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const url = `http://127.0.0.1:${server.address().port}`;

        const friendSock = ioClient(url, { auth: { token: makeToken(friendId) }, reconnection: false });
        const userSock = ioClient(url, { auth: { token: makeToken(userId) }, reconnection: false });
        try {
            await Promise.all([
                new Promise((r) => friendSock.on('connect', r)),
                new Promise((r) => userSock.on('connect', r))
            ]);

            // friendSock receives online broadcast when userSock connects/authenticates
            const statusPromise = new Promise((r) => friendSock.once('friend_status_update', r));
            userSock.emit('authenticate');
            const payload = await statusPromise;

            expect(payload).toMatchObject({
                user_id: userId.toString(),
                status: 'online',
                is_online: true
            });
            expect(frFindSpy).toHaveBeenCalled();
            // User.findById called only once per socket auth, never inside broadcastStatusToFriends
            expect(findByIdSpy).toHaveBeenCalledTimes(2);
        } finally {
            friendSock.close();
            userSock.close();
            await new Promise((resolve) => io.close(resolve));
            server.close();
        }
    });

    test('register requires valid gender/avatar, /me notifies legacy users to pick gender, and update-profile clears it', async () => {
        const emailService = require('../utils/emailService');
        jest.spyOn(emailService, 'sendVerificationEmail').mockResolvedValue(true);
        jest.spyOn(User, 'findOne').mockResolvedValue(null);
        jest.spyOn(User, 'generateDiscriminator').mockResolvedValue('AB12CD');
        jest.spyOn(User.prototype, 'setPassword').mockResolvedValue();
        jest.spyOn(User.prototype, 'save').mockResolvedValue();

        const app = buildApp();

        // Missing gender rejected
        const missingGenderRes = await request(app).post('/api/auth/register').send({
            username: 'newplayer',
            email: 'new@example.com',
            password: 'password123'
        });
        expect(missingGenderRes.status).toBe(400);

        // Opposite-gender avatar rejected
        const mismatchRes = await request(app).post('/api/auth/register').send({
            username: 'newplayer',
            email: 'new@example.com',
            password: 'password123',
            gender: 'male',
            avatar: '/assets/avatars/female-1.svg'
        });
        expect(mismatchRes.status).toBe(400);

        // Valid female registration + matching avatar accepted
        const okRegRes = await request(app).post('/api/auth/register').send({
            username: 'newplayer',
            email: 'new@example.com',
            password: 'password123',
            gender: 'female',
            avatar: '/assets/avatars/female-2.svg'
        });
        expect(okRegRes.status).toBe(201);
        expect(okRegRes.body.user.gender).toBe('female');
        expect(okRegRes.body.user.avatar).toBe('/assets/avatars/female-2.svg');

        // Legacy user without gender gets one system notification on /api/auth/me
        const legacyId = new mongoose.Types.ObjectId();
        const legacyUser = {
            _id: legacyId,
            username: 'legacyuser',
            discriminator: '000001',
            full_name: 'legacyuser#000001',
            email: 'legacy@example.com',
            avatar: 'https://api.dicebear.com/7.x/pixel-art/svg?seed=legacy',
            gender: null,
            rating: 1200,
            is_verified: true,
            is_online: true,
            created_at: new Date(),
            save: jest.fn().mockResolvedValue(true)
        };
        jest.spyOn(User, 'findById').mockImplementation(() => ({
            select: () => Promise.resolve(legacyUser),
            then: (resolve) => resolve(legacyUser)
        }));

        const notifFindOneSpy = jest.spyOn(Notification, 'findOne')
            .mockReturnValueOnce({ select: () => ({ lean: () => Promise.resolve(null) }) })
            .mockReturnValueOnce({ select: () => ({ lean: () => Promise.resolve({ _id: new mongoose.Types.ObjectId() }) }) });
        const notifCreateSpy = jest.spyOn(Notification, 'create').mockResolvedValue({});
        const notifUpdateManySpy = jest.spyOn(Notification, 'updateMany').mockResolvedValue({ modifiedCount: 1 });

        const token = makeToken(legacyId);
        const me1 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
        expect(me1.status).toBe(200);
        expect(me1.body.user.gender).toBeNull();
        expect(notifFindOneSpy).toHaveBeenCalledTimes(1);
        expect(notifCreateSpy).toHaveBeenCalledWith(expect.objectContaining({
            user: legacyId,
            type: 'system',
            data: expect.objectContaining({ action: 'pick_gender', url: '/pick-gender' })
        }));

        // Second /me call does not duplicate unread system notification
        const me2 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
        expect(me2.status).toBe(200);
        expect(notifCreateSpy).toHaveBeenCalledTimes(1);

        // Opposite-gender avatar rejected on update-profile
        const badProfileRes = await request(app)
            .put('/api/auth/update-profile')
            .set('Authorization', `Bearer ${token}`)
            .send({ gender: 'male', avatar: '/assets/avatars/female-3.svg' });
        expect(badProfileRes.status).toBe(400);

        // Valid gender + matching avatar updates user & marks system notification read
        const goodProfileRes = await request(app)
            .put('/api/auth/update-profile')
            .set('Authorization', `Bearer ${token}`)
            .send({ gender: 'male', avatar: '/assets/avatars/male-4.svg' });
        expect(goodProfileRes.status).toBe(200);
        expect(goodProfileRes.body.user.gender).toBe('male');
        expect(goodProfileRes.body.user.avatar).toBe('/assets/avatars/male-4.svg');
        expect(notifUpdateManySpy).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'system', 'data.action': 'pick_gender', is_read: false }),
            { is_read: true }
        );
    });

    test('Notification declares 24h TTL index and GET /api/notifications filters to last 24h', async () => {
        const ttlEntry = Notification.schema.indexes().find(([fields]) => fields.created_at === 1);
        expect(ttlEntry).toBeDefined();
        expect(ttlEntry[1]).toMatchObject({ expireAfterSeconds: 86400 });

        const userId = new mongoose.Types.ObjectId();
        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, username: 'alice' });
        const findSpy = jest.spyOn(Notification, 'find').mockReturnValue({
            sort: () => ({
                limit: () => ({
                    lean: () => Promise.resolve([])
                })
            })
        });
        const countSpy = jest.spyOn(Notification, 'countDocuments').mockResolvedValue(0);

        const app = buildApp();
        const before = Date.now();
        const res = await request(app)
            .get('/api/notifications')
            .set('Authorization', `Bearer ${makeToken(userId)}`);
        const after = Date.now();

        expect(res.status).toBe(200);
        const findFilter = findSpy.mock.calls[0][0];
        const countFilter = countSpy.mock.calls[0][0];
        const dayMs = 24 * 60 * 60 * 1000;
        expect(findFilter.created_at.$gte).toBeInstanceOf(Date);
        expect(findFilter.created_at.$gte.getTime()).toBeGreaterThanOrEqual(before - dayMs - 50);
        expect(findFilter.created_at.$gte.getTime()).toBeLessThanOrEqual(after - dayMs + 50);
        expect(countFilter.created_at.$gte).toBeInstanceOf(Date);
    });

    test('Arena tournament supports streak scoring, rematch avoidance pairing, create, and late join', async () => {
        const { pairArenaPlayers, updateTournamentStandings } = require('../utils/tournamentPairing');

        const adminId = new mongoose.Types.ObjectId();
        const lateUserId = new mongoose.Types.ObjectId();
        const arenaId = new mongoose.Types.ObjectId();
        const futureEnd = new Date(Date.now() + 20 * 60 * 1000);

        // 1. Arena scoring: normal win (+2), 2+ win-streak (+4), draw with streak (+2 & resets)
        const pWhite = {
            _id: new mongoose.Types.ObjectId(),
            total_points: 4,
            wins: 2,
            draws: 0,
            losses: 0,
            streak: 2,
            last_opponent: null,
            save: jest.fn().mockResolvedValue(true)
        };
        const pBlack = {
            _id: new mongoose.Types.ObjectId(),
            total_points: 2,
            wins: 1,
            draws: 0,
            losses: 0,
            streak: 1,
            last_opponent: null,
            save: jest.fn().mockResolvedValue(true)
        };
        const g1 = new mongoose.Types.ObjectId();
        jest.spyOn(Game, 'findById').mockResolvedValueOnce({ _id: g1, status: 'completed', result: 'white_win' });
        jest.spyOn(TournamentMatch, 'findOneAndUpdate').mockReturnValueOnce({
            populate: () => Promise.resolve({
                _id: new mongoose.Types.ObjectId(),
                tournament_id: { _id: arenaId, format: 'arena', is_ranked: true, ends_at: futureEnd },
                white_participant: pWhite,
                black_participant: pBlack
            })
        });
        const winStanding = await updateTournamentStandings(g1);
        expect(winStanding.format).toBe('arena');
        expect(pWhite.total_points).toBe(8);
        expect(pWhite.streak).toBe(3);
        expect(pBlack.streak).toBe(0);
        expect(pWhite.last_opponent.toString()).toBe(pBlack._id.toString());

        const g2 = new mongoose.Types.ObjectId();
        jest.spyOn(Game, 'findById').mockResolvedValueOnce({ _id: g2, status: 'completed', result: 'draw' });
        jest.spyOn(TournamentMatch, 'findOneAndUpdate').mockReturnValueOnce({
            populate: () => Promise.resolve({
                _id: new mongoose.Types.ObjectId(),
                tournament_id: { _id: arenaId, format: 'arena', is_ranked: true, ends_at: futureEnd },
                white_participant: pWhite,
                black_participant: pBlack
            })
        });
        await updateTournamentStandings(g2);
        expect(pWhite.total_points).toBe(10);
        expect(pWhite.streak).toBe(0);
        expect(pBlack.total_points).toBe(3);

        // 2. Arena pairing: skips busy players and avoids immediate last_opponent rematch
        const busyId = new mongoose.Types.ObjectId();
        const id1 = new mongoose.Types.ObjectId();
        const id2 = new mongoose.Types.ObjectId();
        const id3 = new mongoose.Types.ObjectId();
        jest.spyOn(Tournament, 'findById').mockResolvedValueOnce({
            _id: arenaId,
            format: 'arena',
            status: 'active',
            ends_at: futureEnd,
            time_control: { initial: 180, increment: 2 }
        });
        jest.spyOn(TournamentMatch, 'find').mockReturnValueOnce({
            select: () => ({ lean: () => Promise.resolve([{ white_participant: busyId, black_participant: null }]) })
        });
        jest.spyOn(TournamentParticipant, 'find').mockReturnValueOnce({
            populate: () => ({
                sort: () => Promise.resolve([
                    { _id: busyId, user_id: { _id: new mongoose.Types.ObjectId(), username: 'busy' } },
                    { _id: id1, last_opponent: id2, user_id: { _id: new mongoose.Types.ObjectId(), username: 'p1' } },
                    { _id: id2, last_opponent: id1, user_id: { _id: new mongoose.Types.ObjectId(), username: 'p2' } },
                    { _id: id3, last_opponent: null, user_id: { _id: new mongoose.Types.ObjectId(), username: 'p3' } }
                ])
            })
        });
        jest.spyOn(Game.prototype, 'save').mockResolvedValue();
        jest.spyOn(TournamentMatch.prototype, 'save').mockResolvedValue();
        jest.spyOn(TournamentMatch.prototype, 'populate').mockResolvedValue();

        const arenaMatches = await pairArenaPlayers(arenaId, null);
        expect(arenaMatches).toHaveLength(1);
        const pairedSet = new Set([
            arenaMatches[0].white_participant.toString(),
            arenaMatches[0].black_participant.toString()
        ]);
        expect(pairedSet).toEqual(new Set([id1.toString(), id3.toString()]));

        // 3. Expired Arena auto-completes on pairArenaPlayers
        jest.spyOn(Tournament, 'findById').mockResolvedValueOnce({
            _id: arenaId,
            format: 'arena',
            status: 'active',
            ends_at: new Date(Date.now() - 5000)
        });
        const tUpdateSpy = jest.spyOn(Tournament, 'findOneAndUpdate').mockResolvedValueOnce({
            _id: arenaId,
            status: 'completed'
        });
        expect(await pairArenaPlayers(arenaId, null)).toEqual([]);
        expect(tUpdateSpy).toHaveBeenCalledTimes(1);

        // 4. Create & late-join routes for Arena
        const app = buildApp();
        app.set('io', { to: () => ({ emit: jest.fn() }) });
        jest.spyOn(User, 'findById').mockResolvedValue({ _id: adminId, username: 'host' });
        jest.spyOn(Tournament, 'findOne')
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
                _id: arenaId,
                name: 'Blitz Arena',
                format: 'arena',
                status: 'active',
                ends_at: futureEnd,
                time_control: { initial: 180, increment: 0 }
            });
        jest.spyOn(Tournament.prototype, 'save').mockResolvedValue();
        jest.spyOn(TournamentParticipant.prototype, 'save').mockResolvedValue();

        const createRes = await request(app)
            .post('/api/tournament/create')
            .set('Authorization', `Bearer ${makeToken(adminId)}`)
            .send({ name: 'Blitz Arena', format: 'arena', duration_minutes: 45, time_control: 3, increment: 2 });
        expect(createRes.status).toBe(200);
        expect(createRes.body.tournament.format).toBe('arena');
        expect(createRes.body.tournament.duration_minutes).toBe(45);

        jest.spyOn(User, 'findById').mockResolvedValue({ _id: lateUserId, username: 'latecomer' });
        jest.spyOn(TournamentParticipant, 'findOne').mockResolvedValueOnce(null);
        jest.spyOn(TournamentParticipant, 'findById').mockReturnValueOnce({
            populate: () => Promise.resolve({
                _id: new mongoose.Types.ObjectId(),
                user_id: { _id: lateUserId, username: 'latecomer', rating: 1200 },
                total_points: 0,
                streak: 0,
                is_paused: false
            })
        });
        jest.spyOn(Tournament, 'findById').mockResolvedValueOnce({
            _id: arenaId,
            format: 'arena',
            status: 'active',
            ends_at: futureEnd
        });
        jest.spyOn(TournamentMatch, 'find').mockReturnValueOnce({
            select: () => ({ lean: () => Promise.resolve([]) })
        });
        jest.spyOn(TournamentParticipant, 'find').mockReturnValueOnce({
            populate: () => ({ sort: () => Promise.resolve([]) })
        });

        const joinRes = await request(app)
            .post('/api/tournament/join/ARENA1')
            .set('Authorization', `Bearer ${makeToken(lateUserId)}`);
        expect(joinRes.status).toBe(200);
        expect(joinRes.body.format).toBe('arena');
        expect(joinRes.body.status).toBe('active');
    });

    test('Game.getLiveClocks subtracts elapsed time from active side only and clamps at 0', () => {
        const now = Date.now();
        const activeWhite = {
            status: 'active',
            current_turn: 'white',
            white_time: 120,
            black_time: 180,
            last_move_time: new Date(now - 30_000)
        };
        const clocksW = Game.getLiveClocks(activeWhite, now);
        expect(clocksW.white_time).toBeCloseTo(90, 2);
        expect(clocksW.black_time).toBe(180);

        const expiredBlack = {
            status: 'active',
            current_turn: 'black',
            white_time: 100,
            black_time: 5,
            last_move_time: new Date(now - 20_000)
        };
        const clocksB = Game.getLiveClocks(expiredBlack, now);
        expect(clocksB.white_time).toBe(100);
        expect(clocksB.black_time).toBe(0);

        const waiting = { status: 'waiting', current_turn: 'white', white_time: 300, black_time: 300, last_move_time: new Date(now - 50_000) };
        expect(Game.getLiveClocks(waiting, now)).toEqual({ white_time: 300, black_time: 300 });
    });

    test('Auth enforces verification expiry, registration email rollback, resend-verification, and rate limits', async () => {
        const emailService = require('../utils/emailService');
        jest.spyOn(User, 'findOne').mockResolvedValue(null);
        jest.spyOn(User, 'generateDiscriminator').mockResolvedValue('Xy12Ab');
        jest.spyOn(User.prototype, 'setPassword').mockResolvedValue();
        jest.spyOn(User.prototype, 'save').mockResolvedValue();
        const deleteUserSpy = jest.spyOn(User, 'findByIdAndDelete').mockResolvedValue({});
        const sendEmailSpy = jest.spyOn(emailService, 'sendVerificationEmail').mockResolvedValueOnce(false);

        const app = buildApp();

        // 1. Registration rolls back user when email fails to send
        const failReg = await request(app).post('/api/auth/register').send({
            username: 'mailfail',
            email: 'mailfail@example.com',
            password: 'password123',
            gender: 'male'
        });
        expect(failReg.status).toBe(503);
        expect(deleteUserSpy).toHaveBeenCalledTimes(1);

        // 2. Expired verification code is rejected
        jest.spyOn(User, 'findOne').mockResolvedValueOnce({
            email: 'expired@example.com',
            verification_code: '123456',
            verification_code_expires: new Date(Date.now() - 60_000),
            save: jest.fn()
        });
        const expRes = await request(app).post('/api/auth/verify').send({
            email: 'expired@example.com',
            code: '123456'
        });
        expect(expRes.status).toBe(400);
        expect(expRes.body.error).toMatch(/expired/i);

        // 3. Resend verification regenerates code + 24h expiry
        const unverifiedUser = {
            email: 'resend@example.com',
            username: 'resender',
            is_verified: false,
            generateVerificationCode: User.prototype.generateVerificationCode,
            save: jest.fn().mockResolvedValue(true)
        };
        jest.spyOn(User, 'findOne').mockResolvedValueOnce(unverifiedUser);
        sendEmailSpy.mockResolvedValueOnce(true);
        const resendRes = await request(app).post('/api/auth/resend-verification').send({ email: 'resend@example.com' });
        expect(resendRes.status).toBe(200);
        expect(unverifiedUser.verification_code).toMatch(/^\d{6}$/);
        expect(unverifiedUser.verification_code_expires.getTime()).toBeGreaterThan(Date.now() + 23 * 3600 * 1000);

        // 4. Login endpoint enforces rate limit
        jest.spyOn(User, 'findOne').mockResolvedValue(null);
        for (let i = 0; i < 10; i++) {
            const r = await request(app).post('/api/auth/login').send({ identifier: 'none@example.com', password: 'x' });
            expect(r.status).toBe(400);
        }
        const limited = await request(app).post('/api/auth/login').send({ identifier: 'none@example.com', password: 'x' });
        expect(limited.status).toBe(429);
    });

    test('pairPlayersForRound schedules server clocks and skips participants with null user_id', async () => {
        const tId = new mongoose.Types.ObjectId();
        const valid1 = { _id: new mongoose.Types.ObjectId(), user_id: { _id: new mongoose.Types.ObjectId() }, total_points: 1, wins: 1 };
        const orphan = { _id: new mongoose.Types.ObjectId(), user_id: null, total_points: 1, wins: 1 };
        const valid2 = { _id: new mongoose.Types.ObjectId(), user_id: { _id: new mongoose.Types.ObjectId() }, total_points: 0, wins: 0 };

        jest.spyOn(Tournament, 'findById').mockResolvedValue({ _id: tId, time_control: { initial: 300, increment: 0 } });
        jest.spyOn(TournamentParticipant, 'find').mockReturnValue({
            populate: () => ({ sort: () => Promise.resolve([valid1, orphan, valid2]) })
        });
        jest.spyOn(Game.prototype, 'save').mockResolvedValue(true);
        jest.spyOn(TournamentMatch.prototype, 'save').mockResolvedValue(true);
        jest.spyOn(TournamentMatch.prototype, 'populate').mockResolvedValue(true);

        const mockIo = { scheduleClockTimeout: jest.fn() };
        const matches = await pairPlayersForRound(tId, 1, mockIo);
        expect(matches).toHaveLength(1);
        expect(mockIo.scheduleClockTimeout).toHaveBeenCalledTimes(1);
    });

    test('Multi-tab socket disconnect keeps user online and in matchmaking while another tab stays connected', async () => {
        const { EventEmitter } = require('events');
        const userId = new mongoose.Types.ObjectId();
        const userUpdateSpy = jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, rating: 1200 });
        jest.spyOn(FriendRequest, 'find').mockReturnValue({
            select: () => ({ lean: () => Promise.resolve([]) })
        });
        jest.spyOn(Game, 'findOne').mockResolvedValue(null);

        const roomSockets = new Map();
        const makeMockSocket = (id) => {
            const sock = new EventEmitter();
            sock.id = id;
            sock.userId = userId.toString();
            sock.isGuest = false;
            sock.join = (room) => {
                if (!roomSockets.has(room)) roomSockets.set(room, new Set());
                roomSockets.get(room).add(sock);
            };
            sock.emitToClient = sock.emit.bind(sock);
            return sock;
        };

        let connHandler = null;
        const mockIo = {
            use: () => {},
            on: (ev, fn) => { if (ev === 'connection') connHandler = fn; },
            to: () => ({ emit: () => {} }),
            in: (room) => ({
                fetchSockets: async () => Array.from(roomSockets.get(room) || [])
            })
        };

        registerGameSocket(mockIo);
        const s1 = makeMockSocket('sock-1');
        const s2 = makeMockSocket('sock-2');
        connHandler(s1);
        connHandler(s2);
        await new Promise((r) => setTimeout(r, 20));
        userUpdateSpy.mockClear();

        // Simulate tab 2 closing while tab 1 remains in user_<id>
        roomSockets.get(`user_${userId}`).delete(s2);
        await s2.listeners('disconnect')[0]();
        expect(userUpdateSpy).not.toHaveBeenCalledWith(userId.toString(), expect.objectContaining({ status: 'offline' }));

        // Simulate last tab closing
        roomSockets.get(`user_${userId}`).delete(s1);
        await s1.listeners('disconnect')[0]();
        expect(userUpdateSpy).toHaveBeenCalledWith(userId.toString(), expect.objectContaining({ status: 'offline' }));
    });

    test('stockfishPool stops respawning after 3 consecutive startup failures', async () => {
        const fs = require('fs');
        const childProcess = require('child_process');
        const { EventEmitter } = require('events');

        process.env.STOCKFISH_PATH = '/fake/broken/stockfish';
        process.env.STOCKFISH_POOL_SIZE = '1';

        jest.spyOn(fs, 'existsSync').mockImplementation((p) => p === '/fake/broken/stockfish');
        jest.spyOn(fs, 'statSync').mockReturnValue({ isFile: () => true });
        const spawnSpy = jest.spyOn(childProcess, 'spawn').mockImplementation(() => {
            const proc = new EventEmitter();
            proc.stdin = { write: jest.fn(), destroy: jest.fn() };
            proc.stdout = new EventEmitter();
            proc.stdout.destroy = jest.fn();
            proc.kill = jest.fn();
            setImmediate(() => proc.emit('exit', 1));
            return proc;
        });

        let isolatedPool;
        jest.isolateModules(() => {
            isolatedPool = require('../utils/stockfishPool');
        });
        await expect(
            isolatedPool.evaluateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 10)
        ).rejects.toThrow(/failed to start repeatedly/i);
        expect(spawnSpy).toHaveBeenCalledTimes(3);
        isolatedPool.shutdownPool();
        delete process.env.STOCKFISH_PATH;
        delete process.env.STOCKFISH_POOL_SIZE;
    });

    test('User.findByIdentifier disambiguates username#discriminator vs plain username', async () => {
        const findOneSpy = jest.spyOn(User, 'findOne').mockResolvedValue({ username: 'alex', discriminator: 'Ab12Cd' });
        await User.findByIdentifier('alex#Ab12Cd');
        expect(findOneSpy).toHaveBeenCalledWith({
            username: { $regex: expect.any(RegExp) },
            discriminator: 'Ab12Cd'
        });

        findOneSpy.mockClear();
        await User.findByIdentifier('alex');
        expect(findOneSpy).toHaveBeenCalledWith({
            username: { $regex: expect.any(RegExp) }
        });
    });

    test('POST /api/auth/login and /verify handle valid, unverified, and invalid credentials', async () => {
        const userId = new mongoose.Types.ObjectId();
        const verifiedUser = {
            _id: userId,
            username: 'alice',
            discriminator: 'Ab12Cd',
            full_name: 'alice#Ab12Cd',
            email: 'alice@example.com',
            avatar: '/assets/avatars/female-1.svg',
            gender: 'female',
            rating: 1200,
            is_verified: true,
            is_online: true,
            created_at: new Date(),
            checkPassword: jest.fn().mockResolvedValue(true),
            save: jest.fn().mockResolvedValue(true)
        };
        const unverifiedUser = {
            _id: new mongoose.Types.ObjectId(),
            username: 'bob',
            email: 'bob@example.com',
            is_verified: false,
            verification_code: '654321',
            verification_code_expires: new Date(Date.now() + 60_000),
            save: jest.fn().mockResolvedValue(true)
        };

        const app = buildApp();
        jest.spyOn(Notification, 'findOne').mockReturnValue({
            select: () => ({ lean: () => Promise.resolve({ _id: new mongoose.Types.ObjectId() }) })
        });

        // Verify succeeds and clears code + expiry
        jest.spyOn(User, 'findOne').mockResolvedValueOnce(unverifiedUser);
        const verifyRes = await request(app).post('/api/auth/verify').send({ email: 'bob@example.com', code: '654321' });
        expect(verifyRes.status).toBe(200);
        expect(unverifiedUser.is_verified).toBe(true);
        expect(unverifiedUser.verification_code).toBeUndefined();
        expect(unverifiedUser.verification_code_expires).toBeUndefined();

        // Login rejects unverified user
        jest.spyOn(User, 'findOne').mockResolvedValueOnce({ ...unverifiedUser, is_verified: false });
        const unverifiedLogin = await request(app).post('/api/auth/login').send({ identifier: 'bob@example.com', password: 'pw' });
        expect(unverifiedLogin.status).toBe(400);

        // Login rejects wrong password
        verifiedUser.checkPassword.mockResolvedValueOnce(false);
        jest.spyOn(User, 'findOne').mockResolvedValueOnce(verifiedUser);
        const badPwLogin = await request(app).post('/api/auth/login').send({ identifier: 'alice#Ab12Cd', password: 'wrong' });
        expect(badPwLogin.status).toBe(400);

        // Login succeeds and returns JWT
        verifiedUser.checkPassword.mockResolvedValueOnce(true);
        jest.spyOn(User, 'findOne').mockResolvedValueOnce(verifiedUser);
        const okLogin = await request(app).post('/api/auth/login').send({ identifier: 'alice@example.com', password: 'good' });
        expect(okLogin.status).toBe(200);
        expect(okLogin.body.token).toBeTruthy();
        expect(okLogin.body.user.username).toBe('alice');
    });

    test('calculateEloRating and updateRatings apply atomic $inc rating deltas', async () => {
        const { calculateEloRating } = require('../utils/elo');
        expect(calculateEloRating(1200, 1200, 1)).toBe(1216);
        expect(calculateEloRating(1200, 1200, 0)).toBe(1184);
        expect(calculateEloRating(1200, 1200, 0.5)).toBe(1200);

        const wId = new mongoose.Types.ObjectId();
        const bId = new mongoose.Types.ObjectId();
        jest.spyOn(User, 'findById')
            .mockResolvedValueOnce({ _id: wId, rating: 1200 })
            .mockResolvedValueOnce({ _id: bId, rating: 1200 });
        const updateSpy = jest.spyOn(User, 'findByIdAndUpdate')
            .mockResolvedValueOnce({ _id: wId, rating: 1216 })
            .mockResolvedValueOnce({ _id: bId, rating: 1184 });

        const ratings = await registerGameSocket.updateRatings({
            result: 'white_win',
            white_player: wId,
            black_player: bId
        });
        expect(ratings).toEqual({ white_new_rating: 1216, black_new_rating: 1184 });
        expect(updateSpy).toHaveBeenNthCalledWith(
            1,
            wId,
            { $inc: { rating: 16, 'game_stats.wins': 1 } },
            { new: true }
        );
        expect(updateSpy).toHaveBeenNthCalledWith(
            2,
            bId,
            { $inc: { rating: -16, 'game_stats.losses': 1 } },
            { new: true }
        );
    });

    test('GET /api/users/:username computes is_online from lean status and GET /api/friends includes avatar', async () => {
        const viewerId = new mongoose.Types.ObjectId();
        const targetId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockResolvedValue({
            _id: viewerId,
            username: 'viewer',
            getFriends: jest.fn().mockResolvedValue([
                {
                    _id: targetId,
                    username: 'alice',
                    discriminator: 'Ab12Cd',
                    full_name: 'alice#Ab12Cd',
                    avatar: '/assets/avatars/female-2.svg',
                    is_online: true,
                    status: 'in_game',
                    rating: 1450
                }
            ])
        });
        jest.spyOn(User, 'findByIdentifier').mockReturnValueOnce({
            select: () => ({
                lean: () => Promise.resolve({
                    _id: targetId,
                    username: 'alice',
                    discriminator: 'Ab12Cd',
                    avatar: '/assets/avatars/female-2.svg',
                    rating: 1450,
                    status: 'in_game',
                    created_at: new Date(),
                    last_seen: new Date(),
                    game_stats: { wins: 3, losses: 1, draws: 0 }
                })
            })
        });
        jest.spyOn(FriendRequest, 'findOne').mockReturnValueOnce({
            lean: () => Promise.resolve(null)
        });

        const app = buildApp();
        const token = makeToken(viewerId);

        const profileRes = await request(app)
            .get('/api/users/alice%23Ab12Cd')
            .set('Authorization', `Bearer ${token}`);
        expect(profileRes.status).toBe(200);
        expect(profileRes.body.user.is_online).toBe(true);

        const friendsRes = await request(app)
            .get('/api/friends')
            .set('Authorization', `Bearer ${token}`);
        expect(friendsRes.status).toBe(200);
        expect(friendsRes.body.friends[0].avatar).toBe('/assets/avatars/female-2.svg');
    });

    test('GET /api/bots/:botId preserves ready status when retrain fails for an already trained bot', async () => {
        const userId = new mongoose.Types.ObjectId();
        const botId = new mongoose.Types.ObjectId();
        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, username: 'alice' });

        const retrainBot = {
            _id: botId,
            creator: userId,
            is_public: true,
            status: 'training',
            ai_artifact_id: 'ready-art-1',
            games_analyzed: { total: 42 },
            progress: { stage: 'fetching', percent: 10, message: 'Fetching' },
            save: jest.fn().mockResolvedValue(true)
        };
        jest.spyOn(PlayerBot, 'findById').mockResolvedValueOnce(retrainBot);

        const app = buildApp();
        const origFetch = global.fetch;
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ status: 'failed', error: 'Lichess rate limit reached' })
        });
        try {
            const res = await request(app)
                .get(`/api/bots/${botId}`)
                .set('Authorization', `Bearer ${makeToken(userId)}`);
            expect(res.status).toBe(200);
            expect(res.body.bot.status).toBe('ready');
            expect(res.body.bot.error_message).toMatch(/rate limit/i);
            expect(retrainBot.save).toHaveBeenCalled();
        } finally {
            global.fetch = origFetch;
        }
    });

    test('Game/tournament create reject invalid time controls and chat validates/caps messages', async () => {
        const userId = new mongoose.Types.ObjectId();
        jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, username: 'alice' });
        jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
        const app = buildApp();
        const token = makeToken(userId);

        const badGame = await request(app)
            .post('/api/game/create')
            .set('Authorization', `Bearer ${token}`)
            .send({ time_control: -5, increment: 0 });
        expect(badGame.status).toBe(400);

        const badInc = await request(app)
            .post('/api/game/create')
            .set('Authorization', `Bearer ${token}`)
            .send({ time_control: 10, increment: -1 });
        expect(badInc.status).toBe(400);

        const badTourn = await request(app)
            .post('/api/tournament/create')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Bad', rounds_count: 3, time_control: 0, increment: 0 });
        expect(badTourn.status).toBe(400);

        // Chat validation
        const { EventEmitter } = require('events');
        const emitted = [];
        const mockIo = {
            use: () => {},
            on: (ev, fn) => { if (ev === 'connection') mockIo._conn = fn; },
            to: (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload }) }),
            in: () => ({ fetchSockets: async () => [] })
        };
        jest.spyOn(FriendRequest, 'find').mockReturnValue({ select: () => ({ lean: () => Promise.resolve([]) }) });
        jest.spyOn(Game, 'findOne').mockResolvedValue({
            room_id: 'chat-room',
            white_player: userId,
            black_player: null
        });
        registerGameSocket(mockIo);
        const sock = new EventEmitter();
        sock.id = 'c1';
        sock.userId = userId.toString();
        sock.isGuest = false;
        sock.join = () => {};
        mockIo._conn(sock);
        await new Promise((r) => setTimeout(r, 20));
        emitted.length = 0;

        const chatHandler = sock.listeners('send_chat_message')[0];
        await chatHandler({ room_id: 'chat-room', message: { bad: 1 } });
        await chatHandler({ room_id: 'chat-room', message: '   ' });
        expect(emitted).toHaveLength(0);

        await chatHandler({ room_id: 'chat-room', message: `  ${'a'.repeat(250)}  ` });
        expect(emitted).toHaveLength(1);
        expect(emitted[0].event).toBe('chat_message');
        expect(emitted[0].payload.text).toHaveLength(200);
    });

    test('Notification read, read-all, and delete endpoints enforce ownership and update state', async () => {
        const ownerId = new mongoose.Types.ObjectId();
        const otherId = new mongoose.Types.ObjectId();
        const notifId = new mongoose.Types.ObjectId();

        jest.spyOn(User, 'findById').mockImplementation((id) =>
            Promise.resolve({ _id: new mongoose.Types.ObjectId(id.toString()), username: 'u' })
        );

        const app = buildApp();
        const ownerToken = makeToken(ownerId);
        const otherToken = makeToken(otherId);

        // Invalid ID -> 400
        expect((await request(app).post('/api/notifications/bad-id/read').set('Authorization', `Bearer ${ownerToken}`)).status).toBe(400);
        expect((await request(app).delete('/api/notifications/bad-id').set('Authorization', `Bearer ${ownerToken}`)).status).toBe(400);

        // Unauthorized user -> 403
        const notifDoc = {
            _id: notifId,
            user: ownerId,
            is_read: false,
            save: jest.fn().mockResolvedValue(true),
            deleteOne: jest.fn().mockResolvedValue(true)
        };
        jest.spyOn(Notification, 'findById').mockResolvedValue(notifDoc);
        expect((await request(app).post(`/api/notifications/${notifId}/read`).set('Authorization', `Bearer ${otherToken}`)).status).toBe(403);
        expect((await request(app).delete(`/api/notifications/${notifId}`).set('Authorization', `Bearer ${otherToken}`)).status).toBe(403);

        // Owner marks single read, all read, and deletes
        const readRes = await request(app).post(`/api/notifications/${notifId}/read`).set('Authorization', `Bearer ${ownerToken}`);
        expect(readRes.status).toBe(200);
        expect(notifDoc.is_read).toBe(true);
        expect(notifDoc.save).toHaveBeenCalledTimes(1);

        const updateManySpy = jest.spyOn(Notification, 'updateMany').mockResolvedValue({ modifiedCount: 2 });
        const readAllRes = await request(app).post('/api/notifications/read-all').set('Authorization', `Bearer ${ownerToken}`);
        expect(readAllRes.status).toBe(200);
        expect(updateManySpy).toHaveBeenCalledWith({ user: ownerId, is_read: false }, { is_read: true });

        const delRes = await request(app).delete(`/api/notifications/${notifId}`).set('Authorization', `Bearer ${ownerToken}`);
        expect(delRes.status).toBe(200);
        expect(notifDoc.deleteOne).toHaveBeenCalledTimes(1);
    });

    test('emailService sends verification emails via webhook, Brevo, or Resend HTTPS APIs when configured', async () => {
        const emailService = require('../utils/emailService');
        const origFetch = global.fetch;
        const origEnv = {
            MAIL_WEBHOOK_URL: process.env.MAIL_WEBHOOK_URL,
            MAIL_WEBHOOK_SECRET: process.env.MAIL_WEBHOOK_SECRET,
            BREVO_API_KEY: process.env.BREVO_API_KEY,
            RESEND_API_KEY: process.env.RESEND_API_KEY,
            MAIL_USERNAME: process.env.MAIL_USERNAME,
            MAIL_FROM: process.env.MAIL_FROM
        };

        try {
            delete process.env.MAIL_FROM;
            delete process.env.RESEND_API_KEY;
            process.env.MAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';
            process.env.MAIL_WEBHOOK_SECRET = 'wh-secret';
            process.env.BREVO_API_KEY = 'brevo-test-key';
            process.env.MAIL_USERNAME = 'sender@example.com';

            const fetchMock = jest.fn()
                .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '{"ok":true}' })
                .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '{"ok":false}' })
                .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{"messageId":"1"}' })
                .mockResolvedValueOnce({ ok: false, status: 401, text: async () => '{"message":"unauthorized"}' })
                .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '{"id":"re_1"}' });
            global.fetch = fetchMock;

            // Webhook takes priority over Brevo/Resend
            const webhookOk = await emailService.sendVerificationEmail('u@example.com', 'Omar', '999111');
            expect(webhookOk).toBe(true);
            expect(fetchMock).toHaveBeenNthCalledWith(
                1,
                'https://script.google.com/macros/s/test/exec',
                expect.objectContaining({
                    method: 'POST',
                    redirect: 'follow'
                })
            );
            const webhookBody = JSON.parse(fetchMock.mock.calls[0][1].body);
            expect(webhookBody.secret).toBe('wh-secret');
            expect(webhookBody.to).toBe('u@example.com');
            expect(webhookBody.html).toContain('999111');

            const webhookReject = await emailService.sendVerificationEmail('u@example.com', 'Omar', '999111');
            expect(webhookReject).toBe(false);

            delete process.env.MAIL_WEBHOOK_URL;
            delete process.env.MAIL_WEBHOOK_SECRET;

            const brevoOk = await emailService.sendVerificationEmail('u@example.com', '<Bob>', '123456');
            expect(brevoOk).toBe(true);
            expect(fetchMock).toHaveBeenNthCalledWith(
                3,
                'https://api.brevo.com/v3/smtp/email',
                expect.objectContaining({
                    method: 'POST',
                    headers: expect.objectContaining({ 'api-key': 'brevo-test-key' })
                })
            );
            const brevoBody = JSON.parse(fetchMock.mock.calls[2][1].body);
            expect(brevoBody.sender).toEqual({ name: 'CyChess', email: 'sender@example.com' });
            expect(brevoBody.to).toEqual([{ email: 'u@example.com' }]);
            expect(brevoBody.htmlContent).toContain('&lt;Bob&gt;');
            expect(brevoBody.htmlContent).toContain('123456');

            const brevoFail = await emailService.sendVerificationEmail('u@example.com', 'Bob', '123456');
            expect(brevoFail).toBe(false);

            delete process.env.BREVO_API_KEY;
            process.env.RESEND_API_KEY = 're_test_key';
            const resendOk = await emailService.sendVerificationEmail('u@example.com', 'Alice', '654321');
            expect(resendOk).toBe(true);
            expect(fetchMock).toHaveBeenNthCalledWith(
                5,
                'https://api.resend.com/emails',
                expect.objectContaining({
                    method: 'POST',
                    headers: expect.objectContaining({ Authorization: 'Bearer re_test_key' })
                })
            );
        } finally {
            global.fetch = origFetch;
            for (const [k, v] of Object.entries(origEnv)) {
                if (v === undefined) delete process.env[k];
                else process.env[k] = v;
            }
        }
    });
});
