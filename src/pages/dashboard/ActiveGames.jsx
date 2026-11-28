import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import LoginRequiredModal from '../../components/LoginRequiredModal';
import { api } from '../../config/api';
import { Trophy, Users, Play, Link as LinkIcon, Shuffle, ChevronDown, Loader2, AlertCircle } from 'lucide-react';

const TIME_OPTIONS = [
    { value: 1, label: '1 min', sub: 'Bullet' },
    { value: 3, label: '3 min', sub: 'Blitz' },
    { value: 5, label: '5 min', sub: 'Blitz' },
    { value: 10, label: '10 min', sub: 'Rapid' },
    { value: 30, label: '30 min', sub: 'Classical' },
    { value: 60, label: '60 min', sub: 'Classical' }
];

const ActiveGames = () => {
    const { user } = useAuth();
    const { socket } = useSocket();
    const { renderPiece } = useTheme();
    const navigate = useNavigate();

    const [timeControl, setTimeControl] = useState(10);
    const [preferredColor, setPreferredColor] = useState('white');
    const [loading, setLoading] = useState(false);
    const [showLoginModal, setShowLoginModal] = useState(false);
    const [actionError, setActionError] = useState('');

    const [matchmakingTimeControl, setMatchmakingTimeControl] = useState(10);
    const [isSearching, setIsSearching] = useState(false);
    const isSearchingRef = useRef(false);
    const [searchDuration, setSearchDuration] = useState(0);
    const [currentRatingRange, setCurrentRatingRange] = useState({ min: 0, max: 0 });

    useEffect(() => {
        isSearchingRef.current = isSearching;
    }, [isSearching]);

    useEffect(() => {
        return () => {
            if (isSearchingRef.current && socket) {
                socket.emit('leave_matchmaking_queue');
            }
        };
    }, [socket]);

    useEffect(() => {
        if (!socket) return;
        socket.on('queue_joined', () => {});
        socket.on('match_found', (data) => {
            setIsSearching(false);
            navigate(`/game/${data.room_id}`);
        });
        socket.on('match_cancelled', (data) => {
            setIsSearching(false);
            setActionError(data.message || 'No players found in queue');
        });
        socket.on('rating_range_update', (data) => {
            setCurrentRatingRange({ min: data.minRating, max: data.maxRating });
        });
        socket.on('queue_left', () => setIsSearching(false));

        return () => {
            socket.off('queue_joined');
            socket.off('match_found');
            socket.off('match_cancelled');
            socket.off('rating_range_update');
            socket.off('queue_left');
        };
    }, [socket, navigate]);

    useEffect(() => {
        let interval;
        if (isSearching) {
            setSearchDuration(0);
            interval = setInterval(() => setSearchDuration((prev) => prev + 1), 1000);
        }
        return () => clearInterval(interval);
    }, [isSearching]);

    const handleCreateGame = async () => {
        if (user?.isGuest) {
            setShowLoginModal(true);
            return;
        }
        setActionError('');
        setLoading(true);
        try {
            const response = await api.post('/api/game/create', {
                time_control: timeControl,
                preferred_color: preferredColor
            });
            navigator.clipboard?.writeText(`${window.location.origin}/game/${response.data.room_id}`).catch(() => {});
            navigate(`/game/${response.data.room_id}`);
        } catch (error) {
            console.error('Error creating game:', error);
            setActionError(error.response?.data?.error || 'Could not create game room.');
        } finally {
            setLoading(false);
        }
    };

    const handleFindGame = () => {
        if (user?.isGuest) {
            setShowLoginModal(true);
            return;
        }
        if (!socket) {
            setActionError('Not connected to game server. Check your connection and retry.');
            return;
        }
        setActionError('');
        const baseRating = Number.isFinite(user?.rating) ? user.rating : 1200;
        setIsSearching(true);
        setCurrentRatingRange({ min: baseRating - 50, max: baseRating + 50 });
        socket.emit('join_matchmaking_queue', { timeControl: matchmakingTimeControl });
    };

    const handleCancelSearch = () => {
        if (socket) socket.emit('leave_matchmaking_queue');
        setIsSearching(false);
        setSearchDuration(0);
    };

    return (
        <div className="space-y-8 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Play Online</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Queue for a rated match or create a private invite link for a friend.
                </p>
            </header>

            {actionError && (
                <div role="alert" className="alert alert-error mb-0">
                    <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                    <span>{actionError}</span>
                </div>
            )}

            <LoginRequiredModal
                isOpen={showLoginModal}
                onClose={() => setShowLoginModal(false)}
                message="Create an account to play online, track your rating, and review match history."
                actionLabel="Sign in to play"
            />

            {isSearching && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="searching-title">
                    <div className="modal-content modal-centered space-y-6">
                        <div className="flex items-center justify-center gap-2.5">
                            <Loader2 size={22} className="animate-spin text-primary" aria-hidden="true" />
                            <h2 id="searching-title" className="text-xl font-bold text-foreground">
                                Finding opponent
                            </h2>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-left">
                            <div className="rounded-lg border border-border bg-background p-3.5">
                                <span className="text-xs text-muted-foreground block mb-0.5">Time control</span>
                                <span className="text-lg font-bold font-mono tabular-nums text-foreground">
                                    {matchmakingTimeControl} min
                                </span>
                            </div>
                            <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3.5">
                                <span className="text-xs text-primary block mb-0.5">Rating window</span>
                                <span className="text-lg font-bold font-mono tabular-nums text-foreground">
                                    {currentRatingRange.min !== 0
                                        ? `${Math.round(currentRatingRange.min)}–${Math.round(currentRatingRange.max)}`
                                        : 'Any'}
                                </span>
                            </div>
                        </div>

                        <div className="text-4xl font-mono font-bold text-foreground tabular-nums">
                            {Math.floor(searchDuration / 60)}:{(searchDuration % 60).toString().padStart(2, '0')}
                        </div>

                        <button type="button" onClick={handleCancelSearch} className="btn-outline w-full hover:text-destructive">
                            Cancel search
                        </button>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
                {/* Ranked Match */}
                <section className="card flex flex-col justify-between gap-6">
                    <div className="space-y-6">
                        <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-primary flex items-center justify-center shrink-0">
                                <Trophy size={20} aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-foreground">Ranked match</h2>
                                <p className="text-sm text-muted-foreground">Matched automatically by rating</p>
                            </div>
                        </div>

                        <div className="space-y-2.5">
                            <span className="block text-sm font-medium text-foreground">Time control</span>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                {TIME_OPTIONS.map((opt) => {
                                    const active = matchmakingTimeControl === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setMatchmakingTimeControl(opt.value)}
                                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                                                active
                                                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-foreground'
                                                    : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-surface-elevated'
                                            }`}
                                        >
                                            <div className="text-base font-bold font-mono tabular-nums">{opt.label}</div>
                                            <div className={`text-xs mt-0.5 ${active ? 'text-primary font-medium' : 'text-muted-foreground'}`}>
                                                {opt.sub}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleFindGame}
                        disabled={isSearching}
                        className="btn-primary w-full py-3 text-base"
                    >
                        {isSearching ? (
                            <>
                                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                                Searching…
                            </>
                        ) : (
                            <>
                                <Play size={18} aria-hidden="true" />
                                Find ranked match
                            </>
                        )}
                    </button>
                </section>

                {/* Casual Game */}
                <section className="card flex flex-col justify-between gap-6">
                    <div className="space-y-6">
                        <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-xl bg-surface-elevated border border-border text-foreground flex items-center justify-center shrink-0">
                                <Users size={20} aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-foreground">Casual game</h2>
                                <p className="text-sm text-muted-foreground">Create an invite link for a friend</p>
                            </div>
                        </div>

                        <div className="space-y-5">
                            <div>
                                <label htmlFor="casual-time-control" className="block text-sm font-medium text-foreground mb-2">
                                    Time control
                                </label>
                                <div className="relative">
                                    <select
                                        id="casual-time-control"
                                        value={timeControl}
                                        onChange={(e) => setTimeControl(Number(e.target.value))}
                                        className="input-field pr-10 appearance-none cursor-pointer font-medium"
                                    >
                                        {TIME_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label} ({opt.sub})
                                            </option>
                                        ))}
                                    </select>
                                    <ChevronDown size={16} aria-hidden="true" className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                                </div>
                            </div>

                            <div>
                                <span className="block text-sm font-medium text-foreground mb-2">Your color</span>
                                <div className="grid grid-cols-3 gap-2.5">
                                    {[
                                        { id: 'white', label: 'White', piece: 'wK' },
                                        { id: 'random', label: 'Random', icon: Shuffle },
                                        { id: 'black', label: 'Black', piece: 'bK' }
                                    ].map((opt) => {
                                        const active = preferredColor === opt.id;
                                        const Icon = opt.icon;
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                aria-pressed={active}
                                                onClick={() => setPreferredColor(opt.id)}
                                                className={`py-3 px-2 rounded-xl border transition-colors flex flex-col items-center gap-1.5 cursor-pointer ${
                                                    active
                                                        ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-foreground'
                                                        : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-surface-elevated'
                                                }`}
                                            >
                                                {opt.id === 'white' && (
                                                    <span className="w-7 h-7 rounded-full bg-[#F8FAFC] border border-border flex items-center justify-center" aria-hidden="true">
                                                        {renderPiece(opt.piece, 20)}
                                                    </span>
                                                )}
                                                {opt.id === 'black' && (
                                                    <span className="w-7 h-7 rounded-full bg-[#1E252C] border border-border flex items-center justify-center" aria-hidden="true">
                                                        {renderPiece(opt.piece, 20)}
                                                    </span>
                                                )}
                                                {Icon && (
                                                    <span className="w-7 h-7 rounded-full bg-surface-elevated border border-border flex items-center justify-center">
                                                        <Icon size={15} aria-hidden="true" />
                                                    </span>
                                                )}
                                                <span className="text-xs font-semibold">{opt.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleCreateGame}
                        disabled={loading}
                        className="btn-secondary w-full py-3 text-base"
                    >
                        {loading ? (
                            <>
                                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                                Creating room…
                            </>
                        ) : (
                            <>
                                <LinkIcon size={18} aria-hidden="true" />
                                Create invite link
                            </>
                        )}
                    </button>
                </section>
            </div>
        </div>
    );
};

export default ActiveGames;
