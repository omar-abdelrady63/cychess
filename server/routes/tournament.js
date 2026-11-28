const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Tournament = require('../models/Tournament');
const TournamentParticipant = require('../models/TournamentParticipant');
const TournamentMatch = require('../models/TournamentMatch');
const {
    pairPlayersForRound,
    pairArenaPlayers,
    completeArenaIfExpired,
    scheduleArenaEnd,
    emitRoundMatchStarts,
    isRoundComplete
} = require('../utils/tournamentPairing');

function generateInviteCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

router.post('/create', auth, async (req, res) => {
    try {
        const { name, format: rawFormat, rounds_count, duration_minutes, time_control, increment, is_ranked } = req.body;
        const format = rawFormat === 'arena' ? 'arena' : 'swiss';

        if (!name || !time_control || (format === 'swiss' && !rounds_count)) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        let roundsNum = 1;
        let durationMinutes = null;
        if (format === 'arena') {
            durationMinutes = parseInt(duration_minutes, 10) || 30;
            if (durationMinutes < 5 || durationMinutes > 240) {
                return res.status(400).json({ error: 'Arena duration must be between 5 and 240 minutes' });
            }
        } else {
            roundsNum = parseInt(rounds_count, 10);
            if (roundsNum < 1 || roundsNum > 20) {
                return res.status(400).json({ error: 'Rounds count must be between 1 and 20' });
            }
        }

        const timeMinutes = Number(time_control);
        const inc = increment === undefined || increment === null || increment === '' ? 0 : Number(increment);
        if (!Number.isFinite(timeMinutes) || timeMinutes < 1 || timeMinutes > 180) {
            return res.status(400).json({ error: 'Time control must be between 1 and 180 minutes' });
        }
        if (!Number.isFinite(inc) || inc < 0 || inc > 60) {
            return res.status(400).json({ error: 'Increment must be between 0 and 60 seconds' });
        }
        const timeSeconds = Math.round(timeMinutes) * 60;
        const safeInc = Math.round(inc);

        let inviteCode;
        let codeExists = true;
        while (codeExists) {
            inviteCode = generateInviteCode();
            const existing = await Tournament.findOne({ invite_link: inviteCode });
            codeExists = !!existing;
        }

        const { v4: uuidv4 } = require('uuid');
        const tournament = new Tournament({
            tournament_id: uuidv4(),
            name,
            format,
            admin_id: req.userId,
            rounds_count: roundsNum,
            duration_minutes: durationMinutes,
            time_control: {
                initial: timeSeconds,
                increment: safeInc
            },
            is_ranked: is_ranked !== false,
            invite_link: inviteCode
        });

        await tournament.save();

        const adminParticipant = new TournamentParticipant({
            tournament_id: tournament._id,
            user_id: req.userId
        });
        await adminParticipant.save();

        console.log(`✓ Tournament created (${format}): ${tournament.name} (${inviteCode})`);

        res.json({
            success: true,
            tournament: {
                id: tournament._id,
                tournament_id: tournament.tournament_id,
                name: tournament.name,
                format: tournament.format,
                rounds_count: tournament.rounds_count,
                duration_minutes: tournament.duration_minutes,
                invite_link: inviteCode,
                status: tournament.status
            }
        });

    } catch (error) {
        console.error('Create tournament error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/join/:inviteCode', auth, async (req, res) => {
    try {
        const { inviteCode } = req.params;

        const tournament = await Tournament.findOne({ invite_link: inviteCode });
        if (!tournament) {
            return res.status(404).json({ error: 'Tournament not found' });
        }

        const io = req.app.get('io');
        if (await completeArenaIfExpired(tournament, io)) {
            return res.status(400).json({ error: 'Tournament has already ended' });
        }

        const canJoinActiveArena = tournament.format === 'arena' && tournament.status === 'active';
        if (tournament.status !== 'waiting' && !canJoinActiveArena) {
            return res.status(400).json({ error: 'Tournament has already started' });
        }

        const existing = await TournamentParticipant.findOne({
            tournament_id: tournament._id,
            user_id: req.userId
        });

        if (existing) {
            return res.json({
                success: true,
                message: 'Already joined',
                tournament_id: tournament._id,
                status: tournament.status,
                format: tournament.format
            });
        }

        const participant = new TournamentParticipant({
            tournament_id: tournament._id,
            user_id: req.userId
        });
        await participant.save();

        const populatedParticipant = await TournamentParticipant.findById(participant._id)
            .populate('user_id', 'username rating avatar');

        io.to(`tournament_${tournament._id}`).emit('tournament_participant_joined', {
            participant: {
                id: populatedParticipant._id,
                user: populatedParticipant.user_id,
                total_points: populatedParticipant.total_points,
                streak: populatedParticipant.streak || 0,
                is_paused: Boolean(populatedParticipant.is_paused)
            }
        });

        if (canJoinActiveArena) {
            pairArenaPlayers(tournament._id, io).catch((err) => console.error('Arena late-join pairing error:', err));
        }

        console.log(`✓ User ${req.userId} joined tournament ${tournament.name}`);

        res.json({
            success: true,
            message: 'Joined tournament',
            tournament_id: tournament._id,
            status: tournament.status,
            format: tournament.format
        });

    } catch (error) {
        console.error('Join tournament error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:tournamentId', auth, async (req, res) => {
    try {
        const tournament = await Tournament.findById(req.params.tournamentId)
            .populate('admin_id', 'username rating avatar');

        if (!tournament) {
            return res.status(404).json({ error: 'Tournament not found' });
        }

        const expired = await completeArenaIfExpired(tournament, req.app.get('io'));
        if (expired) {
            tournament.status = 'completed';
        }

        const isArena = tournament.format === 'arena';
        const matchQuery = isArena
            ? { tournament_id: tournament._id }
            : { tournament_id: tournament._id, round_number: tournament.current_round };

        let matchesCursor = TournamentMatch.find(matchQuery);
        if (isArena) {
            matchesCursor = matchesCursor.sort({ created_at: -1 }).limit(40);
        }

        const [participants, currentMatches] = await Promise.all([
            TournamentParticipant.find({ tournament_id: tournament._id })
                .populate('user_id', 'username rating avatar')
                .sort({ total_points: -1, wins: -1 })
                .lean(),
            matchesCursor
                .populate({
                    path: 'white_participant',
                    populate: { path: 'user_id', select: 'username rating avatar' }
                })
                .populate({
                    path: 'black_participant',
                    populate: { path: 'user_id', select: 'username rating avatar' }
                })
                .populate('game_id', 'room_id')
                .lean()
        ]);

        const isAdmin = Boolean(
            tournament.admin_id &&
            (tournament.admin_id._id || tournament.admin_id).toString() === req.userId.toString()
        );

        res.json({
            success: true,
            tournament: {
                id: tournament._id,
                tournament_id: tournament.tournament_id,
                name: tournament.name,
                format: tournament.format || 'swiss',
                admin: tournament.admin_id,
                rounds_count: tournament.rounds_count,
                current_round: tournament.current_round,
                duration_minutes: tournament.duration_minutes,
                ends_at: tournament.ends_at,
                time_control: tournament.time_control,
                is_ranked: tournament.is_ranked,
                status: tournament.status,
                invite_link: tournament.invite_link,
                created_at: tournament.created_at,
                started_at: tournament.started_at,
                completed_at: tournament.completed_at
            },
            participants: participants.map(p => ({
                id: p._id,
                user: p.user_id || { username: 'Deleted User', rating: 1200, avatar: '' },
                total_points: p.total_points,
                wins: p.wins,
                draws: p.draws,
                losses: p.losses,
                streak: p.streak || 0,
                is_paused: Boolean(p.is_paused)
            })),
            current_matches: currentMatches.map(m => ({
                id: m._id,
                round_number: m.round_number,
                white_participant: m.white_participant,
                black_participant: m.black_participant,
                game_id: m.game_id?._id,
                room_id: m.game_id?.room_id,
                is_bye: m.is_bye,
                status: m.status,
                result: m.result
            })),
            is_admin: isAdmin
        });

    } catch (error) {
        console.error('Get tournament error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/:tournamentId/start', auth, async (req, res) => {
    try {
        const tournament = await Tournament.findById(req.params.tournamentId);

        if (!tournament) {
            return res.status(404).json({ error: 'Tournament not found' });
        }

        if (tournament.admin_id.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Only tournament admin can start' });
        }

        if (tournament.status !== 'waiting') {
            return res.status(400).json({ error: 'Tournament already started' });
        }

        const participantCount = await TournamentParticipant.countDocuments({
            tournament_id: tournament._id
        });

        if (participantCount < 2) {
            return res.status(400).json({ error: 'Need at least 2 participants' });
        }

        const now = new Date();
        const isArena = tournament.format === 'arena';
        const endsAt = isArena
            ? new Date(now.getTime() + (tournament.duration_minutes || 30) * 60000)
            : null;

        const startedTournament = await Tournament.findOneAndUpdate(
            { _id: tournament._id, admin_id: req.userId, status: 'waiting' },
            { $set: { status: 'active', current_round: 1, started_at: now, ends_at: endsAt } },
            { new: true }
        );
        if (!startedTournament) {
            return res.status(400).json({ error: 'Tournament already started' });
        }

        const io = req.app.get('io');
        let matches = [];
        if (isArena) {
            scheduleArenaEnd(io, startedTournament);
            matches = await pairArenaPlayers(startedTournament._id, io);
        } else {
            matches = await pairPlayersForRound(startedTournament._id, 1, io);
            emitRoundMatchStarts(io, startedTournament._id, matches);
        }

        io.to(`tournament_${startedTournament._id}`).emit('tournament_started', {
            tournament_id: startedTournament._id,
            format: startedTournament.format || 'swiss',
            ends_at: startedTournament.ends_at,
            current_round: 1,
            matches: matches.map(m => ({
                id: m._id,
                round_number: m.round_number,
                is_bye: m.is_bye
            }))
        });

        console.log(`✓ Tournament started: ${startedTournament.name}`);

        res.json({
            success: true,
            message: 'Tournament started',
            current_round: 1,
            ends_at: startedTournament.ends_at,
            matches_created: matches.length
        });

    } catch (error) {
        console.error('Start tournament error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/:tournamentId/next-round', auth, async (req, res) => {
    try {
        const tournament = await Tournament.findById(req.params.tournamentId);

        if (!tournament) {
            return res.status(404).json({ error: 'Tournament not found' });
        }

        if (tournament.admin_id.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Only tournament admin can advance rounds' });
        }

        if (tournament.status !== 'active') {
            return res.status(400).json({ error: 'Tournament is not active' });
        }

        if (tournament.format === 'arena') {
            return res.status(400).json({ error: 'Arena tournaments pair players continuously' });
        }

        const roundComplete = await isRoundComplete(tournament._id, tournament.current_round);
        if (!roundComplete) {
            return res.status(400).json({ error: 'Current round is not complete' });
        }

        if (tournament.current_round >= tournament.rounds_count) {
            tournament.status = 'completed';
            tournament.completed_at = new Date();
            await tournament.save();

            const io = req.app.get('io');
            io.to(`tournament_${tournament._id}`).emit('tournament_completed', {
                tournament_id: tournament._id
            });

            console.log(`✓ Tournament completed: ${tournament.name}`);

            return res.json({
                success: true,
                message: 'Tournament completed',
                status: 'completed'
            });
        }

        const nextRoundNumber = tournament.current_round + 1;
        const updatedTournament = await Tournament.findOneAndUpdate(
            { _id: tournament._id, status: 'active', current_round: tournament.current_round },
            { $set: { current_round: nextRoundNumber } },
            { new: true }
        );
        if (!updatedTournament) {
            return res.status(409).json({ error: 'Round already advancing' });
        }

        const io = req.app.get('io');
        const matches = await pairPlayersForRound(updatedTournament._id, updatedTournament.current_round, io);

        io.to(`tournament_${updatedTournament._id}`).emit('tournament_round_started', {
            tournament_id: updatedTournament._id,
            round_number: updatedTournament.current_round,
            matches: matches.map(m => ({
                id: m._id,
                round_number: m.round_number,
                is_bye: m.is_bye
            }))
        });

        emitRoundMatchStarts(io, updatedTournament._id, matches);

        console.log(`✓ Tournament round ${updatedTournament.current_round} started: ${updatedTournament.name}`);

        res.json({
            success: true,
            message: `Round ${updatedTournament.current_round} started`,
            current_round: updatedTournament.current_round,
            matches_created: matches.length
        });

    } catch (error) {
        console.error('Next round error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/:tournamentId/toggle-pause', auth, async (req, res) => {
    try {
        const tournament = await Tournament.findById(req.params.tournamentId);
        if (!tournament || tournament.format !== 'arena' || tournament.status !== 'active') {
            return res.status(400).json({ error: 'Active Arena tournament required' });
        }

        const io = req.app.get('io');
        if (await completeArenaIfExpired(tournament, io)) {
            return res.status(400).json({ error: 'Arena tournament has ended' });
        }

        const participant = await TournamentParticipant.findOne({
            tournament_id: tournament._id,
            user_id: req.userId
        });
        if (!participant) {
            return res.status(404).json({ error: 'Participant not found' });
        }

        participant.is_paused = !participant.is_paused;
        await participant.save();

        io.to(`tournament_${tournament._id}`).emit('tournament_leaderboard_update', {
            tournament_id: tournament._id
        });

        if (!participant.is_paused) {
            await pairArenaPlayers(tournament._id, io);
        }

        res.json({ success: true, is_paused: participant.is_paused });
    } catch (error) {
        console.error('Toggle pause error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/:tournamentId/complete', auth, async (req, res) => {
    try {
        const tournament = await Tournament.findById(req.params.tournamentId);
        if (!tournament) {
            return res.status(404).json({ error: 'Tournament not found' });
        }
        if (tournament.admin_id.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Only tournament admin can complete tournament' });
        }

        const updated = await Tournament.findOneAndUpdate(
            { _id: tournament._id, status: 'active' },
            { $set: { status: 'completed', completed_at: new Date() } },
            { new: true }
        );
        if (!updated) {
            return res.status(400).json({ error: 'Tournament is not active' });
        }

        req.app.get('io')?.to(`tournament_${updated._id}`).emit('tournament_completed', {
            tournament_id: updated._id
        });

        res.json({ success: true, status: 'completed' });
    } catch (error) {
        console.error('Complete tournament error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:tournamentId/leaderboard', auth, async (req, res) => {
    try {
        const participants = await TournamentParticipant.find({
            tournament_id: req.params.tournamentId
        })
            .populate('user_id', 'username rating avatar')
            .sort({ total_points: -1, wins: -1, draws: -1 });

        const leaderboard = participants.map((p, index) => ({
            rank: index + 1,
            participant_id: p._id,
            user: p.user_id || { username: 'Deleted User', rating: 1200, avatar: '' },
            total_points: p.total_points,
            wins: p.wins,
            draws: p.draws,
            losses: p.losses,
            streak: p.streak || 0,
            is_paused: Boolean(p.is_paused),
            games_played: p.wins + p.draws + p.losses
        }));

        res.json({
            success: true,
            leaderboard
        });

    } catch (error) {
        console.error('Get leaderboard error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
