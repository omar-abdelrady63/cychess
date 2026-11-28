import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../config/api';
import { Trophy, Copy, Check, Crown, Play, Clock, Loader2, AlertCircle } from 'lucide-react';

const TournamentLobby = () => {
    const { tournamentId } = useParams();
    const { user } = useAuth();
    const { socket } = useSocket();
    const navigate = useNavigate();

    const [tournament, setTournament] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');
    const [starting, setStarting] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        fetchTournamentData();
    }, [tournamentId]);

    useEffect(() => {
        if (socket && tournamentId) {
            socket.emit('join_tournament_room', { tournament_id: tournamentId });

            socket.on('tournament_participant_joined', (data) => {
                setParticipants((prev) => [...prev, data.participant]);
            });

            socket.on('tournament_started', () => {
                navigate(`/tournament/${tournamentId}`);
            });

            return () => {
                socket.emit('leave_tournament_room', { tournament_id: tournamentId });
                socket.off('tournament_participant_joined');
                socket.off('tournament_started');
            };
        }
    }, [socket, tournamentId, navigate]);

    const fetchTournamentData = async () => {
        try {
            const response = await api.get(`/api/tournament/${tournamentId}`);
            setTournament(response.data.tournament);
            setParticipants(response.data.participants);

            if (response.data.tournament.status === 'active') {
                navigate(`/tournament/${tournamentId}`);
            }
        } catch (err) {
            console.error('Fetch tournament error:', err);
            setError(err.response?.data?.error || 'Failed to load tournament');
        } finally {
            setLoading(false);
        }
    };

    const handleStartTournament = async () => {
        setStarting(true);
        setActionError('');
        try {
            await api.post(`/api/tournament/${tournamentId}/start`);
        } catch (err) {
            console.error('Start tournament error:', err);
            setActionError(err.response?.data?.error || 'Failed to start tournament');
            setStarting(false);
        }
    };

    const copyInviteLink = async () => {
        const inviteCode = tournament?.invite_link;
        if (!inviteCode) return;
        try {
            await navigator.clipboard.writeText(inviteCode);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Clipboard may be unavailable
        }
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
                <Loader2 size={32} className="animate-spin text-primary" aria-hidden="true" />
                <p className="text-sm">Loading tournament lobby…</p>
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

    const isAdmin = tournament?.admin?.id === user?.id || tournament?.admin?._id === user?.id;

    return (
        <div className="max-w-3xl mx-auto pb-8 space-y-6">
            <div className="card space-y-6">
                <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-primary flex items-center justify-center shrink-0">
                            <Trophy size={20} aria-hidden="true" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-foreground">{tournament?.name}</h1>
                            <p className="text-sm text-muted-foreground">Waiting in lobby to begin</p>
                        </div>
                    </div>
                </header>

                {actionError && (
                    <div role="alert" className="alert alert-error mb-0">
                        <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                        <span>{actionError}</span>
                    </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-border bg-background p-3.5 text-center">
                        <div className="text-xs text-muted-foreground mb-1">
                            {tournament?.format === 'arena' ? 'Duration' : 'Rounds'}
                        </div>
                        <div className="text-xl font-bold font-mono tabular-nums text-foreground">
                            {tournament?.format === 'arena'
                                ? `${tournament?.duration_minutes || 30}m`
                                : tournament?.rounds_count}
                        </div>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3.5 text-center">
                        <div className="text-xs text-muted-foreground mb-1">Time control</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-foreground">
                            {(tournament?.time_control?.initial || 600) / 60}+{tournament?.time_control?.increment || 0}
                        </div>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3.5 text-center">
                        <div className="text-xs text-muted-foreground mb-1">Mode</div>
                        <div className="text-xl font-bold text-foreground">
                            {tournament?.format === 'arena' ? 'Arena' : 'Swiss'} · {tournament?.is_ranked ? 'Ranked' : 'Casual'}
                        </div>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3.5 text-center">
                        <div className="text-xs text-muted-foreground mb-1">Players</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-primary">
                            {participants.length}
                        </div>
                    </div>
                </div>

                <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div>
                        <p className="text-xs font-medium text-primary uppercase tracking-wider">Invite code</p>
                        <p className="text-sm text-muted-foreground">Share this 6-character code with players</p>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="font-mono text-2xl font-bold tracking-[0.25em] text-foreground">
                            {tournament?.invite_link}
                        </span>
                        <button type="button" onClick={copyInviteLink} className="btn-secondary min-h-[38px] px-3 text-xs">
                            {copied ? <Check size={15} aria-hidden="true" className="text-primary" /> : <Copy size={15} aria-hidden="true" />}
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                        </button>
                    </div>
                </div>

                <div className="space-y-3">
                    <h2 className="text-base font-bold text-foreground">
                        Participants ({participants.length})
                    </h2>
                    <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-background">
                        {participants.map((participant, index) => {
                            const isHost =
                                participant.user?._id === tournament?.admin?.id ||
                                participant.user?._id === tournament?.admin?._id;
                            return (
                                <div key={participant.id} className="px-4 py-3 flex items-center gap-3">
                                    <div className="w-7 h-7 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-xs font-bold font-mono tabular-nums text-muted-foreground shrink-0">
                                        {index + 1}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 font-semibold text-sm text-foreground truncate">
                                            <span>{participant.user?.username}</span>
                                            {isHost && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--accent-soft)] text-primary border border-[var(--accent-border)]">
                                                    <Crown size={11} aria-hidden="true" />
                                                    Host
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-muted-foreground font-mono tabular-nums">
                                            Elo {participant.user?.rating || 1200}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {isAdmin ? (
                    <div className="space-y-2 pt-2">
                        <button
                            type="button"
                            onClick={handleStartTournament}
                            className="btn-primary w-full py-3 text-base"
                            disabled={participants.length < 2 || starting}
                        >
                            {starting ? (
                                <>
                                    <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                                    Starting tournament…
                                </>
                            ) : (
                                <>
                                    <Play size={18} aria-hidden="true" />
                                    Start tournament
                                </>
                            )}
                        </button>
                        {participants.length < 2 && (
                            <p className="text-xs text-muted-foreground text-center">
                                Need at least 2 participants to start round 1.
                            </p>
                        )}
                    </div>
                ) : (
                    <div className="rounded-xl border border-border bg-background p-4 flex items-center justify-center gap-2.5 text-sm text-muted-foreground">
                        <Clock size={17} className="text-primary" aria-hidden="true" />
                        <span>Waiting for the tournament host to start round 1…</span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default TournamentLobby;
