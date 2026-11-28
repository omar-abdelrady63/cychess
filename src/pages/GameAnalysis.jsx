import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import {
    analyzeGame,
    analyzePosition,
    fetchGameForAnalysis,
    getAnalysisSummary,
    parseGameMoves,
    formatEval,
    evalToWhitePct,
    CLASSIFICATION_META,
} from '../services/analysis-engine';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useBoardInteraction } from '../hooks/useBoardInteraction';
import { playFinishSound, playMoveSound } from '../utils/chessSounds';
import {
    ArrowLeft,
    ArrowUpDown,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    Eye,
    EyeOff,
    Loader2,
    AlertCircle,
    Pause,
    Play,
    RotateCcw,
    SkipBack,
    SkipForward,
    Undo2,
} from 'lucide-react';
import '../styles/Game.css';

function extractPgnTag(pgnText, tag) {
    if (!pgnText) return null;
    const match = String(pgnText).match(new RegExp(`\\[${tag}\\s+"([^"]+)"\\]`));
    return match ? match[1] : null;
}

const EvalBar = ({ whiteScore, isMate, whiteMateIn, orientation }) => {
    const whitePct = evalToWhitePct(whiteScore, isMate, whiteMateIn);
    const label = formatEval(whiteScore, isMate, whiteMateIn);
    const whiteAhead = whiteScore >= 0;
    const whiteAtBottom = orientation === 'white';

    return (
        <div
            role="meter"
            aria-label={`Position evaluation ${label}`}
            aria-valuemin={-10}
            aria-valuemax={10}
            aria-valuenow={Math.max(-10, Math.min(10, Number((whiteScore / 100).toFixed(1))))}
            className={`w-7 sm:w-8 shrink-0 rounded-lg overflow-hidden border border-[#313131] bg-[#181818] flex flex-col relative select-none ${
                whiteAtBottom ? 'justify-end' : 'justify-start'
            }`}
        >
            <div
                className="w-full bg-[#F2F4F7] transition-[height] duration-200 ease-out"
                style={{ height: `${whitePct}%` }}
            />
            <span
                className={`absolute inset-x-0 text-center text-[10px] font-mono font-bold tabular-nums leading-none px-0.5 pointer-events-none ${
                    whiteAhead === whiteAtBottom
                        ? whiteAtBottom
                            ? 'bottom-1.5 text-[#071710]'
                            : 'top-1.5 text-[#071710]'
                        : whiteAtBottom
                          ? 'top-1.5 text-[#F2F4F7]'
                          : 'bottom-1.5 text-[#F2F4F7]'
                }`}
            >
                {label}
            </span>
        </div>
    );
};

