import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import TournamentLeaderboard from '../components/TournamentLeaderboard';
import { api } from '../config/api';
import {
    Trophy,
    Clock,
    Users,
    Flag,
    Eye,
    Swords,
    Forward,
    Pause,
    Play,
    CheckCircle2,
    Loader2,
    AlertCircle,
    LayoutGrid
} from 'lucide-react';

function formatCountdown(endsAt, nowMs) {
    const remainingSec = Math.max(0, Math.floor((new Date(endsAt).getTime() - nowMs) / 1000));
    const hrs = Math.floor(remainingSec / 3600);
    const mins = Math.floor((remainingSec % 3600) / 60);
    const secs = remainingSec % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

const TournamentDashboard = () => {
    const { tournamentId } = useParams();
    const { user } = useAuth();
    const { socket } = useSocket();
    const { renderPiece } = useTheme();
    const navigate = useNavigate();

    const [tournament, setTournament] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [currentMatches, setCurrentMatches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');
    const [advancing, setAdvancing] = useState(false);
    const [togglingPause, setTogglingPause] = useState(false);
    const [nowMs, setNowMs] = useState(Date.now());

    useEffect(() => {
        fetchTournamentData();
    }, [tournamentId]);

    useEffect(() => {
        if (tournament?.format !== 'arena' || tournament?.status !== 'active' || !tournament?.ends_at) return;
        setNowMs(Date.now());
        const interval = setInterval(() => {
            const nextNow = Date.now();
            setNowMs(nextNow);
            if (nextNow >= new Date(tournament.ends_at).getTime()) {
                fetchTournamentData();
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [tournament?.format, tournament?.status, tournament?.ends_at]);

    useEffect(() => {
        if (socket && tournamentId) {
            socket.emit('join_tournament_room', { tournament_id: tournamentId });

            socket.on('tournament_round_started', () => fetchTournamentData());
            socket.on('tournament_started', () => fetchTournamentData());
            socket.on('tournament_match_completed', () => fetchTournamentData());
            socket.on('tournament_leaderboard_update', () => fetchLeaderboard());
            socket.on('tournament_completed', () => fetchTournamentData());

            socket.on('match_started', (data) => {
                if (data.tournament_id === tournamentId) {
                    navigate(`/game/${data.room_id}?tournamentId=${tournamentId}`);
                }
            });

            return () => {
                socket.emit('leave_tournament_room', { tournament_id: tournamentId });
                socket.off('tournament_round_started');
                socket.off('tournament_started');
                socket.off('tournament_match_completed');
                socket.off('tournament_leaderboard_update');
                socket.off('tournament_completed');
                socket.off('match_started');
            };
        }
    }, [socket, tournamentId, navigate]);

    const fetchTournamentData = async () => {
        try {
            const response = await api.get(`/api/tournament/${tournamentId}`);
            setTournament(response.data.tournament);
            setParticipants(response.data.participants);
            setCurrentMatches(response.data.current_matches);

            const currentUserId = user?.id || user?._id;
            const userMatch = response.data.current_matches.find((match) => {
                if (match.status !== 'pending' && match.status !== 'active') return false;
                const whitePlayerId = match.white_participant?.user_id?._id || match.white_participant?.user_id;
                const blackPlayerId = match.black_participant?.user_id?._id || match.black_participant?.user_id;
                return whitePlayerId === currentUserId || blackPlayerId === currentUserId;
            });

            if (userMatch && userMatch.room_id && response.data.tournament.status === 'active') {
                setTimeout(() => {
                    navigate(`/game/${userMatch.room_id}?tournamentId=${tournamentId}`);
                }, 500);
            }
        } catch (err) {
            console.error('Fetch tournament error:', err);
            setError(err.response?.data?.error || 'Failed to load tournament');
        } finally {
            setLoading(false);
        }
    };

    const fetchLeaderboard = async () => {
        try {
            const response = await api.get(`/api/tournament/${tournamentId}/leaderboard`);
            setParticipants(
                response.data.leaderboard.map((item) => ({
                    id: item.participant_id,
                    user: item.user,
                    total_points: item.total_points,
                    wins: item.wins,
                    draws: item.draws,
                    losses: item.losses,
                    streak: item.streak || 0,
                    is_paused: Boolean(item.is_paused)
                }))
            );
        } catch (err) {
            console.error('Fetch leaderboard error:', err);
        }
    };

    const handleNextRound = async () => {
        setAdvancing(true);
        setActionError('');
        try {
            await api.post(`/api/tournament/${tournamentId}/next-round`);
        } catch (err) {
            console.error('Next round error:', err);
            setActionError(err.response?.data?.error || 'Failed to advance to next round');
        } finally {
            setAdvancing(false);
        }
    };

    const handleCompleteArena = async () => {
        setAdvancing(true);
        setActionError('');
        try {
            await api.post(`/api/tournament/${tournamentId}/complete`);
            await fetchTournamentData();
        } catch (err) {
            console.error('Complete tournament error:', err);
            setActionError(err.response?.data?.error || 'Failed to complete tournament');
        } finally {
            setAdvancing(false);
        }
    };

    const handleTogglePause = async () => {
        setTogglingPause(true);
        setActionError('');
        try {
            await api.post(`/api/tournament/${tournamentId}/toggle-pause`);
            await fetchLeaderboard();
        } catch (err) {
            console.error('Toggle pause error:', err);
            setActionError(err.response?.data?.error || 'Failed to toggle pause');
        } finally {
            setTogglingPause(false);
        }
    };

    const handleSpectateMatch = (roomId) => {
        navigate(`/game/${roomId}?spectate=true&tournamentId=${tournamentId}`);
    };

    const handlePlayMatch = (roomId) => {
        navigate(`/game/${roomId}?tournamentId=${tournamentId}`);
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
                <Loader2 size={32} className="animate-spin text-primary" aria-hidden="true" />
                <p className="text-sm">Loading tournament…</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="max-w-md mx-auto py-16 text-center space-y-4">
                <div role="alert" className="alert alert-error justify-center">
                    <AlertCircle size={18} aria-hidden="true" />
                    <span>{error}</span>
                </div>
                <button type="button" onClick={() => navigate('/dashboard')} className="btn-primary">
                    Back to Play Online
                </button>
            </div>
        );
    }

    const currentUserId = user?.id || user?._id;
    const isAdmin = tournament?.admin?.id === currentUserId || tournament?.admin?._id === currentUserId;
    const isArena = tournament?.format === 'arena';
    const allMatchesComplete = currentMatches.every((m) => m.status === 'completed');
    const isCompleted = tournament?.status === 'completed';
    const myParticipant = participants.find(
        (p) => p.user?.id === currentUserId || p.user?._id === currentUserId
    );

    return (
        <div className="space-y-6 pb-8">
            <header className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="page-title flex items-center gap-2.5">
                        <Trophy size={26} className="text-primary shrink-0" aria-hidden="true" />
                        <span>{tournament?.name}</span>
                    </h1>

                    {isArena && !isCompleted && tournament?.ends_at && (
                        <div className="px-3.5 py-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-primary font-mono font-bold tabular-nums text-lg inline-flex items-center gap-2">
                            <Clock size={16} aria-hidden="true" />
                            <span>{formatCountdown(tournament.ends_at, nowMs)}</span>
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <LayoutGrid size={15} aria-hidden="true" />
                        {isArena
                            ? `Arena (${tournament?.duration_minutes || 30}m)`
                            : `Round ${tournament?.current_round} of ${tournament?.rounds_count}`}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Clock size={15} aria-hidden="true" />
                        {(tournament?.time_control?.initial || 600) / 60}+{tournament?.time_control?.increment || 0}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Users size={15} aria-hidden="true" />
                        {participants.length} players
                    </span>
                    {isCompleted && (
                        <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-semibold">
                            <Flag size={15} aria-hidden="true" />
                            Completed
                        </span>
                    )}
                </div>
            </header>

            {actionError && (
                <div role="alert" className="alert alert-error mb-0">
                    <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                    <span>{actionError}</span>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-6">
                    {isArena && !isCompleted && myParticipant && (
                        <section className="card flex flex-wrap items-center justify-between gap-3">
                            <div className="text-sm">
                                <span className="font-semibold text-foreground">
                                    {myParticipant.is_paused ? 'Pairing paused' : 'Waiting / paired automatically'}
                                </span>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Win = 2 pts · Draw = 1 pt · 2+ win streak = 2x points
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={handleTogglePause}
                                disabled={togglingPause}
                                className={myParticipant.is_paused ? 'btn-primary' : 'btn-outline'}
                            >
                                {myParticipant.is_paused ? (
                                    <>
                                        <Play size={15} aria-hidden="true" />
                                        Resume pairing
                                    </>
                                ) : (
                                    <>
                                        <Pause size={15} aria-hidden="true" />
                                        Pause pairing
                                    </>
                                )}
                            </button>
                        </section>
                    )}

                    <section className="card space-y-4">
                        <h2 className="text-lg font-bold text-foreground">
                            {isCompleted
                                ? 'Final results'
                                : isArena
                                    ? 'Live & recent games'
                                    : `Round ${tournament?.current_round} pairings`}
                        </h2>

                        {currentMatches.length === 0 ? (
                            <p className="text-center py-8 text-sm text-muted-foreground">
                                {isArena ? 'Waiting for available players to pair…' : 'No matches in this round'}
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {currentMatches.map((match) => {
                                    const whitePlayer = match.white_participant?.user_id;
                                    const blackPlayer = match.black_participant?.user_id;
                                    const isUserMatch =
                                        whitePlayer?.id === currentUserId ||
                                        whitePlayer?._id === currentUserId ||
                                        blackPlayer?.id === currentUserId ||
                                        blackPlayer?._id === currentUserId;

                                    return (
                                        <div
                                            key={match.id}
                                            className={`rounded-xl p-4 border transition-colors ${
                                                isUserMatch
                                                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                                                    : 'bg-background border-border'
                                            }`}
                                        >
                                            {match.is_bye ? (
                                                <div className="text-center text-sm text-muted-foreground py-1">
                                                    <strong className="text-foreground">{whitePlayer?.username}</strong> received a bye (+1 point)
                                                </div>
                                            ) : (
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                                            <span className="w-6 h-6 rounded-full bg-[#F8FAFC] border border-border flex items-center justify-center shrink-0" aria-hidden="true">
                                                                {renderPiece('wK', 18)}
                                                            </span>
                                                            <span className="font-semibold text-sm text-foreground truncate">
                                                                {whitePlayer?.username}
                                                            </span>
                                                        </div>
                                                        <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">VS</span>
                                                        <div className="flex items-center justify-end gap-2 min-w-0 flex-1">
                                                            <span className="font-semibold text-sm text-foreground truncate text-right">
                                                                {blackPlayer?.username}
                                                            </span>
                                                            <span className="w-6 h-6 rounded-full bg-[#1E252C] border border-border flex items-center justify-center shrink-0" aria-hidden="true">
                                                                {renderPiece('bK', 18)}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
                                                        <div className="text-xs font-medium">
                                                            {match.status === 'completed' ? (
                                                                <span className="inline-flex items-center gap-1.5 text-[var(--success)]">
                                                                    <CheckCircle2 size={14} aria-hidden="true" />
                                                                    {match.result === 'white_win'
                                                                        ? 'White won'
                                                                        : match.result === 'black_win'
                                                                            ? 'Black won'
                                                                            : 'Draw'}
                                                                </span>
                                                            ) : match.status === 'active' ? (
                                                                <span className="inline-flex items-center gap-1.5 text-primary">
                                                                    <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
                                                                    In progress
                                                                </span>
                                                            ) : (
                                                                <span className="text-muted-foreground">Pending</span>
                                                            )}
                                                        </div>

                                                        {match.room_id && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    isUserMatch
                                                                        ? handlePlayMatch(match.room_id)
                                                                        : handleSpectateMatch(match.room_id)
                                                                }
                                                                className="btn-outline min-h-[34px] px-3 py-1 text-xs"
                                                            >
                                                                {isUserMatch ? <Swords size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                                                                <span>{isUserMatch ? 'Play' : 'Spectate'}</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {isAdmin && !isCompleted && (
                        <section className="card space-y-3">
                            <h3 className="text-base font-bold text-foreground">Host controls</h3>
                            {isArena ? (
                                <button
                                    type="button"
                                    onClick={handleCompleteArena}
                                    className="btn-danger w-full"
                                    disabled={advancing}
                                >
                                    <Flag size={17} aria-hidden="true" />
                                    {advancing ? 'Ending Arena…' : 'End Arena early'}
                                </button>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        onClick={handleNextRound}
                                        className="btn-primary w-full"
                                        disabled={!allMatchesComplete || advancing}
                                    >
                                        {advancing ? (
                                            <>
                                                <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                                                Advancing…
                                            </>
                                        ) : tournament?.current_round >= tournament?.rounds_count ? (
                                            <>
                                                <Flag size={17} aria-hidden="true" />
                                                Complete tournament
                                            </>
                                        ) : (
                                            <>
                                                <Forward size={17} aria-hidden="true" />
                                                Start next round
                                            </>
                                        )}
                                    </button>
                                    {!allMatchesComplete && (
                                        <p className="text-xs text-muted-foreground text-center">
                                            All matches in the current round must finish before advancing.
                                        </p>
                                    )}
                                </>
                            )}
                        </section>
                    )}
                </div>

                <aside className="lg:col-span-4 card lg:sticky lg:top-6 max-h-[calc(100vh-8rem)] overflow-hidden flex flex-col">
                    <TournamentLeaderboard participants={participants} currentUserId={currentUserId} />
                </aside>
            </div>
        </div>
    );
};

export default TournamentDashboard;
