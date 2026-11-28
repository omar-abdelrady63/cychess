import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import ChatBox from '../components/ChatBox';
import TournamentLeaderboard from '../components/TournamentLeaderboard';
import PromotionModal from '../components/PromotionModal';
import { useBoardInteraction } from '../hooks/useBoardInteraction';
import { api, profilePath } from '../config/api';
import { playFinishSound, playMoveSound, playNotifySound } from '../utils/chessSounds';
import {
    Eye,
    ArrowLeft,
    RotateCcw,
    Copy,
    Check,
    LineChart,
    Flag,
    Handshake,
    AlertTriangle,
    Trophy,
    Forward,
    Plus,
    X,
    Loader2
} from 'lucide-react';
import '../styles/Game.css';

const getAvatar = (username) => `https://api.dicebear.com/7.x/pixel-art/svg?seed=${username}`;

const ChessTimer = ({ time, isTurn, onExpire }) => {
    const [displayTime, setDisplayTime] = useState(time);
    const expiredRef = useRef(false);

    useEffect(() => setDisplayTime(time), [time]);

    useEffect(() => {
        if (!isTurn || time > 0) {
            expiredRef.current = false;
        }
    }, [isTurn, time]);

    useEffect(() => {
        if (!isTurn) return undefined;
        const interval = setInterval(() => {
            setDisplayTime((prev) => Math.max(0, prev - 1));
        }, 1000);
        return () => clearInterval(interval);
    }, [isTurn]);

    useEffect(() => {
        if (isTurn && displayTime <= 0 && !expiredRef.current) {
            expiredRef.current = true;
            onExpire?.();
        }
    }, [isTurn, displayTime, onExpire]);

    const formatTime = (s) => {
        const mins = Math.floor(s / 60);
        const secs = Math.floor(s % 60);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };

    const timerClass = isTurn
        ? displayTime < 30
            ? 'timer low-timer'
            : 'timer active-timer'
        : 'timer';

    return <div className={timerClass}>{formatTime(displayTime)}</div>;
};

const AbandonmentTimer = ({ seconds, reason }) => {
    const [count, setCount] = useState(seconds);

    useEffect(() => {
        setCount(seconds);
    }, [seconds]);

    useEffect(() => {
        const interval = setInterval(() => setCount((c) => Math.max(0, c - 1)), 1000);
        return () => clearInterval(interval);
    }, []);

    const reasonText = reason === 'disconnect' ? 'Auto-resign in' : 'Auto-forfeit in';

    return (
        <span className="text-xs font-mono font-semibold text-[var(--destructive)] shrink-0 tabular-nums">
            {reasonText} {count}s
        </span>
    );
};

