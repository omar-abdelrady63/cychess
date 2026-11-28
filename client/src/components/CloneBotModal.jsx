import { useState, useEffect, useRef, useId } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_URL, authHeaders, userHandle } from '../config/api';
import { useNativeDialog } from '../hooks/useNativeDialog';
import {
    Dna,
    X,
    AlertCircle,
    ChevronDown,
    ChevronRight,
    Loader2,
    Sparkles,
    CheckCircle2,
    Circle,
    Star,
    Play
} from 'lucide-react';

const TRAINING_STAGES = [
    { key: 'fetching', label: 'Fetch Games', minPct: 10 },
    { key: 'analyzing', label: 'Stockfish & Style Analysis', minPct: 25 },
    { key: 'training', label: 'Maia-2 Neural Adapter', minPct: 68 },
    { key: 'ready', label: 'Clone Ready', minPct: 100 }
];

const CloneBotModal = ({ isOpen, initialCychessUsername = '', onClose, onBotReady, onInspectBot }) => {
    const { user } = useAuth();
    const dialogRef = useRef(null);
    const titleId = useId();
    const errorId = useId();
    const firstInputRef = useRef(null);

    const [cychessUsername, setCychessUsername] = useState('');
    const [lichessUsername, setLichessUsername] = useState('');
    const [chesscomUsername, setChesscomUsername] = useState('');
    const [pgnText, setPgnText] = useState('');
    const [pgnFileName, setPgnFileName] = useState('');
    const [pgnPlayerUsername, setPgnPlayerUsername] = useState('');
    const [showPgnSection, setShowPgnSection] = useState(false);
    const [botName, setBotName] = useState('');
    const [botNameEdited, setBotNameEdited] = useState(false);
    const [maxGames, setMaxGames] = useState('300');

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [activeBot, setActiveBot] = useState(null);
    const pollTimerRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            setErrorMsg('');
            if (initialCychessUsername) {
                setCychessUsername(initialCychessUsername);
                setBotName(`${initialCychessUsername}'s Clone`);
                setBotNameEdited(false);
            }
        } else {
            clearInterval(pollTimerRef.current);
            setActiveBot(null);
            setIsSubmitting(false);
        }
    }, [isOpen, initialCychessUsername]);

    useEffect(() => {
        if (botNameEdited) return;
        const primary =
            cychessUsername.trim() || lichessUsername.trim() || chesscomUsername.trim() || pgnPlayerUsername.trim();
        setBotName(primary ? `${primary}'s Clone` : '');
    }, [cychessUsername, lichessUsername, chesscomUsername, pgnPlayerUsername, botNameEdited]);

    useNativeDialog(dialogRef, isOpen, onClose);

    useEffect(() => {
        if (!activeBot || activeBot.status !== 'training') {
            clearInterval(pollTimerRef.current);
            return;
        }

        const poll = async () => {
            try {
                const resp = await fetch(`${API_URL}/api/bots/${activeBot._id}`, { headers: authHeaders() });
                if (!resp.ok) return;
                const data = await resp.json();
                if (data.bot) {
                    setActiveBot(data.bot);
                    if (data.bot.status === 'ready') {
                        clearInterval(pollTimerRef.current);
                        onBotReady?.(data.bot);
                    } else if (data.bot.status === 'failed') {
                        clearInterval(pollTimerRef.current);
                        setErrorMsg(data.bot.error_message || data.bot.progress?.message || 'Training failed.');
                    }
                }
            } catch {
                // Keep polling transiently
            }
        };

        pollTimerRef.current = setInterval(poll, 1500);
        return () => clearInterval(pollTimerRef.current);
    }, [activeBot?._id, activeBot?.status, onBotReady]);

    const handlePgnFile = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPgnFileName(file.name);
        const reader = new FileReader();
        reader.onload = () => {
            setPgnText(typeof reader.result === 'string' ? reader.result : '');
            setErrorMsg('');
        };
        reader.readAsText(file);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        if (!user || user.isGuest) {
            setErrorMsg('Sign in to create and train a player clone.');
            return;
        }

        const hasAnySource = Boolean(
            cychessUsername.trim() || lichessUsername.trim() || chesscomUsername.trim() || pgnText.trim()
        );

        if (!hasAnySource) {
            setErrorMsg('Enter at least one username (CyChess, Lichess, Chess.com) or upload a PGN file.');
            firstInputRef.current?.focus();
            return;
        }

        setErrorMsg('');
        setIsSubmitting(true);

        try {
            const resp = await fetch(`${API_URL}/api/bots/train`, {
                method: 'POST',
                headers: authHeaders(true),
                body: JSON.stringify({
                    bot_name: botName.trim(),
                    cychess_username: cychessUsername.trim(),
                    lichess_username: lichessUsername.trim(),
                    chesscom_username: chesscomUsername.trim(),
                    pgn_text: pgnText.trim(),
                    pgn_player_username: pgnPlayerUsername.trim(),
                    max_games_per_source: parseInt(maxGames, 10) || 300
                })
            });

            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
                setErrorMsg(data.error || 'Could not start player analysis.');
                setIsSubmitting(false);
                return;
            }

            setActiveBot(data.bot);
        } catch (err) {
            setErrorMsg(err.message || 'Network error starting bot training.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleResetToForm = () => {
        clearInterval(pollTimerRef.current);
        setActiveBot(null);
        setErrorMsg('');
    };

    const progressPct = activeBot?.progress?.percent ?? 5;
    const progressStage = activeBot?.progress?.stage ?? 'queued';
    const progressMsg = activeBot?.progress?.message ?? 'Preparing training job…';

    return (
        <dialog ref={dialogRef} closedby="any" aria-labelledby={titleId} className="cy-native-dialog">
            <div className="cy-dialog-surface">
                <header className="cy-dialog-header">
                    <div>
                        <h1 id={titleId} className="cy-dialog-title">
                            <Dna size={20} className="text-primary" aria-hidden="true" />
                            <span>Clone Any Player&apos;s Chess Style</span>
                        </h1>
                        <p className="cy-dialog-subtitle">
                            Combine CyChess, Lichess, Chess.com, or PGN games to train a personal Maia-2 clone bot.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => dialogRef.current?.close()}
                        className="cy-dialog-close-btn"
                        aria-label="Close dialog"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </header>

                {!activeBot || activeBot.status === 'failed' ? (
                    <form method="post" onSubmit={handleSubmit} className="cy-clone-form" noValidate>
                        {errorMsg && (
                            <div id={errorId} role="status" aria-live="polite" className="cy-form-error">
                                <AlertCircle size={16} aria-hidden="true" />
                                <span>{errorMsg}</span>
                            </div>
                        )}

                        <fieldset className="cy-fieldset">
                            <legend className="cy-legend">Player Game Sources (pick one or combine multiple)</legend>

                            <div className="cy-field">
                                <div className="cy-label-row">
                                    <label htmlFor="clone-cychess">CyChess Username</label>
                                    {user && !user.isGuest && (
                                        <button
                                            type="button"
                                            className="cy-inline-chip"
                                            onClick={() => setCychessUsername(userHandle(user))}
                                        >
                                            Use my account ({user.username})
                                        </button>
                                    )}
                                </div>
                                <input
                                    ref={firstInputRef}
                                    id="clone-cychess"
                                    name="cychess_username"
                                    type="text"
                                    value={cychessUsername}
                                    onChange={(e) => {
                                        setCychessUsername(e.target.value);
                                        setErrorMsg('');
                                    }}
                                    placeholder="e.g. omar_chess"
                                    autoCorrect="off"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    autoFocus
                                />
                            </div>

                            <div className="cy-field-grid">
                                <div className="cy-field">
                                    <label htmlFor="clone-lichess">Lichess Username</label>
                                    <input
                                        id="clone-lichess"
                                        name="lichess_username"
                                        type="text"
                                        value={lichessUsername}
                                        onChange={(e) => {
                                            setLichessUsername(e.target.value);
                                            setErrorMsg('');
                                        }}
                                        placeholder="e.g. EricRosen"
                                        autoCorrect="off"
                                        autoCapitalize="none"
                                        spellCheck={false}
                                    />
                                </div>

                                <div className="cy-field">
                                    <label htmlFor="clone-chesscom">Chess.com Username</label>
                                    <input
                                        id="clone-chesscom"
                                        name="chesscom_username"
                                        type="text"
                                        value={chesscomUsername}
                                        onChange={(e) => {
                                            setChesscomUsername(e.target.value);
                                            setErrorMsg('');
                                        }}
                                        placeholder="e.g. Hikaru"
                                        autoCorrect="off"
                                        autoCapitalize="none"
                                        spellCheck={false}
                                    />
                                </div>
                            </div>

                            <div className="cy-pgn-toggle-wrap">
                                <button
                                    type="button"
                                    className="cy-text-toggle"
                                    aria-expanded={showPgnSection}
                                    onClick={() => setShowPgnSection((prev) => !prev)}
                                >
                                    {showPgnSection ? (
                                        <ChevronDown size={15} aria-hidden="true" />
                                    ) : (
                                        <ChevronRight size={15} aria-hidden="true" />
                                    )}
                                    <span>{showPgnSection ? 'Hide PGN Upload / Paste' : 'Add PGN File or Paste Games (optional)'}</span>
                                    {pgnText.trim() && <span className="cy-badge-ok">PGN loaded</span>}
                                </button>

                                {showPgnSection && (
                                    <div className="cy-pgn-box">
                                        <div className="cy-field-grid">
                                            <div className="cy-field">
                                                <label htmlFor="clone-pgn-file">Upload .pgn File</label>
                                                <input
                                                    id="clone-pgn-file"
                                                    name="pgn_file"
                                                    type="file"
                                                    accept=".pgn,text/plain"
                                                    onChange={handlePgnFile}
                                                />
                                                {pgnFileName && <span className="cy-hint">Loaded: {pgnFileName}</span>}
                                            </div>
                                            <div className="cy-field">
                                                <label htmlFor="clone-pgn-player">Target Name Inside PGN</label>
                                                <input
                                                    id="clone-pgn-player"
                                                    name="pgn_player_username"
                                                    type="text"
                                                    value={pgnPlayerUsername}
                                                    onChange={(e) => setPgnPlayerUsername(e.target.value)}
                                                    placeholder="Auto-detects most frequent"
                                                    autoCorrect="off"
                                                    autoCapitalize="none"
                                                    spellCheck={false}
                                                />
                                            </div>
                                        </div>
                                        <div className="cy-field">
                                            <label htmlFor="clone-pgn-text">Or Paste PGN Text</label>
                                            <textarea
                                                id="clone-pgn-text"
                                                name="pgn_text"
                                                rows={4}
                                                value={pgnText}
                                                onChange={(e) => {
                                                    setPgnText(e.target.value);
                                                    setErrorMsg('');
                                                }}
                                                placeholder={'[Event "..."]\n1. e4 c5 2. Nf3 ...'}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </fieldset>

                        <div className="cy-field-grid">
                            <div className="cy-field">
                                <label htmlFor="clone-bot-name">Bot Display Name</label>
                                <input
                                    id="clone-bot-name"
                                    name="bot_name"
                                    type="text"
                                    maxLength={60}
                                    value={botName}
                                    onChange={(e) => {
                                        setBotName(e.target.value);
                                        setBotNameEdited(true);
                                    }}
                                    placeholder="e.g. Hikaru's Clone"
                                />
                            </div>
                            <div className="cy-field">
                                <label htmlFor="clone-max-games">Max Games Per Source</label>
                                <select
                                    id="clone-max-games"
                                    name="max_games_per_source"
                                    value={maxGames}
                                    onChange={(e) => setMaxGames(e.target.value)}
                                >
                                    <option value="100">100 games (Fast ~10s)</option>
                                    <option value="300">300 games (Balanced ~20s)</option>
                                    <option value="500">500 games (Deep)</option>
                                    <option value="1000">1000 games (Full Neural)</option>
                                </select>
                            </div>
                        </div>

                        <div className="cy-dialog-actions">
                            <button
                                type="button"
                                className="btn-outline"
                                onClick={() => dialogRef.current?.close()}
                            >
                                Cancel
                            </button>
                            <button type="submit" disabled={isSubmitting} className="btn-primary">
                                {isSubmitting ? (
                                    <>
                                        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                                        Starting…
                                    </>
                                ) : (
                                    <>
                                        <Sparkles size={16} aria-hidden="true" />
                                        Fetch games &amp; train bot
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                ) : activeBot.status === 'training' ? (
                    <div className="cy-training-view" role="status" aria-live="polite">
                        <div className="cy-progress-header">
                            <span className="cy-training-name">{activeBot.bot_name}</span>
                            <span className="cy-training-pct">{progressPct}%</span>
                        </div>

                        <div className="cy-progress-track" aria-hidden="true">
                            <div className="cy-progress-fill" style={{ width: `${Math.max(5, progressPct)}%` }} />
                        </div>

                        <p className="cy-training-msg">
                            <Loader2 size={15} className="animate-spin text-primary" aria-hidden="true" />
                            <span>{progressMsg}</span>
                        </p>

                        <ol className="cy-stage-list">
                            {TRAINING_STAGES.map((st) => {
                                const done = progressPct > st.minPct || progressStage === 'ready';
                                const current = progressStage === st.key;
                                return (
                                    <li key={st.key} className={`cy-stage-item ${done ? 'done' : ''} ${current ? 'current' : ''}`}>
                                        {done ? (
                                            <CheckCircle2 size={14} aria-hidden="true" />
                                        ) : current ? (
                                            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                                        ) : (
                                            <Circle size={14} aria-hidden="true" />
                                        )}
                                        <span>{st.label}</span>
                                    </li>
                                );
                            })}
                        </ol>
                    </div>
                ) : (
                    <div className="cy-ready-view" role="status" aria-live="polite">
                        <div className="cy-ready-badge">
                            <CheckCircle2 size={16} aria-hidden="true" />
                            <span>Clone trained successfully</span>
                        </div>
                        <h2 className="cy-ready-name">{activeBot.bot_name}</h2>
                        <div className="cy-ready-meta">
                            <span className="inline-flex items-center gap-1">
                                <Star size={14} aria-hidden="true" /> ~{activeBot.estimated_rating} Elo
                            </span>
                            <span>{activeBot.archetype}</span>
                            <span>{activeBot.games_analyzed?.total || 0} games analyzed</span>
                        </div>
                        <p className="cy-ready-summary">{activeBot.style_summary}</p>

                        <div className="cy-dialog-actions">
                            <button type="button" className="btn-outline" onClick={handleResetToForm}>
                                Clone another
                            </button>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => {
                                    const bot = activeBot;
                                    dialogRef.current?.close();
                                    onInspectBot?.(bot);
                                }}
                            >
                                <Dna size={16} aria-hidden="true" />
                                Inspect style DNA
                            </button>
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={() => {
                                    const bot = activeBot;
                                    dialogRef.current?.close();
                                    onBotReady?.(bot, true);
                                }}
                            >
                                <Play size={16} aria-hidden="true" />
                                Play against bot
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </dialog>
    );
};

export default CloneBotModal;
