const { v4: uuidv4 } = require('uuid');
const Tournament = require('../models/Tournament');
const TournamentParticipant = require('../models/TournamentParticipant');
const TournamentMatch = require('../models/TournamentMatch');
const Game = require('../models/Game');

function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

async function getTournamentOpponentMap(tournamentId) {
    const matches = await TournamentMatch.find({
        tournament_id: tournamentId,
        is_bye: false
    }).select('white_participant black_participant');

    const opponentMap = new Map();
    const addEdge = (a, b) => {
        if (!a || !b) return;
        const key = a.toString();
        if (!opponentMap.has(key)) opponentMap.set(key, new Set());
        opponentMap.get(key).add(b.toString());
    };

    for (const match of matches) {
        addEdge(match.white_participant, match.black_participant);
        addEdge(match.black_participant, match.white_participant);
    }
    return opponentMap;
}

async function pairPlayersForRound(tournamentId, roundNumber, io = null) {
    try {
        const tournament = await Tournament.findById(tournamentId);
        if (!tournament) {
            throw new Error('Tournament not found');
        }

        const rawParticipants = await TournamentParticipant.find({ tournament_id: tournamentId })
            .populate('user_id', 'username rating avatar')
            .sort({ total_points: -1, wins: -1 });

        const participants = rawParticipants.filter((p) => Boolean(p.user_id));

        if (participants.length < 2) {
            throw new Error('Not enough participants to create pairings');
        }

        const matches = [];
        const paired = new Set();
        let byeParticipant = null;

        if (participants.length % 2 === 1) {

            for (let i = participants.length - 1; i >= 0; i--) {
                if (!participants[i].has_bye) {
                    byeParticipant = participants[i];
                    break;
                }
            }

            if (!byeParticipant) {
                byeParticipant = participants[participants.length - 1];
            }

            byeParticipant.total_points += 1;
            byeParticipant.has_bye = true;
            await byeParticipant.save();

            const byeMatch = new TournamentMatch({
                tournament_id: tournamentId,
                round_number: roundNumber,
                white_participant: byeParticipant._id,
                black_participant: null,
                is_bye: true,
                status: 'completed',
                result: 'white_win'
            });
            await byeMatch.save();
            matches.push(byeMatch);

            paired.add(byeParticipant._id.toString());
        }

        if (roundNumber === 1) {
            const availableParticipants = participants.filter(p => !paired.has(p._id.toString()));
            const shuffled = shuffleArray(availableParticipants);

            for (let i = 0; i < shuffled.length; i += 2) {
                if (i + 1 < shuffled.length) {
                    const match = await createMatch(
                        tournamentId,
                        roundNumber,
                        shuffled[i],
                        shuffled[i + 1],
                        tournament.time_control,
                        io
                    );
                    matches.push(match);
                }
            }
        } else {
            const unpaired = participants.filter(p => !paired.has(p._id.toString()));
            const opponentMap = await getTournamentOpponentMap(tournamentId);

            while (unpaired.length >= 2) {
                const player1 = unpaired.shift();
                const opponents = opponentMap.get(player1._id.toString()) || new Set();

                let player2Index = unpaired.findIndex(p => !opponents.has(p._id.toString()));
                if (player2Index === -1) {
                    player2Index = 0;
                }

                const [player2] = unpaired.splice(player2Index, 1);
                const match = await createMatch(
                    tournamentId,
                    roundNumber,
                    player1,
                    player2,
                    tournament.time_control,
                    io
                );
                matches.push(match);
            }
        }

        console.log(`✓ Created ${matches.length} pairings for tournament ${tournamentId}, round ${roundNumber}`);
        return matches;

    } catch (error) {
        console.error('Error in pairPlayersForRound:', error);
        throw error;
    }
}

async function createMatch(tournamentId, roundNumber, participant1, participant2, timeControl, io = null) {

    const isPlayer1White = Math.random() < 0.5;
    const whiteParticipant = isPlayer1White ? participant1 : participant2;
    const blackParticipant = isPlayer1White ? participant2 : participant1;

    const game = new Game({
        room_id: uuidv4(),
        white_player: whiteParticipant.user_id._id,
        black_player: blackParticipant.user_id._id,
        time_control: timeControl,
        white_time: timeControl.initial,
        black_time: timeControl.initial,
        status: 'active',
        last_move_time: new Date()
    });
    await game.save();
    io?.scheduleClockTimeout?.(game);

    const tournamentMatch = new TournamentMatch({
        tournament_id: tournamentId,
        round_number: roundNumber,
        game_id: game._id,
        white_participant: whiteParticipant._id,
        black_participant: blackParticipant._id,
        status: 'pending'
    });
    await tournamentMatch.save();

    await tournamentMatch.populate([
        { path: 'game_id', select: 'room_id' },
        { path: 'white_participant', populate: { path: 'user_id', select: 'username rating avatar' } },
        { path: 'black_participant', populate: { path: 'user_id', select: 'username rating avatar' } }
    ]);

    return tournamentMatch;
}

