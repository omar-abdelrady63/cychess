import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TournamentCreate from '../../components/TournamentCreate';
import LoginRequiredModal from '../../components/LoginRequiredModal';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../config/api';
import { Trophy, Ticket, ArrowRight, Loader2, AlertCircle } from 'lucide-react';

const Tournaments = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [showTournamentCreate, setShowTournamentCreate] = useState(false);
    const [tournamentInviteCode, setTournamentInviteCode] = useState('');
    const [joiningTournament, setJoiningTournament] = useState(false);
    const [joinError, setJoinError] = useState('');
    const [showLoginModal, setShowLoginModal] = useState(false);

    const handleJoinTournament = async (e) => {
        e?.preventDefault();
        if (user?.isGuest) {
            setShowLoginModal(true);
            return;
        }
        if (!tournamentInviteCode.trim()) {
            setJoinError('Enter a 6-character tournament invite code.');
            return;
        }
        setJoinError('');
        setJoiningTournament(true);
        try {
            const response = await api.post(`/api/tournament/join/${tournamentInviteCode.trim()}`);
            if (response.data.success) {
                const target = response.data.status === 'active'
                    ? `/tournament/${response.data.tournament_id}`
                    : `/tournament/${response.data.tournament_id}/lobby`;
                navigate(target);
            }
        } catch (error) {
            console.error('Join tournament error:', error);
            setJoinError(error.response?.data?.error || 'Could not join tournament.');
        } finally {
            setJoiningTournament(false);
        }
    };

    return (
        <div className="space-y-8 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Tournaments</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Organize a Swiss bracket or timed Arena tournament, or join a lobby by invite code.
                </p>
            </header>

            {showTournamentCreate && (
                <TournamentCreate onClose={() => setShowTournamentCreate(false)} />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                {/* Host card */}
                <section className="card flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                        <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-primary flex items-center justify-center shrink-0">
                                <Trophy size={20} aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-foreground">Host a tournament</h2>
                                <p className="text-sm text-muted-foreground">Swiss rounds or continuous Arena pairings</p>
                            </div>
                        </div>

                        <p className="text-sm text-muted-foreground leading-relaxed">
                            Choose Swiss (1–20 rounds) or Arena (5–240 min clock with win-streak bonuses), set your time control, and share the 6-character code to invite players.
                        </p>

                        <div className="grid grid-cols-3 gap-3 pt-1">
                            <div className="rounded-lg border border-border bg-background p-3">
                                <div className="font-mono font-semibold text-sm text-foreground">Swiss / Arena</div>
                                <div className="text-xs text-muted-foreground mt-0.5">Formats</div>
                            </div>
                            <div className="rounded-lg border border-border bg-background p-3">
                                <div className="font-mono font-semibold text-sm text-foreground tabular-nums">1–20 / 240m</div>
                                <div className="text-xs text-muted-foreground mt-0.5">Scope</div>
                            </div>
                            <div className="rounded-lg border border-border bg-background p-3">
                                <div className="font-mono font-semibold text-sm text-foreground">Live</div>
                                <div className="text-xs text-muted-foreground mt-0.5">Pairings</div>
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            if (user?.isGuest) {
                                setShowLoginModal(true);
                            } else {
                                setShowTournamentCreate(true);
                            }
                        }}
                        className="btn-primary w-full py-3 text-base"
                    >
                        Create tournament
                        <ArrowRight size={18} aria-hidden="true" />
                    </button>
                </section>

                {/* Join card */}
                <section className="card flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                        <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-xl bg-surface-elevated border border-border text-foreground flex items-center justify-center shrink-0">
                                <Ticket size={20} aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-foreground">Join with invite code</h2>
                                <p className="text-sm text-muted-foreground">Enter a 6-character tournament access code</p>
                            </div>
                        </div>

                        {joinError && (
                            <div role="alert" className="alert alert-error mb-0">
                                <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                                <span>{joinError}</span>
                            </div>
                        )}

                        <form id="join-tournament-form" onSubmit={handleJoinTournament} className="space-y-4">
                            <div>
                                <label htmlFor="tournament-invite-code" className="block text-sm font-medium text-foreground mb-2">
                                    Invite code
                                </label>
                                <input
                                    id="tournament-invite-code"
                                    type="text"
                                    placeholder="ABC123"
                                    value={tournamentInviteCode}
                                    onChange={(e) => {
                                        setTournamentInviteCode(e.target.value.toUpperCase());
                                        setJoinError('');
                                    }}
                                    maxLength={6}
                                    className="input-field font-mono text-xl text-center tracking-[0.25em] uppercase"
                                />
                            </div>
                        </form>
                    </div>

                    <button
                        type="submit"
                        form="join-tournament-form"
                        disabled={joiningTournament || !tournamentInviteCode.trim()}
                        className="btn-secondary w-full py-3 text-base"
                    >
                        {joiningTournament ? (
                            <>
                                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                                Joining lobby…
                            </>
                        ) : (
                            <>
                                Join lobby
                                <ArrowRight size={18} aria-hidden="true" />
                            </>
                        )}
                    </button>
                </section>
            </div>

            <LoginRequiredModal
                isOpen={showLoginModal}
                onClose={() => setShowLoginModal(false)}
                message="Sign in to host or join tournaments and appear on live leaderboards."
                actionLabel="Sign in to compete"
            />
        </div>
    );
};

export default Tournaments;
