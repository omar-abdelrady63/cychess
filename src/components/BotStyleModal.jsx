import { useRef, useId, useState } from 'react';
import { useNativeDialog } from '../hooks/useNativeDialog';
import { X, RotateCw, Trash2, Play, Loader2 } from 'lucide-react';

const DNA_AXES = [
    { key: 'aggression', label: 'Aggression & King Attacks', color: '#E55353' },
    { key: 'tactical_sharpness', label: 'Tactical Sharpness', color: '#14B8A6' },
    { key: 'trade_appetite', label: 'Piece-Trade Appetite', color: '#E5A94E' },
    { key: 'pawn_play', label: 'Middlegame Pawn Play', color: '#4C8BF5' },
    { key: 'endgame_precision', label: 'Endgame Precision', color: '#34B37B' }
];

const BotStyleModal = ({
    bot,
    isOpen,
    onClose,
    onChallenge,
    onRetrain,
    onDelete,
    canRetrain = false,
    canDelete = false
}) => {
    const dialogRef = useRef(null);
    const titleId = useId();
    const [busyAction, setBusyAction] = useState(null);

    useNativeDialog(dialogRef, Boolean(isOpen && bot), onClose);

    if (!bot) return <dialog ref={dialogRef} className="cy-native-dialog" />;

    const dna = bot.style_dna || {};
    const skill = bot.skill_profile || {};
    const raw = bot.raw_features || {};
    const castle = raw.castle_stats || {};
    const neural = bot.neural_metrics || {};
    const gamesInfo = bot.games_analyzed || {};
    const openingsW = bot.openings?.white || [];
    const openingsB = bot.openings?.black || [];

    const sourceBadges = [
        bot.sources?.cychess_username && `CyChess (${gamesInfo.cychess || 0})`,
        bot.sources?.lichess_username && `Lichess (${gamesInfo.lichess || 0})`,
        bot.sources?.chesscom_username && `Chess.com (${gamesInfo.chesscom || 0})`,
        bot.sources?.has_pgn_upload && `PGN (${gamesInfo.pgn || 0})`
    ].filter(Boolean);

    const handleRetrainClick = async () => {
        if (!onRetrain || busyAction) return;
        setBusyAction('retrain');
        try {
            await onRetrain(bot);
            dialogRef.current?.close();
        } finally {
            setBusyAction(null);
        }
    };

    const handleDeleteClick = async () => {
        if (!onDelete || busyAction) return;
        setBusyAction('delete');
        try {
            await onDelete(bot);
            dialogRef.current?.close();
        } finally {
            setBusyAction(null);
        }
    };

    return (
        <dialog
            ref={dialogRef}
            closedby="any"
            aria-labelledby={titleId}
            className="cy-native-dialog cy-native-dialog-wide"
        >
            <div className="cy-dialog-surface">
                <header className="cy-dialog-header">
                    <div className="cy-dna-title-block">
                        <h1 id={titleId} className="cy-dialog-title">
                            {bot.bot_name}
                        </h1>
                        <div className="cy-dna-meta-row">
                            <span className="cy-archetype-pill">{bot.archetype || 'Player Clone'}</span>
                            <span className="cy-rating-pill">~{bot.estimated_rating || 1200} Elo</span>
                            <span className="cy-count-pill">
                                {gamesInfo.total || 0} games &bull; {gamesInfo.total_positions || 0} moves
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => dialogRef.current?.close()}
                        className="cy-dialog-close-btn"
                        aria-label="Close Style DNA dialog"
                        autoFocus
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </header>

                {sourceBadges.length > 0 && (
                    <div className="cy-source-pills">
                        {sourceBadges.map((s) => (
                            <span key={s} className="cy-source-pill">
                                {s}
                            </span>
                        ))}
                    </div>
                )}

                <p className="cy-dna-summary">{bot.style_summary}</p>

                <div className="cy-dna-grid">
                    <section className="cy-dna-panel">
                        <h2>Playstyle DNA</h2>
                        <div className="cy-dna-bars">
                            {DNA_AXES.map((axis) => {
                                const val = Math.round(dna[axis.key] ?? 50);
                                return (
                                    <div key={axis.key} className="cy-dna-bar-row">
                                        <div className="cy-dna-bar-labels">
                                            <span>{axis.label}</span>
                                            <span style={{ color: axis.color }}>{val}/100</span>
                                        </div>
                                        <div className="cy-dna-bar-track">
                                            <div className="cy-dna-bar-fill" style={{ width: `${val}%`, backgroundColor: axis.color }} />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="cy-dna-substats">
                            <div>
                                <span className="cy-substat-k">Favorite Piece</span>
                                <span className="cy-substat-v">{raw.favorite_piece || 'Knight'}</span>
                            </div>
                            <div>
                                <span className="cy-substat-k">Castling</span>
                                <span className="cy-substat-v">
                                    O-O {Math.round((castle.kingside_rate || 0) * 100)}% / O-O-O{' '}
                                    {Math.round((castle.queenside_rate || 0) * 100)}%
                                </span>
                            </div>
                        </div>
                    </section>

                    <section className="cy-dna-panel">
                        <h2>Accuracy &amp; Mistake Profile</h2>
                        <div className="cy-metrics-grid">
                            <div className="cy-metric-box">
                                <span className="cy-metric-val">{skill.overall_acpl ?? '—'}</span>
                                <span className="cy-metric-lbl">Overall ACPL</span>
                            </div>
                            <div className="cy-metric-box">
                                <span className="cy-metric-val">{skill.best_move_rate ?? '—'}%</span>
                                <span className="cy-metric-lbl">Best Move</span>
                            </div>
                            <div className="cy-metric-box">
                                <span className="cy-metric-val">{skill.mistake_rate ?? '—'}%</span>
                                <span className="cy-metric-lbl">Mistakes</span>
                            </div>
                            <div className="cy-metric-box">
                                <span className="cy-metric-val">{skill.blunder_rate ?? '—'}%</span>
                                <span className="cy-metric-lbl">Blunders</span>
                            </div>
                        </div>
                        <div className="cy-phase-acpl">
                            <span>
                                Opening: <strong>{skill.opening_acpl ?? '—'}</strong>
                            </span>
                            <span>
                                Middlegame: <strong>{skill.middlegame_acpl ?? '—'}</strong>
                            </span>
                            <span>
                                Endgame: <strong>{skill.endgame_acpl ?? '—'}</strong>
                            </span>
                        </div>

                        <div className="cy-neural-telemetry">
                            <h3>Neural Model Telemetry</h3>
                            <p>
                                {neural.backbone || 'Maia-2 Rapid + PlayerStyleAdapter'}
                                {neural.alpha > 0
                                    ? ` (alpha ${neural.alpha}, rank ${neural.adapter_rank})`
                                    : ' (opening book + style reranker)'}
                            </p>
                            {neural.personalized_val_acc != null && (
                                <p className="cy-neural-acc">
                                    Human move top-1 match: {neural.baseline_val_acc}% &rarr;{' '}
                                    <strong>{neural.personalized_val_acc}%</strong>
                                </p>
                            )}
                        </div>
                    </section>
                </div>

                <section className="cy-openings-section">
                    <div className="cy-openings-col">
                        <h3>Top White Openings</h3>
                        {openingsW.length === 0 ? (
                            <p className="cy-empty-note">No dominant White openings recorded yet.</p>
                        ) : (
                            <ul>
                                {openingsW.map((op) => (
                                    <li key={op.name}>
                                        <span>{op.name}</span>
                                        <span>
                                            {op.games}g &bull; {op.win_rate}%
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <div className="cy-openings-col">
                        <h3>Top Black Defenses</h3>
                        {openingsB.length === 0 ? (
                            <p className="cy-empty-note">No dominant Black defenses recorded yet.</p>
                        ) : (
                            <ul>
                                {openingsB.map((op) => (
                                    <li key={op.name}>
                                        <span>{op.name}</span>
                                        <span>
                                            {op.games}g &bull; {op.win_rate}%
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </section>

                <div className="cy-dialog-actions cy-dna-actions">
                    <div className="cy-dna-secondary-actions">
                        {canRetrain &&
                            (bot.sources?.cychess_username ||
                                bot.sources?.lichess_username ||
                                bot.sources?.chesscom_username) && (
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    disabled={Boolean(busyAction)}
                                    onClick={handleRetrainClick}
                                >
                                    {busyAction === 'retrain' ? (
                                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                                    ) : (
                                        <RotateCw size={15} aria-hidden="true" />
                                    )}
                                    Refresh &amp; retrain
                                </button>
                            )}
                        {canDelete && (
                            <button
                                type="button"
                                className="btn-danger"
                                disabled={Boolean(busyAction)}
                                onClick={handleDeleteClick}
                            >
                                <Trash2 size={15} aria-hidden="true" />
                                Delete
                            </button>
                        )}
                    </div>
                    <div className="cy-dna-primary-actions">
                        <button type="button" className="btn-outline" onClick={() => dialogRef.current?.close()}>
                            Close
                        </button>
                        <button
                            type="button"
                            className="btn-primary"
                            onClick={() => {
                                dialogRef.current?.close();
                                onChallenge?.(bot);
                            }}
                        >
                            <Play size={15} aria-hidden="true" />
                            Challenge {bot.bot_name}
                        </button>
                    </div>
                </div>
            </div>
        </dialog>
    );
};

export default BotStyleModal;