// shortcut: in-memory arena locks and timers, move to Redis/shared queue for multi-instance deployments
const arenaPairingLocks = new Set();
const arenaEndTimers = new Map();

function emitRoundMatchStarts(io, tournamentId, matches) {
    if (!io) return;
    for (const match of matches) {
        if (match.is_bye || !match.game_id) continue;

        const whiteUserId = match.white_participant?.user_id?._id || match.white_participant?.user_id;
        if (whiteUserId) {
            io.to(`user_${whiteUserId}`).emit('match_started', {
                tournament_id: tournamentId,
                room_id: match.game_id.room_id,
                game_id: match.game_id._id,
                role: 'white',
                opponent: match.black_participant?.user_id
            });
        }

        const blackUserId = match.black_participant?.user_id?._id || match.black_participant?.user_id;
        if (blackUserId) {
            io.to(`user_${blackUserId}`).emit('match_started', {
                tournament_id: tournamentId,
                room_id: match.game_id.room_id,
                game_id: match.game_id._id,
                role: 'black',
                opponent: match.white_participant?.user_id
            });
        }
    }
}

async function completeArenaIfExpired(tournament, io) {
    if (
        !tournament ||
        tournament.format !== 'arena' ||
        tournament.status !== 'active' ||
        !tournament.ends_at ||
        Date.now() < new Date(tournament.ends_at).getTime()
    ) {
        return false;
    }

    const key = tournament._id.toString();
    const existingTimer = arenaEndTimers.get(key);
    if (existingTimer) {
        clearTimeout(existingTimer);
        arenaEndTimers.delete(key);
    }

    const updated = await Tournament.findOneAndUpdate(
        { _id: tournament._id, status: 'active' },
        { $set: { status: 'completed', completed_at: new Date() } },
        { new: true }
    );
    if (updated && io) {
        io.to(`tournament_${key}`).emit('tournament_completed', { tournament_id: updated._id });
    }
    return true;
}

function scheduleArenaEnd(io, tournament) {
    if (!tournament?._id) return;
    const key = tournament._id.toString();
    const existing = arenaEndTimers.get(key);
    if (existing) {
        clearTimeout(existing);
        arenaEndTimers.delete(key);
    }
    if (tournament.format !== 'arena' || tournament.status !== 'active' || !tournament.ends_at) {
        return;
    }
    const delayMs = Math.max(0, new Date(tournament.ends_at).getTime() - Date.now()) + 150;
    const timer = setTimeout(() => {
        arenaEndTimers.delete(key);
        completeArenaIfExpired(tournament, io).catch((err) => console.error('Arena auto-end error:', err));
    }, delayMs);
    timer.unref?.();
    arenaEndTimers.set(key, timer);
}

async function pairArenaPlayers(tournamentId, io) {
    const key = tournamentId.toString();
    if (arenaPairingLocks.has(key)) return [];
    arenaPairingLocks.add(key);

    try {
        const tournament = await Tournament.findById(tournamentId);
        if (!tournament || tournament.format !== 'arena' || tournament.status !== 'active') {
            return [];
        }
        if (await completeArenaIfExpired(tournament, io)) {
            return [];
        }

        const activeMatches = await TournamentMatch.find({
            tournament_id: tournament._id,
            status: { $in: ['pending', 'active'] }
        })
            .select('white_participant black_participant')
            .lean();

        const busyIds = new Set();
        for (const m of activeMatches) {
            if (m.white_participant) busyIds.add(m.white_participant.toString());
            if (m.black_participant) busyIds.add(m.black_participant.toString());
        }

        const eligible = await TournamentParticipant.find({
            tournament_id: tournament._id,
            is_paused: { $ne: true }
        })
            .populate('user_id', 'username rating avatar')
            .sort({ total_points: -1, wins: -1 });

        const waiting = eligible.filter((p) => Boolean(p.user_id) && !busyIds.has(p._id.toString()));
        const created = [];

        while (waiting.length >= 2) {
            const p1 = waiting.shift();
            const lastOppId = p1.last_opponent?.toString();
            let idx = lastOppId
                ? waiting.findIndex((p) => p._id.toString() !== lastOppId)
                : 0;
            if (idx === -1) idx = 0;

            const [p2] = waiting.splice(idx, 1);
            const match = await createMatch(tournament._id, 1, p1, p2, tournament.time_control, io);
            created.push(match);
        }

        if (io && created.length > 0) {
            io.to(`tournament_${key}`).emit('tournament_round_started', {
                tournament_id: tournament._id,
                round_number: 1,
                matches: created.map((m) => ({
                    id: m._id,
                    round_number: m.round_number,
                    is_bye: m.is_bye
                }))
            });
            emitRoundMatchStarts(io, tournament._id, created);
        }

        return created;
    } catch (error) {
        console.error('Error in pairArenaPlayers:', error);
        throw error;
    } finally {
        arenaPairingLocks.delete(key);
    }
}

