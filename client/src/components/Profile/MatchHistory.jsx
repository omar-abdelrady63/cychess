import { useNavigate } from 'react-router-dom';
import { Play, Calendar, Trophy, XCircle, MinusCircle } from 'lucide-react';
import { profilePath } from '../../config/api';

const MatchHistory = ({ history }) => {
    const navigate = useNavigate();

    if (!history || history.length === 0) {
        return (
            <div className="text-center py-12 text-muted-foreground text-sm">
                <p>No matches played yet.</p>
            </div>
        );
    }

    const getResultBadge = (result) => {
        switch (result) {
            case 'win':
                return {
                    icon: <Trophy size={15} aria-hidden="true" />,
                    text: 'Win',
                    cls: 'text-[var(--success)] bg-[color-mix(in_srgb,var(--success)_14%,transparent)]'
                };
            case 'loss':
                return {
                    icon: <XCircle size={15} aria-hidden="true" />,
                    text: 'Loss',
                    cls: 'text-[var(--destructive)] bg-[color-mix(in_srgb,var(--destructive)_14%,transparent)]'
                };
            default:
                return {
                    icon: <MinusCircle size={15} aria-hidden="true" />,
                    text: 'Draw',
                    cls: 'text-muted-foreground bg-surface-elevated'
                };
        }
    };

    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
    };

    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="text-muted-foreground text-xs border-b border-border bg-background/50">
                        <th className="p-4 font-semibold">Result</th>
                        <th className="p-4 font-semibold">Opponent</th>
                        <th className="p-4 font-semibold">Date</th>
                        <th className="p-4 font-semibold hidden md:table-cell">Moves</th>
                        <th className="p-4 font-semibold text-right">Action</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-border">
                    {history.map((game) => {
                        const badge = getResultBadge(game.result);
                        return (
                            <tr key={game.id} className="hover:bg-surface-elevated/60 transition-colors">
                                <td className="p-4">
                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${badge.cls}`}>
                                        {badge.icon}
                                        {badge.text}
                                    </span>
                                </td>
                                <td className="p-4">
                                    <div
                                        className={`flex items-center gap-3 ${game.is_ai ? '' : 'cursor-pointer hover:opacity-80 transition-opacity'}`}
                                        onClick={() => !game.is_ai && navigate(profilePath(game.opponent))}
                                    >
                                        <div className="w-8 h-8 rounded-full bg-surface-elevated border border-border overflow-hidden shrink-0">
                                            <img
                                                src={game.opponent.avatar || `https://ui-avatars.com/api/?name=${game.opponent.username}&background=random`}
                                                alt=""
                                                className="w-full h-full object-cover"
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="font-semibold text-sm text-foreground truncate">
                                                {game.opponent.username}
                                            </div>
                                            <div className="text-xs font-mono tabular-nums text-muted-foreground">
                                                {game.opponent.rating}
                                            </div>
                                        </div>
                                    </div>
                                </td>
                                <td className="p-4 text-muted-foreground text-xs sm:text-sm">
                                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                                        <Calendar size={14} aria-hidden="true" />
                                        {formatDate(game.date)}
                                    </span>
                                </td>
                                <td className="p-4 text-muted-foreground text-sm hidden md:table-cell font-mono tabular-nums">
                                    {game.moves_count}
                                </td>
                                <td className="p-4 text-right">
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/game/${game.room_id}`)}
                                        className="btn-outline min-h-[36px] px-3 py-1 text-xs"
                                    >
                                        <Play size={13} aria-hidden="true" />
                                        View game
                                    </button>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

export default MatchHistory;
