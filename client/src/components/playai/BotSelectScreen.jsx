import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import CloneBotModal from '../CloneBotModal';
import BotStyleModal from '../BotStyleModal';
import { API_URL, authHeaders, userHandle } from '../../config/api';
import { LEVELS, botToLevel } from '../../config/aiBots';
import {
    Bot,
    Dna,
    Plus,
    Play,
    Star,
    Loader2,
    AlertTriangle,
    Shuffle,
    CheckCircle2,
    PlugZap
} from 'lucide-react';

const BotSelectScreen = ({
    selectedLevel,
    onSelectLevel,
    playerColor,
    onSelectColor,
    engineReady,
    engineError,
    onStartGame
}) => {
    const { user } = useAuth();
    const { renderPiece } = useTheme();
    const [searchParams, setSearchParams] = useSearchParams();

    const [customBots, setCustomBots] = useState([]);
    const [aiServiceOnline, setAiServiceOnline] = useState(true);
    const [botsLoading, setBotsLoading] = useState(true);
    const [showCloneModal, setShowCloneModal] = useState(false);
    const [cloneInitialUser, setCloneInitialUser] = useState('');
    const [inspectBot, setInspectBot] = useState(null);

    const fetchCustomBots = useCallback(async (silent = false) => {
        if (!silent) setBotsLoading(true);
        try {
            const resp = await fetch(`${API_URL}/api/bots`, { headers: authHeaders() });
            if (resp.ok) {
                const data = await resp.json();
                setCustomBots(data.bots || []);
                setAiServiceOnline(data.ai_service_online ?? true);
            }
        } catch {
            setAiServiceOnline(false);
        } finally {
            if (!silent) setBotsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchCustomBots();
    }, [fetchCustomBots]);

    const hasTrainingBot = customBots.some((b) => b.status === 'training');

    useEffect(() => {
        if (!hasTrainingBot) return;
        const timer = setInterval(() => fetchCustomBots(true), 2500);
        return () => clearInterval(timer);
    }, [hasTrainingBot, fetchCustomBots]);

    useEffect(() => {
        const qBotId = searchParams.get('botId');
        const qCloneUser = searchParams.get('cloneUser');

        if (qCloneUser) {
            setCloneInitialUser(qCloneUser);
            setShowCloneModal(true);
            setSearchParams({}, { replace: true });
            return;
        }

        if (qBotId && !botsLoading) {
            const existing = customBots.find((b) => b._id === qBotId && b.status === 'ready');
            if (existing) {
                onSelectLevel(botToLevel(existing));
                setSearchParams({}, { replace: true });
            } else {
                const token = localStorage.getItem('token');
                const headers = token ? { Authorization: `Bearer ${token}` } : {};
                fetch(`${API_URL}/api/bots/${qBotId}`, { headers })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((data) => {
                        if (data?.bot && data.bot.status === 'ready') {
                            onSelectLevel(botToLevel(data.bot));
                        }
                    })
                    .catch(() => {})
                    .finally(() => setSearchParams({}, { replace: true }));
            }
        }
    }, [searchParams, botsLoading, customBots, setSearchParams, onSelectLevel]);

    const handleRetrainBot = async (bot) => {
        const resp = await fetch(`${API_URL}/api/bots/${bot._id}/retrain`, { method: 'POST', headers: authHeaders() });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            throw new Error(err.error || 'Could not retrain bot');
        }
        await fetchCustomBots();
    };

    const handleDeleteBot = async (bot) => {
        const resp = await fetch(`${API_URL}/api/bots/${bot._id}`, { method: 'DELETE', headers: authHeaders() });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            throw new Error(err.error || 'Could not delete bot');
        }
        if (selectedLevel?.botId === bot._id) {
            onSelectLevel(null);
        }
        await fetchCustomBots();
    };

    const myExistingBot =
        user && !user.isGuest
            ? customBots.find((b) => b.sources?.cychess_username?.toLowerCase() === user.username?.toLowerCase())
            : null;

    return (
        <div className="playai-select-screen">
            <header className="playai-header">
                <h1 className="playai-title">Play vs AI</h1>
                <p className="playai-subtitle">
                    Challenge built-in Stockfish personalities or clone any player from CyChess, Lichess, Chess.com, or PGN.
                </p>
            </header>

            {engineError && (
                <div className="playai-engine-error">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>Browser Stockfish failed to load: {engineError} (Player Clones still work)</span>
                </div>
            )}

            {!engineReady && !engineError && (
                <div className="playai-engine-loading">
                    <Loader2 size={16} className="animate-spin text-primary" aria-hidden="true" />
                    <span>Loading browser Stockfish engine…</span>
                </div>
            )}

            {/* Player Clones Section */}
            <section className="playai-clones-section">
                <div className="playai-section-bar">
                    <div>
                        <h2 className="playai-section-title">
                            <Dna size={18} aria-hidden="true" />
                            Personalized player clones
                        </h2>
                        <p className="playai-section-sub">
                            Trained on real games with Stockfish style profiling and a Maia-2 neural adapter.
                        </p>
                    </div>
                    <div className="playai-section-actions">
                        {user && !user.isGuest && !myExistingBot && (
                            <button
                                type="button"
                                className="btn-outline"
                                onClick={() => {
                                    setCloneInitialUser(userHandle(user));
                                    setShowCloneModal(true);
                                }}
                            >
                                <Bot size={16} aria-hidden="true" />
                                Clone my style
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn-primary"
                            onClick={() => {
                                setCloneInitialUser('');
                                setShowCloneModal(true);
                            }}
                        >
                            <Plus size={16} aria-hidden="true" />
                            Clone a player
                        </button>
                    </div>
                </div>

                {!aiServiceOnline && (
                    <div className="playai-ai-offline-note">
                        <PlugZap size={16} aria-hidden="true" />
                        <span>Python AI service is currently offline on port 8000. Start it to train or play Player Clones.</span>
                    </div>
                )}

                {botsLoading ? (
                    <div className="playai-clones-empty">
                        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                        <span>Loading player clones…</span>
                    </div>
                ) : customBots.length === 0 ? (
                    <div className="playai-clones-empty">
                        <span>
                            No player clones yet. Select <strong>Clone a player</strong> and enter any Lichess, Chess.com, or CyChess username.
                        </span>
                    </div>
                ) : (
                    <div className="playai-levels-grid">
                        {customBots.map((bot) => {
                            const isReady = bot.status === 'ready';
                            const isSelected = selectedLevel?.botId === bot._id;
                            const lv = botToLevel(bot);
                            const sourceTags = [
                                bot.sources?.cychess_username && 'CyChess',
                                bot.sources?.lichess_username && 'Lichess',
                                bot.sources?.chesscom_username && 'Chess.com',
                                bot.sources?.has_pgn_upload && 'PGN'
                            ].filter(Boolean);

                            return (
                                <div
                                    key={bot._id}
                                    role="button"
                                    tabIndex={isReady ? 0 : -1}
                                    onClick={() => isReady && onSelectLevel(lv)}
                                    onKeyDown={(e) => {
                                        if (isReady && (e.key === 'Enter' || e.key === ' ')) {
                                            e.preventDefault();
                                            onSelectLevel(lv);
                                        }
                                    }}
                                    className={`playai-level-card playai-clone-card ${isSelected ? 'selected' : ''} ${!isReady ? 'is-training' : ''}`}
                                    style={{ '--lv-color': lv.color, '--lv-border': lv.border }}
                                >
                                    <div className="playai-level-avatar-wrap" style={{ borderColor: `${lv.color}66` }}>
                                        <img src={lv.avatarUrl} alt={bot.bot_name} className="playai-clone-avatar-img" />
                                    </div>
                                    <div className="playai-level-name">{bot.bot_name}</div>
                                    <div className="playai-level-rating" style={{ color: lv.color }}>
                                        <Star size={12} aria-hidden="true" />
                                        {isReady ? `~${bot.estimated_rating}` : `${bot.progress?.percent || 5}%`}
                                    </div>
                                    <div className="playai-level-badge">
                                        {isReady ? bot.archetype || 'Player Clone' : bot.progress?.stage || 'Training'}
                                    </div>
                                    <div className="playai-clone-sources">
                                        {sourceTags.map((tag) => (
                                            <span key={tag} className="playai-source-tag">
                                                {tag}
                                            </span>
                                        ))}
                                        <span className="playai-source-tag">{bot.games_analyzed?.total || 0}g</span>
                                    </div>
                                    <div className="playai-level-desc">
                                        {isReady ? bot.style_summary : bot.progress?.message || 'Analyzing player games…'}
                                    </div>
                                    {isReady && (
                                        <button
                                            type="button"
                                            className="playai-inspect-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setInspectBot(bot);
                                            }}
                                        >
                                            <Dna size={13} aria-hidden="true" />
                                            Inspect DNA
                                        </button>
                                    )}
                                    {isSelected && (
                                        <div className="playai-level-check">
                                            <CheckCircle2 size={18} aria-hidden="true" />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Built-in Bots Section */}
            <section className="space-y-4">
                <div className="playai-section-bar">
                    <h2 className="playai-section-title">
                        <Bot size={18} aria-hidden="true" />
                        Built-in bots
                    </h2>
                </div>

                <div className="playai-levels-grid">
                    {LEVELS.map((lv) => (
                        <button
                            key={lv.id}
                            type="button"
                            className={`playai-level-card ${selectedLevel?.id === lv.id ? 'selected' : ''}`}
                            style={{ '--lv-color': lv.color, '--lv-border': lv.border }}
                            onClick={() => onSelectLevel(lv)}
                        >
                            <div className="playai-level-avatar-wrap" style={{ borderColor: `${lv.color}66` }}>
                                <div
                                    className="playai-level-avatar"
                                    style={{ width: '100%', height: '100%' }}
                                    dangerouslySetInnerHTML={{ __html: lv.avatarSvg }}
                                />
                            </div>

                            <div className="playai-level-name">{lv.label}</div>

                            <div className="playai-level-rating" style={{ color: lv.color }}>
                                <Star size={12} aria-hidden="true" />
                                {lv.rating}
                            </div>

                            <div className="playai-level-desc">{lv.description}</div>

                            <div className="playai-level-quote">“{lv.moveLines?.[0]}”</div>

                            {selectedLevel?.id === lv.id && (
                                <div className="playai-level-check">
                                    <CheckCircle2 size={18} aria-hidden="true" />
                                </div>
                            )}
                        </button>
                    ))}
                </div>
            </section>

            {/* Launch Bar */}
            <div className="playai-launch-bar">
                <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-semibold text-foreground">Play as</span>
                    <div className="playai-color-opts">
                        {[
                            { id: 'white', label: 'White', piece: 'wK' },
                            { id: 'random', label: 'Random', icon: Shuffle },
                            { id: 'black', label: 'Black', piece: 'bK' }
                        ].map((c) => {
                            const Icon = c.icon;
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    aria-pressed={playerColor === c.id}
                                    className={`playai-color-btn ${playerColor === c.id ? 'active' : ''}`}
                                    onClick={() => onSelectColor(c.id)}
                                >
                                    {c.piece ? (
                                        <span aria-hidden="true" className="inline-flex items-center justify-center">{renderPiece(c.piece, 20)}</span>
                                    ) : (
                                        <Icon size={15} aria-hidden="true" />
                                    )}
                                    <span>{c.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <button
                    type="button"
                    className="btn-primary px-6 py-3 text-base"
                    onClick={() => onStartGame()}
                    disabled={!selectedLevel || (!selectedLevel.isCustomBot && !engineReady)}
                >
                    {selectedLevel?.isCustomBot ? (
                        <>
                            <Play size={17} aria-hidden="true" />
                            Play vs {selectedLevel.label}
                        </>
                    ) : !engineReady ? (
                        <>
                            <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                            Loading engine…
                        </>
                    ) : selectedLevel ? (
                        <>
                            <Play size={17} aria-hidden="true" />
                            Play vs {selectedLevel.label}
                        </>
                    ) : (
                        <>
                            <Play size={17} aria-hidden="true" />
                            Select an opponent
                        </>
                    )}
                </button>
            </div>

            <CloneBotModal
                isOpen={showCloneModal}
                initialCychessUsername={cloneInitialUser}
                onClose={() => setShowCloneModal(false)}
                onBotReady={(bot, shouldStart = false) => {
                    fetchCustomBots();
                    const lv = botToLevel(bot);
                    onSelectLevel(lv);
                    if (shouldStart) onStartGame(lv);
                }}
                onInspectBot={(bot) => setInspectBot(bot)}
            />

            <BotStyleModal
                bot={inspectBot}
                isOpen={Boolean(inspectBot)}
                onClose={() => setInspectBot(null)}
                onChallenge={(bot) => {
                    const lv = botToLevel(bot);
                    onSelectLevel(lv);
                    onStartGame(lv);
                }}
                onRetrain={handleRetrainBot}
                onDelete={handleDeleteBot}
                canRetrain={Boolean(
                    user && !user.isGuest && inspectBot?.creator && String(inspectBot.creator) === String(user.id || user._id)
                )}
                canDelete={Boolean(
                    user && !user.isGuest && inspectBot?.creator && String(inspectBot.creator) === String(user.id || user._id)
                )}
            />
        </div>
    );
};

export default BotSelectScreen;