const EvalGraph = ({ moves, totalMoves, currentPly, onSelectPly }) => {
    const width = 320;
    const height = 76;
    const denominator = Math.max(1, totalMoves - 1);

    const points = moves
        .filter(Boolean)
        .map((m) => ({
            ply: m.ply,
            x: totalMoves <= 1 ? width / 2 : (m.ply / denominator) * width,
            y: height - ((m.whiteWinPct ?? 50) / 100) * height,
        }));

    const linePath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath =
        points.length >= 2
            ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${height} L${points[0].x.toFixed(1)},${height} Z`
            : '';
    const activePoint = points.find((p) => p.ply === currentPly);

    const handleClick = (e) => {
        if (totalMoves <= 0) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const targetPly = Math.min(totalMoves - 1, Math.round(ratio * denominator));
        onSelectPly(targetPly);
    };

    return (
        <div className="bg-[#181818] border border-[#313131] rounded-xl p-2">
            <svg
                viewBox={`0 0 ${width} ${height}`}
                onClick={handleClick}
                className="w-full h-18 cursor-pointer block overflow-visible"
                role="img"
                aria-label="Evaluation graph across moves"
            >
                <line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#313131" strokeDasharray="3 3" />
                {areaPath && <path d={areaPath} fill="rgba(242, 244, 247, 0.14)" />}
                {linePath && <path d={linePath} fill="none" stroke="#F2F4F7" strokeWidth="1.75" strokeLinejoin="round" />}
                {activePoint && (
                    <g>
                        <line x1={activePoint.x} y1={0} x2={activePoint.x} y2={height} stroke="#34B37B" strokeOpacity="0.45" />
                        <circle cx={activePoint.x} cy={activePoint.y} r="4" fill="#34B37B" stroke="#071710" strokeWidth="1.5" />
                    </g>
                )}
            </svg>
        </div>
    );
};

const PlayerRow = ({ player, fallbackName, accuracy }) => {
    const name = player?.username || fallbackName;
    const rating = player?.rating ? `(${player.rating})` : '';
    return (
        <div className="player-info">
            <div className="avatar-row">
                {player?.avatar ? (
                    <img src={player.avatar} alt="" className="avatar-sm" />
                ) : (
                    <span className="w-8 h-8 rounded-full bg-[#272727] border border-[#313131] text-xs font-bold flex items-center justify-center shrink-0 text-foreground">
                        {name.slice(0, 1).toUpperCase()}
                    </span>
                )}
                <span className="truncate text-sm font-semibold text-foreground">
                    {name} {rating}
                </span>
            </div>
            {accuracy !== null && (
                <span className="px-2 py-0.5 rounded-md bg-[#272727] border border-[#313131] text-xs font-mono font-bold text-[#34B37B] shrink-0">
                    {accuracy.toFixed(1)}%
                </span>
            )}
        </div>
    );
};

const GameAnalysis = () => {
    const { gameId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { isAuthenticated } = useAuth();
    const { boardTheme, customPieces } = useTheme();
    const analysisHome = isAuthenticated ? '/dashboard/analysis' : '/play-ai';

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [players, setPlayers] = useState({ white: { username: 'White' }, black: { username: 'Black' } });
    const [pgnSource, setPgnSource] = useState('');
    const [startFen, setStartFen] = useState(() => new Chess().fen());
    const [parsedMoves, setParsedMoves] = useState([]);
    const [customFen, setCustomFen] = useState('');

    const [depth, setDepth] = useState(() => location.state?.depth || 12);
    const [runToken, setRunToken] = useState(0);
    const [analyzing, setAnalyzing] = useState(false);
    const [paused, setPaused] = useState(false);
    const [analyzedMoves, setAnalyzedMoves] = useState([]);

    const [currentPly, setCurrentPly] = useState(-1);
    const [variation, setVariation] = useState([]);
    const [liveEval, setLiveEval] = useState(null);
    const [liveLoading, setLiveLoading] = useState(false);

    const [orientation, setOrientation] = useState('white');
    const [showBestArrow, setShowBestArrow] = useState(true);
    const [rightTab, setRightTab] = useState('moves');
    const [copiedFen, setCopiedFen] = useState(false);

    const abortRef = useRef(null);
    const resumeIndexRef = useRef(0);
    const activeMoveElRef = useRef(null);

    // Load game from route param or navigation state
    useEffect(() => {
        let cancelled = false;

        const resetWorkspace = () => {
            abortRef.current?.abort();
            resumeIndexRef.current = 0;
            setAnalyzedMoves([]);
            setVariation([]);
            setLiveEval(null);
            setPaused(false);
            setError('');
        };

        const applyPgn = (pgnText, statePlayers) => {
            const parsed = parseGameMoves(pgnText);
            if (parsed.moves.length === 0) {
                throw new Error('This game has no playable moves to analyze.');
            }
            setPgnSource(pgnText);
            setCustomFen('');
            setStartFen(parsed.startFen);
            setParsedMoves(parsed.moves);
            setCurrentPly(0);
            setPlayers({
                white: statePlayers?.white_player || { username: extractPgnTag(pgnText, 'White') || 'White' },
                black: statePlayers?.black_player || { username: extractPgnTag(pgnText, 'Black') || 'Black' },
            });
        };

        const loadSource = async () => {
            resetWorkspace();
            setLoading(true);
            try {
                if (gameId) {
                    const { pgn: pgnText, game: gameRecord } = await fetchGameForAnalysis(gameId);
                    if (cancelled) return;
                    applyPgn(pgnText, gameRecord);
                    setLoading(false);
                    return;
                }

                const state = location.state;
                if (state?.pgn) {
                    applyPgn(state.pgn, state);
                    setLoading(false);
                    return;
                }

                if (state?.fen) {
                    const board = new Chess(state.fen);
                    setPgnSource('');
                    setParsedMoves([]);
                    setCustomFen(board.fen());
                    setStartFen(board.fen());
                    setCurrentPly(-1);
                    setPlayers({
                        white: state.white_player || { username: 'White' },
                        black: state.black_player || { username: 'Black' },
                    });
                    setLoading(false);
                    return;
                }

                navigate(analysisHome, { replace: true });
            } catch (err) {
                if (!cancelled) {
                    setError(err.response?.data?.error || err.message || 'Could not load game analysis.');
                    setLoading(false);
                }
            }
        };

        loadSource();
        return () => {
            cancelled = true;
            abortRef.current?.abort();
        };
    }, [gameId, location.state, navigate]);

    // Run or resume PGN stream/worker analysis
    useEffect(() => {
        if (!pgnSource || parsedMoves.length === 0 || paused) return;

        const startAt = resumeIndexRef.current;
        if (startAt >= parsedMoves.length) {
            setAnalyzing(false);
            return;
        }

        const controller = new AbortController();
        abortRef.current = controller;
        setAnalyzing(true);

        analyzeGame(pgnSource, {
            depth,
            startIndex: startAt,
            signal: controller.signal,
            onMove: (record) => {
                if (controller.signal.aborted) return;
                setAnalyzedMoves((prev) => {
                    const next = prev.length === parsedMoves.length ? [...prev] : new Array(parsedMoves.length).fill(null);
                    next[record.ply] = record;
                    resumeIndexRef.current = next.filter(Boolean).length;
                    return next;
                });
            },
        })
            .then((out) => {
                if (!controller.signal.aborted && out.length > 0) {
                    playFinishSound();
                }
            })
            .catch((err) => {
                if (!controller.signal.aborted) {
                    setError(err.message || 'Engine analysis failed.');
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setAnalyzing(false);
                }
            });

        return () => controller.abort();
    }, [pgnSource, parsedMoves.length, depth, runToken, paused]);

    const activeFen = useMemo(() => {
        if (variation.length > 0) return variation[variation.length - 1].fen;
        if (parsedMoves.length > 0) {
            return currentPly >= 0 ? parsedMoves[currentPly]?.fen || startFen : startFen;
        }
        return customFen || startFen;
    }, [variation, parsedMoves, currentPly, startFen, customFen]);

    const activeChess = useMemo(() => {
        const board = new Chess();
        try {
            board.load(activeFen);
        } catch {
            // fallback starting chess
        }
        return board;
    }, [activeFen]);

    const isInteractiveEvalNeeded = variation.length > 0 || !pgnSource || currentPly === -1;

    // Live Stockfish eval whenever inspecting a FEN, variation, or start position
    useEffect(() => {
        if (loading || !isInteractiveEvalNeeded || !activeFen) return;

        const controller = new AbortController();
        setLiveLoading(true);
        const timer = setTimeout(() => {
            analyzePosition(activeFen, depth, controller.signal)
                .then((res) => {
                    if (!controller.signal.aborted) setLiveEval(res);
                })
                .catch(() => {
                    if (!controller.signal.aborted) setLiveEval(null);
                })
                .finally(() => {
                    if (!controller.signal.aborted) setLiveLoading(false);
                });
        }, 120);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [activeFen, depth, isInteractiveEvalNeeded, loading]);

    // Auto-scroll active move into view
    useEffect(() => {
        activeMoveElRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [currentPly, rightTab]);

    const jumpToPly = useCallback((ply) => {
        if (parsedMoves.length === 0) return;
        const clamped = Math.max(-1, Math.min(parsedMoves.length - 1, ply));
        setVariation([]);
        setCurrentPly(clamped);
        if (clamped >= 0) {
            const m = parsedMoves[clamped];
            playMoveSound({ san: m.san, captured: m.san.includes('x') });
        }
    }, [parsedMoves]);

    const handleBoardMove = useCallback(
        (from, to, promotion = 'q') => {
            const probe = new Chess(activeFen);
            let moved;
            try {
                moved = probe.move({ from, to, promotion });
            } catch {
                return false;
            }
            if (!moved) return false;

            playMoveSound(moved);

            // If on the main line and user plays the exact game move, advance main line cleanly
            if (variation.length === 0 && parsedMoves.length > 0) {
                const nextMain = parsedMoves[currentPly + 1];
                const uci = moved.from + moved.to + (moved.promotion || '');
                if (nextMain && nextMain.uci === uci) {
                    setCurrentPly(currentPly + 1);
                    return true;
                }
            }

            setVariation((prev) => [...prev, { san: moved.san, fen: probe.fen(), from: moved.from, to: moved.to }]);
            return true;
        },
        [activeFen, variation.length, parsedMoves, currentPly]
    );

    const getChess = useCallback(() => activeChess, [activeChess]);

    const { optionSquares, promotionMove, onDrop, onSquareClick, handlePromotion, clearSelection } = useBoardInteraction({
        getChess,
        canInteract: !loading && !error,
        playerColor: activeChess.turn(),
        onMove: handleBoardMove,
    });

    useEffect(() => {
        clearSelection();
    }, [activeFen, clearSelection]);

    // Keyboard shortcuts (ignore inputs/textareas)
    useEffect(() => {
        const onKeyDown = (e) => {
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                if (variation.length > 0) {
                    setVariation((prev) => prev.slice(0, -1));
                } else {
                    jumpToPly(currentPly - 1);
                }
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                if (variation.length === 0 && currentPly < parsedMoves.length - 1) {
                    jumpToPly(currentPly + 1);
                }
            } else if (e.key === 'Home') {
                e.preventDefault();
                jumpToPly(-1);
            } else if (e.key === 'End') {
                e.preventDefault();
                if (parsedMoves.length > 0) jumpToPly(parsedMoves.length - 1);
            } else if (e.key.toLowerCase() === 'f') {
                setOrientation((o) => (o === 'white' ? 'black' : 'white'));
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [currentPly, parsedMoves.length, variation.length, jumpToPly]);

    const handleDepthSwitch = (nextDepth) => {
        if (nextDepth === depth) return;
        abortRef.current?.abort();
        resumeIndexRef.current = 0;
        setPaused(false);
        setAnalyzedMoves([]);
        setDepth(nextDepth);
    };

    const handleTogglePause = () => {
        if (paused) {
            setPaused(false);
            setRunToken((n) => n + 1);
        } else {
            abortRef.current?.abort();
            setPaused(true);
            setAnalyzing(false);
        }
    };

    const handleCopyFen = () => {
        navigator.clipboard?.writeText(activeFen).then(() => {
            setCopiedFen(true);
            setTimeout(() => setCopiedFen(false), 1500);
        });
    };

    const completedMoves = useMemo(() => analyzedMoves.filter(Boolean), [analyzedMoves]);
    const summary = useMemo(() => getAnalysisSummary(completedMoves), [completedMoves]);

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
                <Loader2 size={30} className="animate-spin text-[#34B37B]" aria-hidden="true" />
                <p className="text-sm">Preparing analysis board…</p>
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
                <button type="button" onClick={() => navigate(analysisHome)} className="btn-primary">
                    Back to Analysis Setup
                </button>
            </div>
        );
    }

    const currentAnalyzed = variation.length === 0 && currentPly >= 0 ? analyzedMoves[currentPly] : null;
    const currentParsed = variation.length === 0 && currentPly >= 0 ? parsedMoves[currentPly] : null;
    const lastSquareHighlight = (() => {
        const last = variation.length > 0 ? variation[variation.length - 1] : currentParsed;
        if (!last?.from || !last?.to) return {};
        return {
            [last.from]: { backgroundColor: 'rgba(52, 179, 123, 0.22)' },
            [last.to]: { backgroundColor: 'rgba(52, 179, 123, 0.28)' },
        };
    })();

    const activeScoreSource = isInteractiveEvalNeeded ? liveEval : currentAnalyzed;
    const activeWhiteScore = activeScoreSource?.whiteScore ?? 0;
    const activeIsMate = Boolean(activeScoreSource?.isMate);
    const activeWhiteMateIn = activeScoreSource?.whiteMateIn ?? 0;

    const arrowUci = isInteractiveEvalNeeded ? liveEval?.bestMove : currentAnalyzed?.replyBestMove;
    const customArrows =
        showBestArrow && arrowUci && arrowUci.length >= 4
            ? [[arrowUci.slice(0, 2), arrowUci.slice(2, 4), 'rgba(52, 179, 123, 0.85)']]
            : [];

    const hasSummary = completedMoves.length > 0;
    const topPlayer = orientation === 'white' ? players.black : players.white;
    const bottomPlayer = orientation === 'white' ? players.white : players.black;
    const topAcc = hasSummary ? (orientation === 'white' ? summary.black.accuracy : summary.white.accuracy) : null;
    const bottomAcc = hasSummary ? (orientation === 'white' ? summary.white.accuracy : summary.black.accuracy) : null;

    const movePairs = [];
    for (let i = 0; i < parsedMoves.length; i += 2) {
        movePairs.push({
            moveNumber: Math.floor(i / 2) + 1,
            white: parsedMoves[i],
            whiteAnalysis: analyzedMoves[i],
            black: parsedMoves[i + 1] || null,
            blackAnalysis: analyzedMoves[i + 1] || null,
        });
    }

    const progressPct = parsedMoves.length > 0 ? Math.round((completedMoves.length / parsedMoves.length) * 100) : 0;

    return (
        <div className="game-container pb-8">
            <div className="game-grid">
                {/* Left column: Eval Bar + Board + Controls */}
                <div className="board-wrapper">
                    <PlayerRow player={topPlayer} fallbackName={orientation === 'white' ? 'Black' : 'White'} accuracy={topAcc} />

                    <div className="flex items-stretch gap-2.5 w-full">
                        <EvalBar
                            whiteScore={activeWhiteScore}
                            isMate={activeIsMate}
                            whiteMateIn={activeWhiteMateIn}
                            orientation={orientation}
                        />
                        <div className="board-frame relative flex-1 min-w-0">
                            <Chessboard
                                position={activeFen}
                                boardOrientation={orientation}
                                customLightSquareStyle={{ backgroundColor: boardTheme.light }}
                                customDarkSquareStyle={{ backgroundColor: boardTheme.dark }}
                                customPieces={customPieces}
                                customArrows={customArrows}
                                customSquareStyles={{ ...lastSquareHighlight, ...optionSquares }}
                                onPieceDrop={onDrop}
                                onSquareClick={onSquareClick}
                                animationDuration={150}
                            />
                            {promotionMove && (
                                <div className="absolute inset-0 bg-black/70 flex items-center justify-center gap-2 z-20">
                                    {['q', 'r', 'b', 'n'].map((piece) => (
                                        <button
                                            key={piece}
                                            type="button"
                                            onClick={() => handlePromotion(piece)}
                                            className="w-12 h-12 rounded-xl bg-[#1F1F1F] hover:bg-[#34B37B] hover:text-[#071710] border border-[#313131] text-base font-bold uppercase cursor-pointer"
                                        >
                                            {piece}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <PlayerRow player={bottomPlayer} fallbackName={orientation === 'white' ? 'White' : 'Black'} accuracy={bottomAcc} />

                    {/* Transport & Utility Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1F1F1F] border border-[#313131] rounded-xl p-2">
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => jumpToPly(-1)}
                                disabled={parsedMoves.length === 0 || (currentPly <= -1 && variation.length === 0)}
                                aria-label="Start position"
                                className="btn-secondary p-2 rounded-lg"
                            >
                                <SkipBack size={16} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    variation.length > 0 ? setVariation((p) => p.slice(0, -1)) : jumpToPly(currentPly - 1)
                                }
                                disabled={variation.length === 0 && (parsedMoves.length === 0 || currentPly <= -1)}
                                aria-label="Previous move"
                                className="btn-secondary p-2 rounded-lg"
                            >
                                <ChevronLeft size={16} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => jumpToPly(currentPly + 1)}
                                disabled={variation.length > 0 || currentPly >= parsedMoves.length - 1}
                                aria-label="Next move"
                                className="btn-secondary p-2 rounded-lg"
                            >
                                <ChevronRight size={16} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => jumpToPly(parsedMoves.length - 1)}
                                disabled={parsedMoves.length === 0 || (variation.length === 0 && currentPly >= parsedMoves.length - 1)}
                                aria-label="Final move"
                                className="btn-secondary p-2 rounded-lg"
                            >
                                <SkipForward size={16} aria-hidden="true" />
                            </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                                aria-label="Flip board"
                                title="Flip board (F)"
                                className="btn-secondary px-2.5 py-2 rounded-lg text-xs inline-flex items-center gap-1.5"
                            >
                                <ArrowUpDown size={15} aria-hidden="true" />
                                Flip
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowBestArrow((s) => !s)}
                                aria-pressed={showBestArrow}
                                title="Toggle best-move arrow"
                                className="btn-secondary px-2.5 py-2 rounded-lg text-xs inline-flex items-center gap-1.5"
                            >
                                {showBestArrow ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
                                Arrow
                            </button>
                            <button
                                type="button"
                                onClick={handleCopyFen}
                                title="Copy FEN"
                                className="btn-secondary px-2.5 py-2 rounded-lg text-xs inline-flex items-center gap-1.5"
                            >
                                {copiedFen ? <Check size={15} className="text-[#34B37B]" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                                {copiedFen ? 'Copied' : 'FEN'}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right column: Engine Controls, Graph, Verdict, Moves & Summary */}
                <aside className="sidebar bg-[#1F1F1F] border border-[#313131]">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#313131]">
                        <button
                            type="button"
                            onClick={() => navigate(analysisHome)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <ArrowLeft size={14} aria-hidden="true" />
                            New Analysis
                        </button>

                        <div className="flex items-center gap-1.5">
                            {[12, 16].map((d) => (
                                <button
                                    key={d}
                                    type="button"
                                    aria-pressed={depth === d}
                                    onClick={() => handleDepthSwitch(d)}
                                    className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold cursor-pointer ${
                                        depth === d
                                            ? 'bg-[#34B37B] text-[#071710]'
                                            : 'bg-[#272727] text-muted-foreground hover:text-foreground border border-[#313131]'
                                    }`}
                                >
                                    D{d}
                                </button>
                            ))}
                            {pgnSource && completedMoves.length < parsedMoves.length && (
                                <button
                                    type="button"
                                    onClick={handleTogglePause}
                                    aria-label={paused ? 'Resume analysis' : 'Pause analysis'}
                                    className="p-1.5 rounded-md bg-[#272727] border border-[#313131] text-foreground hover:bg-[#313131] cursor-pointer"
                                >
                                    {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Stream Progress */}
                    {pgnSource && (analyzing || paused) && completedMoves.length < parsedMoves.length && (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                    {analyzing && <Loader2 size={13} className="animate-spin text-[#34B37B]" aria-hidden="true" />}
                                    {paused ? 'Analysis paused' : `Analyzing depth ${depth}…`}
                                </span>
                                <span className="font-mono tabular-nums">
                                    {completedMoves.length}/{parsedMoves.length}
                                </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[#181818] overflow-hidden">
                                <div
                                    className="h-full bg-[#34B37B] transition-[width] duration-200"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {/* Evaluation Sparkline */}
                    {pgnSource && parsedMoves.length > 0 && (
                        <EvalGraph
                            moves={analyzedMoves}
                            totalMoves={parsedMoves.length}
                            currentPly={variation.length === 0 ? currentPly : -1}
                            onSelectPly={jumpToPly}
                        />
                    )}

                    {/* Position / Move Verdict Card */}
                    <div className="bg-[#181818] border border-[#313131] rounded-xl p-3 space-y-2">
                        {variation.length > 0 || !pgnSource ? (
                            <>
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 rounded-md bg-[#272727] border border-[#313131] font-mono text-xs font-bold text-foreground">
                                            {liveLoading ? '…' : formatEval(activeWhiteScore, activeIsMate, activeWhiteMateIn)}
                                        </span>
                                        <span className="text-xs font-semibold text-[#34B37B]">
                                            {variation.length > 0 ? 'Exploring Variation' : 'Position Analysis'}
                                        </span>
                                    </div>
                                    {variation.length > 0 && (
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setVariation((prev) => prev.slice(0, -1))}
                                                title="Step back in variation"
                                                className="p-1 rounded bg-[#272727] hover:bg-[#313131] text-foreground cursor-pointer"
                                            >
                                                <Undo2 size={13} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setVariation([])}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#272727] hover:bg-[#313131] text-xs font-semibold text-foreground cursor-pointer"
                                            >
                                                <RotateCcw size={12} aria-hidden="true" />
                                                Back to game
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {variation.length > 0 && (
                                    <div className="flex flex-wrap gap-1 text-xs font-mono text-muted-foreground">
                                        {variation.map((v, idx) => (
                                            <button
                                                key={`${v.san}-${idx}`}
                                                type="button"
                                                onClick={() => setVariation((prev) => prev.slice(0, idx + 1))}
                                                className="px-1.5 py-0.5 rounded bg-[#272727] hover:text-foreground cursor-pointer"
                                            >
                                                {v.san}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                <p className="text-xs text-muted-foreground font-mono truncate">
                                    {liveLoading
                                        ? 'Calculating best line…'
                                        : liveEval?.pvSan
                                          ? `Line: ${liveEval.pvSan}`
                                          : liveEval?.bestMoveSan
                                            ? `Best: ${liveEval.bestMoveSan}`
                                            : 'Make any move on the board to explore.'}
                                </p>
                            </>
                        ) : currentPly === -1 ? (
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Starting position</span>
                                <span className="font-mono">
                                    {liveEval?.pvSan ? `Line: ${liveEval.pvSan}` : 'Step forward or move a piece'}
                                </span>
                            </div>
                        ) : currentAnalyzed ? (
                            (() => {
                                const meta = CLASSIFICATION_META[currentAnalyzed.classification] || CLASSIFICATION_META.Good;
                                return (
                                    <>
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono font-bold text-sm text-foreground">
                                                    {currentAnalyzed.moveNumber}.
                                                    {currentAnalyzed.color === 'b' ? '..' : ''} {currentAnalyzed.san}
                                                </span>
                                                <span
                                                    className="px-2 py-0.5 rounded-md text-xs font-semibold"
                                                    style={{ color: meta.color, backgroundColor: meta.bg }}
                                                >
                                                    {meta.symbol} {meta.label}
                                                </span>
                                            </div>
                                            <span className="font-mono text-xs font-bold text-foreground">
                                                {formatEval(currentAnalyzed.whiteScore, currentAnalyzed.isMate, currentAnalyzed.whiteMateIn)}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                                            <span>
                                                {currentAnalyzed.classification !== 'Best' && currentAnalyzed.bestMoveSan
                                                    ? `Best was ${currentAnalyzed.bestMoveSan}`
                                                    : 'Top engine choice'}
                                            </span>
                                            {currentAnalyzed.cpLoss > 0 && (
                                                <span className="font-mono">-{Math.round(currentAnalyzed.cpLoss)} cp</span>
                                            )}
                                        </div>
                                        {currentAnalyzed.pvSan && (
                                            <p className="text-xs text-muted-foreground font-mono truncate">
                                                Line: {currentAnalyzed.pvSan}
                                            </p>
                                        )}
                                    </>
                                );
                            })()
                        ) : (
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="font-mono font-semibold text-foreground">
                                    {currentParsed?.moveNumber}.{currentParsed?.color === 'b' ? '..' : ''} {currentParsed?.san}
                                </span>
                                <span>Waiting for engine…</span>
                            </div>
                        )}
                    </div>

                    {/* Lower Panel Tabs: Moves & Summary */}
                    {pgnSource && (
                        <>
                            <div role="tablist" className="grid grid-cols-2 p-1 rounded-lg bg-[#181818] border border-[#313131]">
                                {[
                                    { id: 'moves', label: 'Moves' },
                                    { id: 'summary', label: 'Summary' },
                                ].map((t) => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={rightTab === t.id}
                                        onClick={() => setRightTab(t.id)}
                                        className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                            rightTab === t.id
                                                ? 'bg-[#272727] text-foreground'
                                                : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        {t.label}
                                    </button>
                                ))}
                            </div>

                            {rightTab === 'moves' ? (
                                <div className="max-h-72 overflow-y-auto pr-1 space-y-0.5 text-sm">
                                    {movePairs.map((row) => (
                                        <div key={row.moveNumber} className="grid grid-cols-[2.25rem_1fr_1fr] items-center gap-1">
                                            <span className="text-xs font-mono text-muted-foreground text-right pr-1.5">
                                                {row.moveNumber}.
                                            </span>
                                            {[
                                                { move: row.white, evalData: row.whiteAnalysis },
                                                { move: row.black, evalData: row.blackAnalysis },
                                            ].map((cell, idx) =>
                                                cell.move ? (
                                                    <button
                                                        key={cell.move.ply}
                                                        ref={
                                                            variation.length === 0 && currentPly === cell.move.ply
                                                                ? activeMoveElRef
                                                                : null
                                                        }
                                                        type="button"
                                                        onClick={() => jumpToPly(cell.move.ply)}
                                                        className={`flex items-center justify-between px-2 py-1 rounded-md font-mono text-xs transition-colors cursor-pointer ${
                                                            variation.length === 0 && currentPly === cell.move.ply
                                                                ? 'bg-[#34B37B]/20 text-[#34B37B] font-bold ring-1 ring-[#34B37B]/40'
                                                                : 'text-foreground hover:bg-[#272727]'
                                                        }`}
                                                    >
                                                        <span>{cell.move.san}</span>
                                                        {cell.evalData && cell.evalData.classification !== 'Good' && (
                                                            <span
                                                                className="text-[11px] font-bold"
                                                                style={{
                                                                    color: CLASSIFICATION_META[cell.evalData.classification]?.color,
                                                                }}
                                                            >
                                                                {CLASSIFICATION_META[cell.evalData.classification]?.symbol}
                                                            </span>
                                                        )}
                                                    </button>
                                                ) : (
                                                    <span key={`empty-${row.moveNumber}-${idx}`} />
                                                )
                                            )}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="grid grid-cols-2 gap-2.5">
                                        {[
                                            { side: 'White', stats: summary.white },
                                            { side: 'Black', stats: summary.black },
                                        ].map(({ side, stats }) => (
                                            <div key={side} className="bg-[#181818] border border-[#313131] rounded-xl p-3 space-y-1">
                                                <div className="text-xs text-muted-foreground font-medium">{side}</div>
                                                <div className="text-xl font-bold font-mono text-foreground">
                                                    {stats.accuracy.toFixed(1)}%
                                                </div>
                                                <div className="text-[11px] text-muted-foreground font-mono">
                                                    ACPL {stats.avgCpLoss}
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="space-y-1.5 text-xs">
                                        {Object.keys(CLASSIFICATION_META).map((cls) => {
                                            const meta = CLASSIFICATION_META[cls];
                                            const wCount = summary.white.counts[cls] || 0;
                                            const bCount = summary.black.counts[cls] || 0;
                                            if (wCount === 0 && bCount === 0) return null;
                                            return (
                                                <div
                                                    key={cls}
                                                    className="grid grid-cols-[2rem_1fr_2rem] items-center px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#313131]/60"
                                                >
                                                    <span className="font-mono font-bold text-foreground">{wCount}</span>
                                                    <span className="text-center font-semibold" style={{ color: meta.color }}>
                                                        {meta.symbol} {meta.label}
                                                    </span>
                                                    <span className="font-mono font-bold text-right text-foreground">{bCount}</span>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {summary.keyMoments.length > 0 && (
                                        <div className="space-y-1.5">
                                            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                                Key Moments
                                            </h3>
                                            {summary.keyMoments.map((km) => {
                                                const meta = CLASSIFICATION_META[km.classification];
                                                return (
                                                    <button
                                                        key={km.ply}
                                                        type="button"
                                                        onClick={() => {
                                                            jumpToPly(km.ply);
                                                            setRightTab('moves');
                                                        }}
                                                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#181818] hover:bg-[#272727] border border-[#313131] text-xs cursor-pointer transition-colors"
                                                    >
                                                        <span className="font-mono font-semibold text-foreground">
                                                            {km.moveNumber}.{km.color === 'b' ? '..' : ''} {km.san}
                                                        </span>
                                                        <span className="text-muted-foreground">
                                                            Best {km.bestMoveSan}
                                                        </span>
                                                        <span className="font-semibold" style={{ color: meta?.color }}>
                                                            {km.classification}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </aside>
            </div>
        </div>
    );
};

export default GameAnalysis;
