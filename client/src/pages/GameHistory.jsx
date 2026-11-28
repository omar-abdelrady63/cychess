import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../config/api';
import { Trophy, Calendar, Copy, Check, LineChart, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

const GameHistory = () => {
    const navigate = useNavigate();
    const [games, setGames] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [copiedGameId, setCopiedGameId] = useState(null);

    useEffect(() => {
        const fetchGames = async () => {
            setLoading(true);
            try {
                const response = await api.get(`/api/game/history?page=${page}&per_page=10`);
                setGames(response.data.games || []);
                setPagination(response.data.pagination);
            } catch (error) {
                console.error('Error fetching game history:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchGames();
    }, [page]);

    const copyPGN = async (gameId) => {
        try {
            const response = await api.get(`/api/game/${gameId}/pgn`);
            await navigator.clipboard.writeText(response.data.pgn);
            setCopiedGameId(gameId);
            setTimeout(() => setCopiedGameId(null), 2000);
        } catch (error) {
            console.error('Error copying PGN:', error);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center items-center py-24">
                <Loader2 size={32} className="animate-spin text-primary" aria-label="Loading game history" />
            </div>
        );
    }

    return (
        <div className="space-y-8 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Game History</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Export PGN records or open any finished match in Stockfish analysis.
                </p>
            </header>

            {games.length === 0 ? (
                <div className="card text-center py-12 space-y-2">
                    <p className="font-semibold text-foreground">No games recorded yet</p>
                    <p className="text-sm text-muted-foreground">
                        Finished online and saved AI matches will appear here.
                    </p>
                </div>
            ) : (
                <>
                    <div className="space-y-3">
                        {games.map((game) => {
                            const isCopied = copiedGameId === game.id;
                            return (
                                <article
                                    key={game.id}
                                    className="card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/40 transition-colors"
                                >
                                    <div className="space-y-1.5 min-w-0">
                                        <h2 className="text-base sm:text-lg font-bold text-foreground truncate">
                                            {game.white_player_username}{' '}
                                            <span className="text-muted-foreground font-normal">vs</span>{' '}
                                            {game.black_player_username}
                                        </h2>
                                        <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-muted-foreground">
                                            <span className="inline-flex items-center gap-1.5">
                                                <Trophy size={14} className="text-primary" aria-hidden="true" />
                                                <span className="capitalize font-medium text-foreground">
                                                    {game.result?.replace('_', ' ') || 'Completed'}
                                                </span>
                                            </span>
                                            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                                                <Calendar size={14} aria-hidden="true" />
                                                {new Date(game.created_at).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex gap-2.5 w-full md:w-auto shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => copyPGN(game.id)}
                                            className="btn-outline flex-1 md:flex-none"
                                        >
                                            {isCopied ? <Check size={16} className="text-primary" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                                            <span>{isCopied ? 'Copied PGN' : 'Copy PGN'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => navigate(`/game/${game.id}/analysis`)}
                                            className="btn-primary flex-1 md:flex-none"
                                        >
                                            <LineChart size={16} aria-hidden="true" />
                                            <span>Analyze</span>
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {pagination && pagination.pages > 1 && (
                        <div className="flex justify-center items-center gap-4 pt-2">
                            <button
                                type="button"
                                onClick={() => setPage((p) => p - 1)}
                                disabled={!pagination.has_prev}
                                className="btn-outline"
                            >
                                <ChevronLeft size={16} aria-hidden="true" />
                                Previous
                            </button>
                            <span className="text-muted-foreground text-sm font-mono tabular-nums">
                                Page <strong className="text-foreground">{pagination.page}</strong> of {pagination.pages}
                            </span>
                            <button
                                type="button"
                                onClick={() => setPage((p) => p + 1)}
                                disabled={!pagination.has_next}
                                className="btn-outline"
                            >
                                Next
                                <ChevronRight size={16} aria-hidden="true" />
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default GameHistory;
