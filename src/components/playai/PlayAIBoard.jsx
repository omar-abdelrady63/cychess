import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import stockfishService from '../../services/stockfish-service';
import PromotionModal from '../PromotionModal';
import { useBoardInteraction } from '../../hooks/useBoardInteraction';
import { API_URL, authHeaders } from '../../config/api';
import { playFinishSound, playMoveSound } from '../../utils/chessSounds';
import {
    Bot,
    RotateCcw,
    Flag,
    List,
    LineChart,
    Save,
    Check,
    Loader2,
    Skull,
    Trophy,
    Handshake
} from 'lucide-react';

const pickLine = (arr) => arr[Math.floor(Math.random() * arr.length)];

const PlayAIBoard = ({ level, playerColor, onChooseOpponent }) => {
    const { user } = useAuth();
    const { boardTheme, customPieces, renderPiece } = useTheme();
    const navigate = useNavigate();

    const chessRef = useRef(new Chess());
    const uciHistoryRef = useRef([]);
    const speechTimerRef = useRef(null);
    const aiMoveTimerRef = useRef(null);
    const gameSessionRef = useRef(0);
    const isAiTurnRef = useRef(false);
    const levelRef = useRef(level);
    levelRef.current = level;

    const [fen, setFen] = useState('start');
    const [turn, setTurn] = useState('white');
    const [gameStatus, setGameStatus] = useState('playing');
    const [resultMessage, setResultMessage] = useState('');
    const [movesList, setMovesList] = useState([]);
    const [isThinking, setIsThinking] = useState(false);
    const [orientation, setOrientation] = useState('white');
    const [aiSpeech, setAiSpeech] = useState('');
    const [gameSaved, setGameSaved] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [lastBotDecision, setLastBotDecision] = useState(null);

    const showSpeech = useCallback((line, duration = 3500) => {
        setAiSpeech(line);
        clearTimeout(speechTimerRef.current);
        speechTimerRef.current = setTimeout(() => setAiSpeech(''), duration);
    }, []);

    const checkGameOver = (chess) => {
        if (chess.isCheckmate()) {
            playFinishSound();
            const winner = chess.turn() === 'w' ? 'Black' : 'White';
            setResultMessage(`${winner} wins by Checkmate`);
            setGameStatus('completed');
            return true;
        }
        if (chess.isStalemate()) {
            playFinishSound();
            setResultMessage('Draw by Stalemate');
            setGameStatus('completed');
            return true;
        }
        if (chess.isDraw()) {
            playFinishSound();
            setResultMessage('Draw');
            setGameStatus('completed');
            return true;
        }
        return false;
    };

    const triggerAIMove = useCallback(
        async (activeLevel, sessionId = gameSessionRef.current) => {
            if (!activeLevel || sessionId !== gameSessionRef.current || isAiTurnRef.current) return;
            isAiTurnRef.current = true;
            setIsThinking(true);

            try {
                const chess = chessRef.current;
                const currentFen = chess.fen();
                let bestMove = null;
                let customSpeech = null;

                if (activeLevel.thinkingLines && Math.random() < (activeLevel.speechChance ?? 0.4)) {
                    showSpeech(pickLine(activeLevel.thinkingLines), (activeLevel.moveTime || 800) + 800);
                }

                const legalMoves = chess.moves({ verbose: true });
                if (legalMoves.length === 0) return;

                if (activeLevel.isCustomBot) {
                    const resp = await fetch(`${API_URL}/api/bots/${activeLevel.botId}/move`, {
                        method: 'POST',
                        headers: authHeaders(true),
                        body: JSON.stringify({
                            fen: currentFen,
                            moves_uci: uciHistoryRef.current,
                            opponent_elo: user?.rating || 1200
                        })
                    });
                    if (sessionId !== gameSessionRef.current) return;
                    const data = await resp.json().catch(() => ({}));
                    if (!resp.ok || !data.best_move) {
                        throw new Error(data.error || 'Clone bot could not generate a move.');
                    }

                    const delayMs = Math.min(1800, Math.max(300, data.think_time_ms || 600));
                    await new Promise((r) => setTimeout(r, delayMs));
                    if (sessionId !== gameSessionRef.current) return;
                    bestMove = data.best_move;
                    customSpeech = data.speech_line || null;
                    setLastBotDecision({
                        move_source: data.move_source,
                        confidence: data.confidence,
                        book_games: data.book_games,
                        top_candidates: data.top_candidates || []
                    });
                } else {
                    if (Math.random() < activeLevel.errorRate) {
                        const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
                        bestMove = randomMove.from + randomMove.to + (randomMove.promotion || '');
                    } else {
                        const result = await stockfishService.analyzePosition(currentFen, activeLevel.depth, 10000);
                        if (sessionId !== gameSessionRef.current) return;
                        bestMove = result.bestMove;
                    }

                    await new Promise((r) => setTimeout(r, activeLevel.moveTime));
                    if (sessionId !== gameSessionRef.current) return;
                }

                if (!bestMove || bestMove === '(none)') return;

                const from = bestMove.substring(0, 2);
                const to = bestMove.substring(2, 4);
                const promotion = bestMove.length > 4 ? bestMove[4] : 'q';

                const moveResult = chess.move({ from, to, promotion });
                if (!moveResult) return;

                uciHistoryRef.current.push(moveResult.from + moveResult.to + (moveResult.promotion || ''));

                if (chess.isCheckmate() || chess.isStalemate() || chess.isDraw()) {
                    playFinishSound();
                } else {
                    playMoveSound(moveResult, chess.isCheck());
                }

                setFen(chess.fen());
                setTurn(chess.turn() === 'w' ? 'white' : 'black');
                setMovesList((prev) => [
                    ...prev,
                    {
                        san: moveResult.san,
                        fen: chess.fen(),
                        move_number: Math.ceil((prev.length + 1) / 2)
                    }
                ]);

                if (customSpeech) {
                    setTimeout(() => showSpeech(customSpeech), 200);
                } else if (Math.random() < (activeLevel.speechChance ?? 0.4)) {
                    const pool =
                        activeLevel.adviceLines && Math.random() < 0.35 ? activeLevel.adviceLines : activeLevel.moveLines;
                    if (pool) setTimeout(() => showSpeech(pickLine(pool)), 200);
                }

                checkGameOver(chess);
            } catch (err) {
                if (sessionId !== gameSessionRef.current) return;
                console.error('AI move error:', err);
                setResultMessage('AI Error: ' + err.message);
                setGameStatus('completed');
            } finally {
                if (sessionId === gameSessionRef.current) {
                    setIsThinking(false);
                    isAiTurnRef.current = false;
                }
            }
        },
        [showSpeech, user?.rating]
    );

    const startMatch = useCallback(() => {
        clearTimeout(aiMoveTimerRef.current);
        clearTimeout(speechTimerRef.current);
        stockfishService.stop();

        const sessionId = ++gameSessionRef.current;
        const color =
            playerColor === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : playerColor;

        chessRef.current = new Chess();
        uciHistoryRef.current = [];
        setLastBotDecision(null);
        setFen('start');
        setTurn('white');
        setMovesList([]);
        setGameStatus('playing');
        setResultMessage('');
        setOrientation(color);
        setAiSpeech('');
        setIsThinking(false);
        isAiTurnRef.current = false;
        setGameSaved(false);

        if (color === 'black') {
            aiMoveTimerRef.current = setTimeout(() => triggerAIMove(levelRef.current, sessionId), 500);
        }
    }, [playerColor, triggerAIMove]);

    useEffect(() => {
        startMatch();
        return () => {
            clearTimeout(aiMoveTimerRef.current);
            clearTimeout(speechTimerRef.current);
            gameSessionRef.current += 1;
            isAiTurnRef.current = false;
            stockfishService.stop();
        };
    }, [startMatch]);

    const makePlayerMove = useCallback(
        (from, to, promotion = 'q') => {
            const chess = chessRef.current;
            const playerSide = orientation === 'white' ? 'w' : 'b';
            if (chess.turn() !== playerSide || gameStatus !== 'playing') return false;

            try {
                const move = chess.move({ from, to, promotion });
                if (!move) return false;

                uciHistoryRef.current.push(move.from + move.to + (move.promotion || ''));
                playMoveSound(move, chess.isCheck());

                setFen(chess.fen());
                setTurn(chess.turn() === 'w' ? 'white' : 'black');
                setMovesList((prev) => [
                    ...prev,
                    {
                        san: move.san,
                        fen: chess.fen(),
                        move_number: Math.ceil((prev.length + 1) / 2)
                    }
                ]);

                if (checkGameOver(chess)) return true;

                const sessionId = gameSessionRef.current;
                aiMoveTimerRef.current = setTimeout(() => triggerAIMove(levelRef.current, sessionId), 100);
                return true;
            } catch {
                return false;
            }
        },
        [orientation, gameStatus, triggerAIMove]
    );

    const { optionSquares, promotionMove, onDrop, onSquareClick, handlePromotion } = useBoardInteraction({
        getChess: () => chessRef.current,
        canInteract: !isThinking && gameStatus === 'playing' && turn === orientation,
        playerColor: orientation === 'white' ? 'w' : 'b',
        onMove: makePlayerMove
    });

    const handleResign = () => {
        if (gameStatus !== 'playing') return;
        if (!window.confirm('Resign this game?')) return;
        clearTimeout(aiMoveTimerRef.current);
        gameSessionRef.current += 1;
        setIsThinking(false);
        isAiTurnRef.current = false;
        stockfishService.stop();
        playFinishSound();
        setResultMessage(`${orientation === 'white' ? 'Black' : 'White'} wins by Resignation`);
        setGameStatus('completed');
    };

    const handleChooseOpponent = () => {
        clearTimeout(aiMoveTimerRef.current);
        clearTimeout(speechTimerRef.current);
        gameSessionRef.current += 1;
        setIsThinking(false);
        isAiTurnRef.current = false;
        stockfishService.stop();
        onChooseOpponent();
    };

    const buildPgn = () => {
        const chess = chessRef.current;
        const playerName = user?.username || 'You';
        const aiName = level?.label || 'AI';
        const whitePlayer = orientation === 'white' ? playerName : aiName;
        const blackPlayer = orientation === 'black' ? playerName : aiName;
        const tempChess = new Chess();
        chess.history().forEach((m) => tempChess.move(m));
        const raw = tempChess.pgn();
        return `[White "${whitePlayer}"]\n[Black "${blackPlayer}"]\n[Event "vs AI (${level?.subtitle || `${level?.rating || 'Bot'}`})"]\n\n${raw}`;
    };

    const handleAnalyze = () => {
        const pgn = buildPgn();
        const playerName = user?.username || 'You';
        const aiName = level?.label || 'AI';
        navigate('/analysis', {
            state: {
                pgn,
                white_player: orientation === 'white' ? { username: playerName } : { username: aiName },
                black_player: orientation === 'black' ? { username: playerName } : { username: aiName }
            }
        });
    };

    const handleSaveGame = async () => {
        if (gameSaved || isSaving || !user || user.isGuest) return;
        setIsSaving(true);
        try {
            const pgn = buildPgn();
            let result = 'draw';
            if (resultMessage.includes('White wins')) result = 'white_win';
            else if (resultMessage.includes('Black wins')) result = 'black_win';

            let terminationReason = 'draw';
            if (resultMessage.includes('Resign')) terminationReason = 'resignation';
            else if (resultMessage.includes('Checkmate')) terminationReason = 'checkmate';
            else if (resultMessage.includes('Stalemate')) terminationReason = 'stalemate';

            const resp = await fetch(`${API_URL}/api/game/save-ai`, {
                method: 'POST',
                headers: authHeaders(true),
                body: JSON.stringify({
                    pgn,
                    result,
                    termination_reason: terminationReason,
                    opponent_name: level?.label,
                    player_color: orientation
                })
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({}));
                throw new Error(err.error || 'Failed to save game');
            }
            setGameSaved(true);
        } catch (e) {
            console.error('Save failed', e);
        } finally {
            setIsSaving(false);
        }
    };

    const playerName = user?.username || 'You';
    const aiName = level?.label || 'AI';
    const aiTurn = turn !== orientation;
    const LevelIcon = level?.icon || Bot;

    return (
        <div className="playai-game-container pb-8">
            <PromotionModal
                isOpen={Boolean(promotionMove)}
                orientation={orientation}
                renderPiece={renderPiece}
                onSelect={handlePromotion}
                titleId="ai-promo-title"
            />

            {gameStatus === 'completed' && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ai-result-title">
                    <div className="modal-content modal-centered space-y-4">
                        <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center mx-auto">
                            {resultMessage.includes('You win') ||
                            resultMessage.includes(orientation === 'white' ? 'White wins' : 'Black wins') ? (
                                <Trophy size={24} className="text-[var(--warning)]" aria-hidden="true" />
                            ) : resultMessage.includes('Draw') ? (
                                <Handshake size={24} className="text-muted-foreground" aria-hidden="true" />
                            ) : (
                                <Skull size={24} className="text-[var(--destructive)]" aria-hidden="true" />
                            )}
                        </div>
                        <h2 id="ai-result-title" className="text-xl font-bold text-foreground">
                            {resultMessage}
                        </h2>
                        <p className="text-sm font-mono tabular-nums text-muted-foreground">
                            {movesList.length} moves played
                        </p>
                        <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 justify-center pt-2">
                            <button type="button" onClick={startMatch} className="btn-primary">
                                <RotateCcw size={16} aria-hidden="true" />
                                Rematch
                            </button>
                            <button type="button" onClick={handleAnalyze} className="btn-secondary">
                                <LineChart size={16} aria-hidden="true" />
                                Analyze
                            </button>
                            {user && !user.isGuest && (
                                <button
                                    type="button"
                                    onClick={handleSaveGame}
                                    disabled={gameSaved || isSaving}
                                    className="btn-outline"
                                >
                                    {isSaving ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                                            Saving…
                                        </>
                                    ) : gameSaved ? (
                                        <>
                                            <Check size={16} className="text-[var(--success)]" aria-hidden="true" />
                                            Saved
                                        </>
                                    ) : (
                                        <>
                                            <Save size={16} aria-hidden="true" />
                                            Save game
                                        </>
                                    )}
                                </button>
                            )}
                            <button type="button" onClick={handleChooseOpponent} className="btn-ghost">
                                <List size={16} aria-hidden="true" />
                                Opponents
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="playai-game-grid">
                <div className="playai-board-wrapper">
                    <div className="playai-player-bar">
                        <div className="playai-player-info">
                            <div className="playai-avatar-wrap">
                                {level?.avatarUrl ? (
                                    <img
                                        src={level.avatarUrl}
                                        alt={aiName}
                                        className="playai-avatar"
                                        style={{ border: `2px solid ${level?.color}`, objectFit: 'cover' }}
                                    />
                                ) : (
                                    <div
                                        className="playai-avatar"
                                        style={{ border: `2px solid ${level?.color}` }}
                                        dangerouslySetInnerHTML={{ __html: level?.avatarSvg }}
                                    />
                                )}
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="playai-player-name">
                                    <span>{aiName}</span>
                                    {level?.subtitle && (
                                        <span
                                            className="playai-difficulty-badge"
                                            style={{
                                                backgroundColor: `${level?.color}22`,
                                                color: level?.color,
                                                border: `1px solid ${level?.color}44`
                                            }}
                                        >
                                            {level.subtitle}
                                        </span>
                                    )}
                                    {level?.rating && (
                                        <span className="text-xs font-mono tabular-nums font-normal text-muted-foreground">
                                            ({level.rating})
                                        </span>
                                    )}
                                </div>
                                <div className="playai-player-sub">
                                    {isThinking && aiTurn ? (
                                        <>
                                            <Loader2 size={12} className="animate-spin text-primary" aria-hidden="true" />
                                            <span>Thinking…</span>
                                        </>
                                    ) : (
                                        'Bot'
                                    )}
                                </div>
                                {aiSpeech && <div className="playai-speech-bubble">{aiSpeech}</div>}
                            </div>
                        </div>
                    </div>

                    <div className="playai-board">
                        <Chessboard
                            position={fen}
                            onPieceDrop={onDrop}
                            onSquareClick={onSquareClick}
                            customSquareStyles={optionSquares}
                            customLightSquareStyle={{ backgroundColor: boardTheme.light }}
                            customDarkSquareStyle={{ backgroundColor: boardTheme.dark }}
                            customPieces={customPieces}
                            boardOrientation={orientation}
                            animationDuration={200}
                            arePiecesDraggable={!isThinking && gameStatus === 'playing' && turn === orientation}
                        />
                    </div>

                    <div className="playai-player-bar">
                        <div className="playai-player-info">
                            <img
                                src={user?.avatar || `https://api.dicebear.com/7.x/pixel-art/svg?seed=${playerName}`}
                                alt=""
                                className="playai-avatar border-2 border-primary"
                            />
                            <div className="min-w-0">
                                <div className="playai-player-name">
                                    {playerName}{' '}
                                    <span className="text-xs font-normal text-muted-foreground">(You)</span>
                                </div>
                                <div className="playai-player-sub font-mono tabular-nums">
                                    Elo {user?.rating || '—'}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <aside className="playai-sidebar">
                    <div className="playai-sidebar-level">
                        <LevelIcon size={18} style={{ color: level?.color }} aria-hidden="true" />
                        <span>{level?.label}</span>
                        {(level?.subtitle || level?.rating) && (
                            <span className="playai-sidebar-sublabel">
                                {level?.subtitle || level?.rating}
                            </span>
                        )}
                    </div>

                    <div className="playai-status-card">
                        {gameStatus === 'playing' ? (
                            isThinking && aiTurn ? (
                                <>
                                    <Loader2 size={16} className="animate-spin text-primary" aria-hidden="true" />
                                    <span>AI is thinking…</span>
                                </>
                            ) : (
                                <span>{turn === 'white' ? 'White' : 'Black'} to move</span>
                            )
                        ) : (
                            <span>Game over</span>
                        )}
                    </div>

                    <div className="playai-controls">
                        {gameStatus === 'playing' && (
                            <button type="button" onClick={handleResign} className="btn-danger w-full">
                                <Flag size={16} aria-hidden="true" />
                                Resign
                            </button>
                        )}
                        <button type="button" onClick={handleChooseOpponent} className="btn-outline w-full">
                            <List size={16} aria-hidden="true" />
                            Choose opponent
                        </button>
                        {gameStatus === 'completed' && (
                            <>
                                <button type="button" onClick={startMatch} className="btn-primary w-full">
                                    <RotateCcw size={16} aria-hidden="true" />
                                    Rematch
                                </button>
                                <button type="button" onClick={handleAnalyze} className="btn-secondary w-full">
                                    <LineChart size={16} aria-hidden="true" />
                                    Analyze game
                                </button>
                            </>
                        )}
                    </div>

                    {level?.isCustomBot && lastBotDecision && (
                        <div className="playai-telemetry-card">
                            <div className="playai-telemetry-head">
                                <span>
                                    {lastBotDecision.move_source === 'opening_book'
                                        ? 'Personal Opening Book'
                                        : 'Maia-2 Neural Clone'}
                                </span>
                                <span className="playai-telemetry-conf">
                                    {Math.round((lastBotDecision.confidence || 0) * 100)}%
                                </span>
                            </div>
                            {lastBotDecision.top_candidates?.length > 0 && (
                                <div className="playai-telemetry-cands">
                                    {lastBotDecision.top_candidates.slice(0, 3).map((c) => (
                                        <span key={c.uci} className="playai-cand-pill">
                                            {c.san} {Math.round((c.prob || 0) * 100)}%
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {movesList.length > 0 && (
                        <div className="playai-moves-section">
                            <h4>Moves</h4>
                            <div className="playai-moves-grid">
                                {movesList.map((m, i) => (
                                    <div key={i} className="playai-move-item">
                                        {i % 2 === 0 && <span className="playai-move-num">{m.move_number}.</span>}
                                        <span>{m.san}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </aside>
            </div>
        </div>
    );
};

export default PlayAIBoard;
