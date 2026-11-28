import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, UserCheck, Clock, Calendar, Bot, Dna } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { userHandle } from '../../config/api';

const ProfileHeader = ({ user, friendStatus, onFriendAction, playerBot = null }) => {
    const { user: currentUser } = useAuth();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);

    const handleFriendAction = async () => {
        if (!currentUser) return;
        setLoading(true);
        try {
            await onFriendAction();
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    };

    const getFriendButton = () => {
        if (!currentUser || friendStatus === 'self' || String(currentUser.id || currentUser._id) === String(user.id)) {
            return null;
        }

        switch (friendStatus) {
            case 'friends':
                return (
                    <button type="button" className="btn-outline cursor-default opacity-80" disabled>
                        <UserCheck size={17} className="text-[var(--success)]" aria-hidden="true" />
                        <span>Friends</span>
                    </button>
                );
            case 'sent':
                return (
                    <button type="button" className="btn-outline cursor-default opacity-80" disabled>
                        <Clock size={17} aria-hidden="true" />
                        <span>Request sent</span>
                    </button>
                );
            case 'received':
                return (
                    <button type="button" onClick={handleFriendAction} disabled={loading} className="btn-primary">
                        <UserPlus size={17} aria-hidden="true" />
                        <span>{loading ? 'Accepting…' : 'Accept request'}</span>
                    </button>
                );
            default:
                return (
                    <button type="button" onClick={handleFriendAction} disabled={loading} className="btn-primary">
                        <UserPlus size={17} aria-hidden="true" />
                        <span>{loading ? 'Sending…' : 'Add friend'}</span>
                    </button>
                );
        }
    };

    return (
        <section className="card p-6">
            <div className="flex flex-col md:flex-row items-center md:items-start gap-6">
                <div className="relative shrink-0">
                    <div className="w-24 h-24 md:w-28 md:h-28 rounded-full overflow-hidden border-2 border-border bg-background">
                        <img
                            src={user.avatar || `https://ui-avatars.com/api/?name=${user.username}&background=random`}
                            alt={user.username}
                            className="w-full h-full object-cover"
                        />
                    </div>
                    {user.is_online && (
                        <span
                            className="absolute bottom-1.5 right-1.5 w-4 h-4 bg-[var(--success)] rounded-full border-2 border-card"
                            title="Online"
                        />
                    )}
                </div>

                <div className="flex-1 text-center md:text-left space-y-5 min-w-0">
                    <div className="space-y-2">
                        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                            <h1 className="text-2xl md:text-3xl font-bold text-foreground truncate">
                                {user.username}
                                <span className="text-muted-foreground text-lg font-mono font-normal ml-1">
                                    #{user.discriminator}
                                </span>
                            </h1>
                            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-mono font-semibold bg-[var(--accent-soft)] text-primary border border-[var(--accent-border)] mx-auto md:mx-0 w-fit tabular-nums">
                                Elo {user.rating}
                            </span>
                        </div>

                        <div className="flex flex-wrap justify-center md:justify-start gap-4 text-muted-foreground text-xs sm:text-sm">
                            <span className="inline-flex items-center gap-1.5">
                                <Calendar size={15} aria-hidden="true" />
                                Joined {formatDate(user.created_at)}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <Clock size={15} aria-hidden="true" />
                                Last seen {formatDate(user.last_seen)}
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 max-w-md mx-auto md:mx-0">
                        <div className="bg-background border border-border p-3 rounded-xl text-center">
                            <div className="text-[var(--success)] font-bold font-mono tabular-nums text-xl">{user.stats.wins}</div>
                            <div className="text-xs text-muted-foreground">Wins</div>
                        </div>
                        <div className="bg-background border border-border p-3 rounded-xl text-center">
                            <div className="text-[var(--destructive)] font-bold font-mono tabular-nums text-xl">{user.stats.losses}</div>
                            <div className="text-xs text-muted-foreground">Losses</div>
                        </div>
                        <div className="bg-background border border-border p-3 rounded-xl text-center">
                            <div className="text-muted-foreground font-bold font-mono tabular-nums text-xl">{user.stats.draws}</div>
                            <div className="text-xs text-muted-foreground">Draws</div>
                        </div>
                    </div>

                    <div className="flex flex-wrap justify-center md:justify-start gap-3">
                        {getFriendButton()}
                        {playerBot ? (
                            <button
                                type="button"
                                onClick={() => navigate(`/play-ai?botId=${playerBot._id}`)}
                                className="btn-secondary"
                            >
                                <Bot size={17} className="text-primary" aria-hidden="true" />
                                <span>Challenge AI clone (~{playerBot.estimated_rating})</span>
                            </button>
                        ) : (
                            currentUser &&
                            !currentUser.isGuest &&
                            currentUser.username?.toLowerCase() === user.username?.toLowerCase() && (
                                <button
                                    type="button"
                                    onClick={() => navigate(`/play-ai?cloneUser=${encodeURIComponent(userHandle(user))}`)}
                                    className="btn-outline"
                                >
                                    <Dna size={17} className="text-primary" aria-hidden="true" />
                                    <span>Clone my playstyle</span>
                                </button>
                            )
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};

export default ProfileHeader;
