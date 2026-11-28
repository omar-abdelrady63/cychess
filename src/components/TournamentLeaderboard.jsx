import { Trophy, Flame } from 'lucide-react';

const TournamentLeaderboard = ({ participants = [], currentUserId, highlightUser = true }) => {
    const sortedParticipants = [...participants].sort((a, b) => {
        if (b.total_points !== a.total_points) return b.total_points - a.total_points;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.draws - a.draws;
    });

    return (
        <div className="h-full flex flex-col">
            <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Trophy size={18} className="text-primary" aria-hidden="true" />
                    Standings
                </h3>
                <span className="text-xs text-muted-foreground font-mono tabular-nums">
                    {sortedParticipants.length} players
                </span>
            </div>

            {sortedParticipants.length === 0 ? (
                <div className="text-center py-8 text-sm text-muted-foreground">
                    No participants yet
                </div>
            ) : (
                <div className="flex-1 overflow-y-auto divide-y divide-border">
                    {sortedParticipants.map((participant, index) => {
                        const isCurrentUser =
                            participant.user?.id === currentUserId || participant.user?._id === currentUserId;
                        const rank = index + 1;

                        const rankBadgeStyle =
                            rank === 1
                                ? 'bg-[#E5A94E] text-[#171007]'
                                : rank === 2
                                    ? 'bg-[#94A3B8] text-[#0B0F17]'
                                    : rank === 3
                                        ? 'bg-[#C27D4E] text-[#171007]'
                                        : 'bg-surface-elevated text-muted-foreground border border-border';

                        return (
                            <div
                                key={participant.id}
                                className={`py-3 px-2.5 flex items-center gap-3 rounded-lg transition-colors ${
                                    highlightUser && isCurrentUser ? 'bg-[var(--accent-soft)]' : ''
                                }`}
                            >
                                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold font-mono tabular-nums shrink-0 ${rankBadgeStyle}`}>
                                    {rank}
                                </div>

                                <div className="flex-1 min-w-0">
                                    <div className={`text-sm truncate flex items-center gap-1.5 ${isCurrentUser ? 'font-bold text-foreground' : 'font-medium text-foreground'}`}>
                                        <span className="truncate">{participant.user?.username}</span>
                                        {isCurrentUser && (
                                            <span className="text-xs text-primary font-semibold shrink-0">(You)</span>
                                        )}
                                        {participant.streak >= 2 && (
                                            <span
                                                title={`Win streak (${participant.streak}) - 2x points active`}
                                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--warning)_16%,transparent)] text-[var(--warning)] text-[11px] font-mono shrink-0"
                                            >
                                                <Flame size={11} aria-hidden="true" />
                                                {participant.streak}
                                            </span>
                                        )}
                                        {participant.is_paused && (
                                            <span className="px-1.5 py-0.5 rounded border border-border text-[10px] text-muted-foreground shrink-0">
                                                Paused
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-xs text-muted-foreground font-mono tabular-nums">
                                        {participant.wins}W · {participant.draws}D · {participant.losses}L
                                    </div>
                                </div>

                                <div className="text-base font-bold font-mono tabular-nums text-primary shrink-0">
                                    {participant.total_points}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default TournamentLeaderboard;