async function updateTournamentStandings(gameId) {
    try {
        const game = await Game.findById(gameId);
        if (!game || game.status !== 'completed') {
            return null;
        }

        const tournamentMatch = await TournamentMatch.findOneAndUpdate(
            { game_id: gameId, status: { $ne: 'completed' } },
            {
                $set: {
                    status: 'completed',
                    result: game.result,
                    completed_at: new Date()
                }
            },
            { new: true }
        ).populate('white_participant black_participant tournament_id');

        if (!tournamentMatch) {
            return null;
        }

        const whiteParticipant = tournamentMatch.white_participant;
        const blackParticipant = tournamentMatch.black_participant;
        const isArena = tournamentMatch.tournament_id?.format === 'arena';

        if (isArena) {
            if (game.result === 'white_win') {
                whiteParticipant.total_points += (whiteParticipant.streak || 0) >= 2 ? 4 : 2;
                whiteParticipant.wins += 1;
                whiteParticipant.streak = (whiteParticipant.streak || 0) + 1;
                blackParticipant.losses += 1;
                blackParticipant.streak = 0;
            } else if (game.result === 'black_win') {
                blackParticipant.total_points += (blackParticipant.streak || 0) >= 2 ? 4 : 2;
                blackParticipant.wins += 1;
                blackParticipant.streak = (blackParticipant.streak || 0) + 1;
                whiteParticipant.losses += 1;
                whiteParticipant.streak = 0;
            } else if (game.result === 'draw') {
                whiteParticipant.total_points += (whiteParticipant.streak || 0) >= 2 ? 2 : 1;
                blackParticipant.total_points += (blackParticipant.streak || 0) >= 2 ? 2 : 1;
                whiteParticipant.draws += 1;
                blackParticipant.draws += 1;
                whiteParticipant.streak = 0;
                blackParticipant.streak = 0;
            }
            whiteParticipant.last_opponent = blackParticipant._id;
            blackParticipant.last_opponent = whiteParticipant._id;
        } else if (game.result === 'white_win') {
            whiteParticipant.total_points += 1;
            whiteParticipant.wins += 1;
            blackParticipant.losses += 1;
        } else if (game.result === 'black_win') {
            blackParticipant.total_points += 1;
            blackParticipant.wins += 1;
            whiteParticipant.losses += 1;
        } else if (game.result === 'draw') {
            whiteParticipant.total_points += 0.5;
            blackParticipant.total_points += 0.5;
            whiteParticipant.draws += 1;
            blackParticipant.draws += 1;
        }

        await Promise.all([whiteParticipant.save(), blackParticipant.save()]);

        console.log(`✓ Updated tournament standings for match ${tournamentMatch._id}`);

        return {
            tournamentId: tournamentMatch.tournament_id._id,
            matchId: tournamentMatch._id,
            format: isArena ? 'arena' : 'swiss',
            endsAt: tournamentMatch.tournament_id?.ends_at || null,
            isRanked: tournamentMatch.tournament_id?.is_ranked !== false,
            whiteParticipant,
            blackParticipant
        };

    } catch (error) {
        console.error('Error updating tournament standings:', error);
        throw error;
    }
}

async function isRoundComplete(tournamentId, roundNumber) {
    const matches = await TournamentMatch.find({
        tournament_id: tournamentId,
        round_number: roundNumber
    });

    return matches.length > 0 && matches.every(match => match.status === 'completed');
}

module.exports = {
    pairPlayersForRound,
    pairArenaPlayers,
    completeArenaIfExpired,
    scheduleArenaEnd,
    emitRoundMatchStarts,
    updateTournamentStandings,
    isRoundComplete
};
