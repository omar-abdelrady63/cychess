import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../config/api';
import { Trophy, X, Plus, Loader2, AlertCircle } from 'lucide-react';

const TournamentCreate = ({ onClose }) => {
    const navigate = useNavigate();
    const [formData, setFormData] = useState({
        name: '',
        format: 'swiss',
        rounds_count: 3,
        duration_minutes: 30,
        time_control: 10,
        increment: 0,
        is_ranked: true
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        try {
            const response = await api.post('/api/tournament/create', formData);
            if (response.data.success) {
                navigate(`/tournament/${response.data.tournament.id}/lobby`);
            }
        } catch (err) {
            console.error('Create tournament error:', err);
            setError(err.response?.data?.error || 'Failed to create tournament');
        } finally {
            setLoading(false);
        }
    };

    const isArena = formData.format === 'arena';

    return (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="create-tournament-title" onClick={onClose}>
            <div className="modal-content max-w-[500px] max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-6 border-b border-border pb-4">
                    <h2 id="create-tournament-title" className="text-xl font-bold text-foreground flex items-center gap-2">
                        <Trophy size={20} className="text-primary" aria-hidden="true" />
                        Create tournament
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close modal"
                        className="w-9 h-9 rounded-lg border border-border hover:bg-surface-elevated text-muted-foreground hover:text-foreground inline-flex items-center justify-center transition-colors"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                {error && (
                    <div role="alert" className="alert alert-error">
                        <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                        <span>{error}</span>
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label>Format</label>
                        <div className="grid grid-cols-2 gap-2.5">
                            {[
                                { id: 'swiss', label: 'Swiss' },
                                { id: 'arena', label: 'Arena' }
                            ].map((opt) => {
                                const active = formData.format === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => setFormData({ ...formData, format: opt.id })}
                                        className={`min-h-[42px] px-4 rounded-lg border text-sm font-semibold transition-colors ${
                                            active
                                                ? 'border-primary bg-[var(--accent-soft)] text-primary'
                                                : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-surface-elevated'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                        {isArena && (
                            <small>
                                Continuous pairings inside a fixed clock. Win = 2 pts, Draw = 1 pt, 2+ win streak doubles points.
                            </small>
                        )}
                    </div>

                    <div className="form-group">
                        <label htmlFor="tournament-name">Tournament name</label>
                        <input
                            id="tournament-name"
                            type="text"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder={isArena ? 'e.g. Midnight Blitz Arena' : 'e.g. Friday Night Blitz'}
                            required
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {isArena ? (
                            <div className="form-group">
                                <label htmlFor="tournament-duration">Arena duration</label>
                                <select
                                    id="tournament-duration"
                                    value={formData.duration_minutes}
                                    onChange={(e) => setFormData({ ...formData, duration_minutes: parseInt(e.target.value, 10) })}
                                >
                                    {[15, 30, 45, 60, 90, 120].map((mins) => (
                                        <option key={mins} value={mins}>
                                            {mins} minutes
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ) : (
                            <div className="form-group">
                                <label htmlFor="tournament-rounds">Rounds</label>
                                <select
                                    id="tournament-rounds"
                                    value={formData.rounds_count}
                                    onChange={(e) => setFormData({ ...formData, rounds_count: parseInt(e.target.value, 10) })}
                                >
                                    {[...Array(20)].map((_, i) => (
                                        <option key={i + 1} value={i + 1}>
                                            {i + 1} round{i !== 0 ? 's' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="form-group">
                            <label htmlFor="tournament-clock">Time control</label>
                            <select
                                id="tournament-clock"
                                value={formData.time_control}
                                onChange={(e) => setFormData({ ...formData, time_control: parseInt(e.target.value, 10) })}
                            >
                                <option value={1}>1 min (Bullet)</option>
                                <option value={3}>3 min (Blitz)</option>
                                <option value={5}>5 min (Blitz)</option>
                                <option value={10}>10 min (Rapid)</option>
                                <option value={15}>15 min (Rapid)</option>
                                <option value={30}>30 min (Classical)</option>
                                <option value={60}>60 min (Classical)</option>
                            </select>
                        </div>
                    </div>

                    <div className="form-group">
                        <label htmlFor="tournament-increment">Increment</label>
                        <select
                            id="tournament-increment"
                            value={formData.increment}
                            onChange={(e) => setFormData({ ...formData, increment: parseInt(e.target.value, 10) })}
                        >
                            <option value={0}>No increment</option>
                            <option value={1}>+1 s</option>
                            <option value={2}>+2 s</option>
                            <option value={3}>+3 s</option>
                            <option value={5}>+5 s</option>
                            <option value={10}>+10 s</option>
                        </select>
                    </div>

                    <label htmlFor="tournament-ranked" className="flex items-center gap-2.5 text-sm font-medium text-foreground cursor-pointer mb-6 select-none">
                        <input
                            id="tournament-ranked"
                            type="checkbox"
                            checked={formData.is_ranked}
                            onChange={(e) => setFormData({ ...formData, is_ranked: e.target.checked })}
                            className="w-4 h-4 rounded border-border accent-[var(--primary)]"
                        />
                        <span>Ranked tournament (updates Elo ratings)</span>
                    </label>

                    <button type="submit" className="btn-primary w-full" disabled={loading}>
                        {loading ? (
                            <>
                                <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                                Creating…
                            </>
                        ) : (
                            <>
                                <Plus size={17} aria-hidden="true" />
                                Create tournament
                            </>
                        )}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default TournamentCreate;
