import { useNavigate } from 'react-router-dom';
import { profilePath, userHandle } from '../../config/api';

const FriendsGrid = ({ friends }) => {
    const navigate = useNavigate();

    if (!friends || friends.length === 0) {
        return (
            <div className="text-center py-10 text-muted-foreground text-sm">
                <p>No friends added yet.</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {friends.map((friend) => (
                <button
                    key={userHandle(friend)}
                    type="button"
                    onClick={() => navigate(profilePath(friend))}
                    className="bg-background p-4 rounded-xl flex items-center gap-3.5 hover:bg-surface-elevated transition-colors cursor-pointer border border-border text-left w-full"
                >
                    <div className="relative shrink-0">
                        <div className="w-11 h-11 rounded-full overflow-hidden border border-border">
                            <img
                                src={friend.avatar || `https://ui-avatars.com/api/?name=${friend.username}&background=random`}
                                alt=""
                                className="w-full h-full object-cover"
                            />
                        </div>
                        <span
                            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-background ${
                                friend.is_online ? 'bg-[var(--success)]' : 'bg-muted-foreground/50'
                            }`}
                            aria-hidden="true"
                        />
                    </div>

                    <div className="min-w-0">
                        <div className="font-semibold text-sm text-foreground truncate">{friend.username}</div>
                        <div className="text-xs text-muted-foreground font-mono tabular-nums">
                            {friend.is_online ? 'Online' : 'Offline'} · {friend.rating}
                        </div>
                    </div>
                </button>
            ))}
        </div>
    );
};

export default FriendsGrid;