const GameRoom = ({ roomId }) => {
    const { socket, isConnected } = useSocket();
    const { user } = useAuth();
    const { boardTheme, customPieces, renderPiece } = useTheme();
    const navigate = useNavigate();

    const [searchParams] = useSearchParams();
    const isSpectatorFromURL = searchParams.get('spectate') === 'true';
    const tournamentId = searchParams.get('tournamentId');
    const [isSpectator, setIsSpectator] = useState(isSpectatorFromURL);

    const [showTournamentModal, setShowTournamentModal] = useState(false);
    const [leaderboard, setLeaderboard] = useState([]);
    const [isTournamentAdmin, setIsTournamentAdmin] = useState(false);
    const [isRoundComplete, setIsRoundComplete] = useState(false);
    const [advancingRound, setAdvancingRound] = useState(false);

    const [game, setGame] = useState(null);
    const [chess] = useState(new Chess());
    const [fen, setFen] = useState('start');
    const [orientation, setOrientation] = useState('white');
    const [loading, setLoading] = useState(true);
    const [whiteTime, setWhiteTime] = useState(600);
    const [blackTime, setBlackTime] = useState(600);
    const [turn, setTurn] = useState('white');
    const [gameStatus, setGameStatus] = useState('waiting');
    const [resultMessage, setResultMessage] = useState('');

    const [friends, setFriends] = useState([]);
    const [inviteStatus, setInviteStatus] = useState('');
    const [drawOffered, setDrawOffered] = useState(false);
    const [pgnCopied, setPgnCopied] = useState(false);

    const [abandonmentWarning, setAbandonmentWarning] = useState(null);

    const [reviewMode, setReviewMode] = useState(false);
    const [reviewMoveIndex, setReviewMoveIndex] = useState(null);
    const [movesList, setMovesList] = useState([]);

    const [chatMessages, setChatMessages] = useState([]);

    const lastInteractionRef = useRef(Date.now());
    const abandonedSentRef = useRef(false);
    const inactivityWarningSentRef = useRef(false);
    const [inactivityWarning, setInactivityWarning] = useState(null);

    useEffect(() => {
        abandonedSentRef.current = false;
    }, [roomId]);

    useEffect(() => {
        if (gameStatus === 'active' && turn === orientation) {
            lastInteractionRef.current = Date.now();
            setInactivityWarning(null);
        }
    }, [roomId, gameStatus, turn, orientation]);

    useEffect(() => {
        const updateInteraction = () => {
            lastInteractionRef.current = Date.now();
            setInactivityWarning((prev) => (prev === null ? prev : null));
        };

        window.addEventListener('mousemove', updateInteraction);
        window.addEventListener('mousedown', updateInteraction);
        window.addEventListener('keypress', updateInteraction);
        window.addEventListener('touchstart', updateInteraction);
        window.addEventListener('click', updateInteraction);

        return () => {
            window.removeEventListener('mousemove', updateInteraction);
            window.removeEventListener('mousedown', updateInteraction);
            window.removeEventListener('keypress', updateInteraction);
            window.removeEventListener('touchstart', updateInteraction);
            window.removeEventListener('click', updateInteraction);
        };
    }, []);

    useEffect(() => {
        const checkInactivity = setInterval(() => {
            if (!socket || isSpectator || gameStatus !== 'active' || turn !== orientation) {
                if (inactivityWarningSentRef.current) {
                    inactivityWarningSentRef.current = false;
                    socket?.emit('active_inactivity_end', { room_id: roomId });
                }
                setInactivityWarning(null);
                return;
            }

            const now = Date.now();
            const elapsed = now - lastInteractionRef.current;
            const initialMs = (game?.time_control?.initial || 600) * 1000;
            const abandonmentThreshold = Math.max(70000, Math.min(300000, Math.round(initialMs / 3)));
            const inactivityThreshold = Math.max(10000, abandonmentThreshold - 60000);

            if (elapsed > abandonmentThreshold) {
                if (!abandonedSentRef.current) {
                    abandonedSentRef.current = true;
                    socket.emit('client_game_abandoned', { room_id: roomId });
                }
            } else if (elapsed > inactivityThreshold) {
                const remaining = Math.ceil((abandonmentThreshold - elapsed) / 1000);
                setInactivityWarning(remaining);

                if (!inactivityWarningSentRef.current) {
                    inactivityWarningSentRef.current = true;
                    socket.emit('active_inactivity_start', { room_id: roomId });
                }
            } else if (inactivityWarningSentRef.current) {
                inactivityWarningSentRef.current = false;
                socket.emit('active_inactivity_end', { room_id: roomId });
            }
        }, 1000);

        return () => clearInterval(checkInactivity);
    }, [gameStatus, turn, orientation, isSpectator, roomId, socket, game?.time_control?.initial]);

    useEffect(() => {
        const initGame = async () => {
            try {
                const { data } = await api.get(`/api/game/${roomId}`);
                const g = data.game;

                setGame(g);
                setFen(g.fen);
                setTurn(g.current_turn);
                setWhiteTime(g.white_time);
                setBlackTime(g.black_time);
                setGameStatus(g.status);
                chess.load(g.fen);

                const currentUserId = user?.id || user?._id;
                const whitePlayerId = g.white_player?._id || g.white_player;
                const blackPlayerId = g.black_player?._id || g.black_player;

                let userSide = 'spectator';
                let isPlayer = false;

                if (currentUserId) {
                    if (whitePlayerId && whitePlayerId.toString() === currentUserId.toString()) {
                        userSide = 'white';
                        isPlayer = true;
                    } else if (blackPlayerId && blackPlayerId.toString() === currentUserId.toString()) {
                        userSide = 'black';
                        isPlayer = true;
                    }
                }

                if (isPlayer) {
                    setIsSpectator(false);
                    setOrientation(userSide);
                } else if (!isSpectatorFromURL && g.status === 'waiting' && (!g.white_player || !g.black_player)) {
                    const joinRes = await api.post('/api/game/join', { room_id: roomId });
                    if (joinRes.data.success) {
                        userSide = joinRes.data.your_color;
                        const updated = await api.get(`/api/game/${roomId}`);
                        setGame(updated.data.game);
                        setIsSpectator(false);
                        setOrientation(userSide);
                    } else {
                        setIsSpectator(true);
                        setOrientation('white');
                    }
                } else {
                    setIsSpectator(true);
                    setOrientation('white');
                }

                if (userSide === 'black') setOrientation('black');
                setLoading(false);
            } catch (error) {
                console.error('Game Load Error:', error);
                navigate('/');
            }
        };

        if (user) initGame();
        fetchFriends();
        fetchMoves();
    }, [roomId, user, navigate]);

    useEffect(() => {
        if (tournamentId && gameStatus === 'completed') {
            setShowTournamentModal(true);
            fetchTournamentDetails();
        }
    }, [gameStatus, tournamentId]);

    const fetchTournamentDetails = async () => {
        if (!tournamentId) return;
        try {
            const lbRes = await api.get(`/api/tournament/${tournamentId}/leaderboard`);
            setLeaderboard(
                lbRes.data.leaderboard.map((item) => ({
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

            const tRes = await api.get(`/api/tournament/${tournamentId}`);
            const t = tRes.data.tournament;
            const currentUserId = user?.id || user?._id;
            const adminId = t.admin?.id || t.admin?._id || t.admin;
            setIsTournamentAdmin(adminId === currentUserId && t.format !== 'arena');

            const roundMatches = tRes.data.current_matches;
            setIsRoundComplete(roundMatches.every((m) => m.status === 'completed'));
        } catch (error) {
            console.error('Error fetching tournament details:', error);
        }
    };

    const handleTournamentNextRound = async () => {
        setAdvancingRound(true);
        try {
            await api.post(`/api/tournament/${tournamentId}/next-round`);
        } catch (err) {
            console.error(err);
            setAdvancingRound(false);
        }
    };

    useEffect(() => {
        if (!socket || !isConnected) return;

        if (isSpectator) {
            socket.emit('spectate_game', { room_id: roomId });
        } else {
            socket.emit('join_game', { room_id: roomId });
        }

        const handleMoveMade = (data) => {
            let moveAttempt = null;
            try {
                moveAttempt = chess.move(data.move, { sloppy: true });
            } catch {
                // ignore
            }

            chess.load(data.fen);
            setFen(data.fen);
            setTurn(data.current_turn);
            setWhiteTime(data.white_time);
            setBlackTime(data.black_time);

            setMovesList((prev) => [
                ...prev,
                {
                    move_number: prev.length + 1,
                    san: data.san,
                    uci: data.move,
                    fen: data.fen
                }
            ]);

            if (data.new_ratings) {
                setGame((prev) => ({
                    ...prev,
                    white_player: { ...prev.white_player, rating: data.new_ratings.white_new_rating },
                    black_player: { ...prev.black_player, rating: data.new_ratings.black_new_rating }
                }));
            }

            if (data.game_over) {
                playFinishSound();
                setGameStatus('completed');
                handleGameOver(data.result, data.termination_reason);
            } else {
                playMoveSound(moveAttempt, chess.isCheck());
            }
        };

        const handleGameOverEvent = (data) => {
            playFinishSound();
            setGameStatus('completed');

            if (data.new_ratings) {
                setGame((prev) => ({
                    ...prev,
                    white_player: { ...prev.white_player, rating: data.new_ratings.white_new_rating },
                    black_player: { ...prev.black_player, rating: data.new_ratings.black_new_rating }
                }));
            }

            handleGameOver(data.result, data.reason);
        };

        const handlePlayerJoined = (data) => {
            playNotifySound();
            setGame((prev) => ({
                ...prev,
                white_player: data.white_player,
                black_player: data.black_player,
                status: data.game_status
            }));
            if (data.game_status === 'active') setGameStatus('active');
        };

        socket.on('move_made', handleMoveMade);
        socket.on('game_over', handleGameOverEvent);
        socket.on('player_joined', handlePlayerJoined);
        socket.on('game_start', (data) => {
            setGame((prev) => ({
                ...prev,
                white_player: data.white_player,
                black_player: data.black_player,
                status: 'active',
                white_time: data.white_time,
                black_time: data.black_time
            }));
            setWhiteTime(data.white_time);
            setBlackTime(data.black_time);
            setGameStatus('active');
            setAbandonmentWarning(null);
        });

        socket.on('abandonment_warning', (data) => {
            setAbandonmentWarning({
                player_color: data.player_color,
                seconds: data.seconds_remaining,
                reason: 'disconnect'
            });
        });

        socket.on('abandonment_canceled', () => setAbandonmentWarning(null));

        socket.on('opponent_inactivity_warning', (data) => {
            setAbandonmentWarning({
                player_color: data?.player_color || turn,
                seconds: 59,
                reason: 'inactivity'
            });
        });

        socket.on('opponent_inactivity_canceled', () => setAbandonmentWarning(null));

        socket.on('spectator_joined', (data) => {
            setGame((prev) => ({
                ...prev,
                white_player: data.white_player,
                black_player: data.black_player,
                status: data.game_status
            }));
            setFen(data.fen);
            setWhiteTime(data.white_time);
            setBlackTime(data.black_time);
            setTurn(data.current_turn);
            setGameStatus(data.game_status);
            if (data.result) {
                handleGameOver(data.result, data.termination_reason);
            }
        });

        socket.on('match_started', (data) => {
            if (data.tournament_id === tournamentId) {
                navigate(`/game/${data.room_id}?tournamentId=${tournamentId}`);
            }
        });

        return () => {
            if (isSpectator) {
                socket.emit('leave_spectate', { room_id: roomId });
            }
            socket.off('move_made', handleMoveMade);
            socket.off('game_over', handleGameOverEvent);
            socket.off('player_joined', handlePlayerJoined);
            socket.off('game_start');
            socket.off('abandonment_warning');
            socket.off('abandonment_canceled');
            socket.off('opponent_inactivity_warning');
            socket.off('opponent_inactivity_canceled');
            socket.off('spectator_joined');
            socket.off('match_started');
        };
    }, [socket, isConnected, roomId, chess, isSpectator, tournamentId, navigate]);

    useEffect(() => {
        if (!socket) return;

        socket.on('chat_message', (data) => setChatMessages((prev) => [...prev, data]));
        socket.on('chat_system_message', (data) => setChatMessages((prev) => [...prev, data]));

        return () => {
            socket.off('chat_message');
            socket.off('chat_system_message');
        };
    }, [socket]);

    const handleSendMessage = (message) => {
        if (socket && message.trim()) {
            socket.emit('send_chat_message', {
                room_id: roomId,
                message: message.trim()
            });
        }
    };

    useEffect(() => {
        if (!socket) return;
        socket.on('draw_offered', (data) => {
            const currentUserId = user?.id || user?._id;
            if (data?.sender_id && (!currentUserId || String(data.sender_id) !== String(currentUserId))) {
                setDrawOffered(true);
            }
        });
        return () => socket.off('draw_offered');
    }, [socket, user]);

    const handleGameOver = (result, reason) => {
        let msg = '';
        if (result === 'draw') msg = `Game drawn by ${reason}`;
        else if (result === 'white_win') msg = `White wins by ${reason}`;
        else if (result === 'black_win') msg = `Black wins by ${reason}`;
        setResultMessage(msg);
        setAbandonmentWarning(null);
    };

    const makeMove = useCallback(
        (sourceSquare, targetSquare, promotion = 'q') => {
            try {
                const move = chess.move({ from: sourceSquare, to: targetSquare, promotion });
                if (!move) return false;
                setFen(chess.fen());
                setTurn(chess.turn() === 'w' ? 'white' : 'black');

                socket.emit('make_move', {
                    room_id: roomId,
                    move: move.from + move.to + (move.promotion || '')
                });
                return true;
            } catch {
                return false;
            }
        },
        [chess, roomId, socket]
    );

    const { optionSquares, promotionMove, onDrop, onSquareClick, handlePromotion } = useBoardInteraction({
        getChess: () => chess,
        canInteract: !isSpectator && !reviewMode && gameStatus === 'active' && turn === orientation,
        playerColor: orientation === 'white' ? 'w' : 'b',
        onMove: makeMove
    });

    const handleResign = () => {
        if (gameStatus === 'completed') return;
        if (window.confirm('Resign this match?')) {
            socket.emit('resign', { room_id: roomId });
        }
    };

    const handleOfferDraw = () => {
        if (gameStatus === 'completed') return;
        socket.emit('offer_draw', { room_id: roomId });
    };

    const copyPGN = async () => {
        try {
            const response = await api.get(`/api/game/${game.id}/pgn`);
            await navigator.clipboard.writeText(response.data.pgn);
            setPgnCopied(true);
            setTimeout(() => setPgnCopied(false), 2000);
        } catch (error) {
            console.error('Error copying PGN:', error);
        }
    };

    const fetchFriends = async () => {
        try {
            const res = await api.get('/api/friends');
            setFriends(res.data.friends || []);
        } catch (e) {
            console.error(e);
        }
    };

    const fetchMoves = async () => {
        try {
            const res = await api.get(`/api/game/${roomId}/moves`);
            setMovesList(res.data.moves || []);
        } catch (e) {
            console.error('Error fetching moves:', e);
        }
    };

    const handleInvite = async (friendId) => {
        setInviteStatus('Sending invite…');
        try {
            await api.post(`/api/game/invite/${friendId}`, { room_id: roomId });
            setInviteStatus('Invite sent');
            setTimeout(() => setInviteStatus(''), 2000);
        } catch {
            setInviteStatus('Failed to send invite');
        }
    };

    const handleAcceptDraw = () => {
        socket.emit('accept_draw', { room_id: roomId });
        setDrawOffered(false);
    };

    const handleDeclineDraw = () => {
        setDrawOffered(false);
    };

    const handleMoveClick = (index) => {
        if (index < 0 || index >= movesList.length) return;
        const move = movesList[index];
        setReviewMode(true);
        setReviewMoveIndex(index);
        setFen(move.fen);
    };

    const handleBackToLive = () => {
        setReviewMode(false);
        setReviewMoveIndex(null);
        setFen(chess.fen());
    };

    const topSide = orientation === 'black' ? 'white' : 'black';
    const bottomSide = orientation === 'black' ? 'black' : 'white';

    const renderPlayerBar = (side, posClass) => {
        const player = side === 'white' ? game?.white_player : game?.black_player;
        const time = side === 'white' ? whiteTime : blackTime;
        const fallbackName = side === 'white' ? 'White' : 'Black';

        return (
            <div className={`player-info ${posClass}`}>
                <div
                    className="avatar-row"
                    onClick={() => player?.username && window.open(profilePath(player), '_blank')}
                    style={{ cursor: player?.username ? 'pointer' : 'default' }}
                >
                    <img
                        src={player?.avatar || getAvatar(player?.username || fallbackName)}
                        alt=""
                        className="avatar-sm"
                        crossOrigin="anonymous"
                    />
                    <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">
                            {player?.username || 'Waiting for opponent…'}
                            {!isSpectator && orientation === side ? ' (You)' : ''}
                        </div>
                        {player?.rating && (
                            <div className="text-xs font-mono tabular-nums text-muted-foreground">
                                Elo {player.rating}
                            </div>
                        )}
                    </div>
                    {abandonmentWarning && abandonmentWarning.player_color === side && (
                        <AbandonmentTimer seconds={abandonmentWarning.seconds} reason={abandonmentWarning.reason} />
                    )}
                </div>
                <ChessTimer
                    time={time}
                    isTurn={gameStatus === 'active' && turn === side}
                    onExpire={() => {
                        if (!isSpectator && gameStatus === 'active' && socket) {
                            socket.emit('claim_timeout', { room_id: roomId });
                        }
                    }}
                />
            </div>
        );
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
                <Loader2 size={32} className="animate-spin text-primary" aria-hidden="true" />
                <p className="text-sm">Loading board…</p>
            </div>
        );
    }

    return (
        <div className="game-container pb-8">
            <PromotionModal
                isOpen={Boolean(promotionMove)}
                orientation={orientation}
                renderPiece={renderPiece}
                onSelect={handlePromotion}
                titleId="promo-title"
            />

            {inactivityWarning && (
                <div className="modal-overlay" role="alertdialog" aria-modal="true" aria-labelledby="inactivity-title">
                    <div className="modal-content modal-centered border-2 border-[var(--destructive)] space-y-3">
                        <div className="flex items-center justify-center gap-2 text-[var(--destructive)]">
                            <AlertTriangle size={22} aria-hidden="true" />
                            <h3 id="inactivity-title" className="text-lg font-bold">Inactivity warning</h3>
                        </div>
                        <p className="text-sm text-foreground">No interaction detected on your turn.</p>
                        <p className="text-lg font-mono font-bold tabular-nums text-[var(--destructive)]">
                            Auto-forfeit in {inactivityWarning}s
                        </p>
                        <p className="text-xs text-muted-foreground">Move your cursor or tap to continue playing.</p>
                    </div>
                </div>
            )}

            {showTournamentModal && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="tourn-standings-title">
                    <div className="modal-content max-w-lg max-h-[85vh] overflow-y-auto space-y-5">
                        <div className="flex justify-between items-center pb-3 border-b border-border">
                            <h2 id="tourn-standings-title" className="text-lg font-bold text-foreground">
                                Tournament standings
                            </h2>
                            <button
                                type="button"
                                onClick={() => setShowTournamentModal(false)}
                                aria-label="Close standings"
                                className="w-9 h-9 rounded-lg border border-border hover:bg-surface-elevated text-muted-foreground hover:text-foreground inline-flex items-center justify-center"
                            >
                                <X size={18} aria-hidden="true" />
                            </button>
                        </div>

                        <div className="h-72 border border-border rounded-xl p-3 bg-background overflow-y-auto">
                            <TournamentLeaderboard participants={leaderboard} currentUserId={user?.id} />
                        </div>

                        <div className="flex flex-col gap-2.5">
                            {isTournamentAdmin && (
                                <button
                                    type="button"
                                    onClick={handleTournamentNextRound}
                                    className="btn-primary w-full"
                                    disabled={!isRoundComplete || advancingRound}
                                >
                                    {advancingRound ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                                            Starting next round…
                                        </>
                                    ) : (
                                        <>
                                            <Forward size={16} aria-hidden="true" />
                                            Start next round
                                        </>
                                    )}
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => navigate(`/tournament/${tournamentId}`)}
                                className="btn-secondary w-full"
                            >
                                <Trophy size={16} aria-hidden="true" />
                                Back to tournament
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {drawOffered && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="draw-offer-title">
                    <div className="modal-content modal-centered">
                        <h3 id="draw-offer-title" className="text-lg font-bold text-foreground">
                            Opponent offers a draw
                        </h3>
                        <div className="modal-actions">
                            <button type="button" onClick={handleAcceptDraw} className="btn-primary">
                                Accept draw
                            </button>
                            <button type="button" onClick={handleDeclineDraw} className="btn-outline">
                                Decline
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="game-grid">
                <div className="board-wrapper">
                    {renderPlayerBar(topSide, 'top')}

                    <div className="board-frame">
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
                        />
                    </div>

                    {renderPlayerBar(bottomSide, 'bottom')}
                </div>

                <aside className="sidebar">
                    <div className="game-status-card space-y-2.5">
                        <h2>
                            {gameStatus === 'active'
                                ? `${turn === 'white' ? 'White' : 'Black'} to move`
                                : gameStatus === 'waiting'
                                    ? 'Waiting for opponent'
                                    : 'Match completed'}
                        </h2>

                        {isSpectator && (
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-background border border-border text-xs font-medium text-[var(--info)]">
                                <Eye size={14} aria-hidden="true" />
                                <span>Spectator mode</span>
                            </div>
                        )}

                        {tournamentId && (
                            <button
                                type="button"
                                onClick={() => navigate(`/tournament/${tournamentId}`)}
                                className="btn-outline w-full text-xs min-h-[36px]"
                            >
                                <ArrowLeft size={14} aria-hidden="true" />
                                Back to tournament
                            </button>
                        )}

                        {resultMessage && <div className="result-alert">{resultMessage}</div>}
                    </div>

                    {((!isSpectator && gameStatus === 'active') || gameStatus === 'completed') && (
                        <div className="controls">
                            {!isSpectator && gameStatus === 'active' && (
                                <>
                                    <button type="button" onClick={handleResign} className="btn-danger">
                                        <Flag size={15} aria-hidden="true" />
                                        Resign
                                    </button>
                                    <button type="button" onClick={handleOfferDraw} className="btn-secondary">
                                        <Handshake size={15} aria-hidden="true" />
                                        Offer draw
                                    </button>
                                </>
                            )}
                            {gameStatus === 'completed' && (
                                <>
                                    <button type="button" onClick={copyPGN} className="btn-outline">
                                        {pgnCopied ? <Check size={15} className="text-primary" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                                        {pgnCopied ? 'Copied' : 'Copy PGN'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/game/${game.id}/analysis`)}
                                        className="btn-primary"
                                    >
                                        <LineChart size={15} aria-hidden="true" />
                                        Analyze
                                    </button>
                                </>
                            )}
                        </div>
                    )}

                    {movesList.length > 0 && (
                        <div className="moves-section">
                            <div className="moves-header">
                                <h3>Moves</h3>
                                {reviewMode && (
                                    <button type="button" onClick={handleBackToLive} className="btn-back-live">
                                        <RotateCcw size={12} aria-hidden="true" />
                                        Live
                                    </button>
                                )}
                            </div>
                            <div className="moves-grid">
                                {movesList.map((move, index) => (
                                    <button
                                        key={index}
                                        type="button"
                                        onClick={() => handleMoveClick(index)}
                                        className={`move-btn ${reviewMoveIndex === index ? 'active' : ''}`}
                                    >
                                        {move.move_number}. {move.san}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {gameStatus === 'waiting' && (
                        <div className="invite-section">
                            <div className="flex items-center justify-between mb-2">
                                <h3>Invite friends</h3>
                                {inviteStatus && <span className="text-xs text-primary font-medium">{inviteStatus}</span>}
                            </div>
                            <div className="friends-list">
                                {friends.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">No friends available to invite.</p>
                                ) : (
                                    friends.map((f) => (
                                        <div key={f.id} className="friend-item">
                                            <span className="truncate font-medium">{f.username}</span>
                                            <button
                                                type="button"
                                                onClick={() => handleInvite(f.id)}
                                                className="btn-outline min-h-[30px] px-2.5 py-1 text-xs"
                                                aria-label={`Invite ${f.username}`}
                                            >
                                                <Plus size={13} aria-hidden="true" />
                                                Invite
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    <ChatBox
                        messages={chatMessages}
                        onSendMessage={handleSendMessage}
                        isSpectator={isSpectator}
                        currentUser={user}
                    />
                </aside>
            </div>
        </div>
    );
};

const Game = () => {
    const { roomId } = useParams();
    return <GameRoom key={roomId} roomId={roomId} />;
};

export default Game;
