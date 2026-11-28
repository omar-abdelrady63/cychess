import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { api, profilePath } from '../../config/api';
import { Search, Plus, Check, X, Ban, Trash2, Eye, User, AlertCircle, CheckCircle2 } from 'lucide-react';

const Friends = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { socket } = useSocket();
    const searchRef = useRef(null);
    const searchTimerRef = useRef(null);
    const searchSeqRef = useRef(0);
    const [friends, setFriends] = useState([]);
    const [pendingRequests, setPendingRequests] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [searchFocused, setSearchFocused] = useState(false);
    const [banner, setBanner] = useState(null);

    const showBanner = (type, text) => {
        setBanner({ type, text });
    };

    const fetchFriends = async () => {
        try {
            const response = await api.get('/api/friends');
            setFriends(response.data.friends || []);
        } catch (error) {
            console.error('Error fetching friends:', error);
        }
    };

    const fetchPendingRequests = async () => {
        try {
            const response = await api.get('/api/friends/pending');
            setPendingRequests(response.data.requests || []);
        } catch (error) {
            console.error('Error fetching pending requests:', error);
        }
    };

    useEffect(() => {
        if (!user || user.isGuest) return;
        fetchFriends();
        fetchPendingRequests();
    }, [user?.id, user?.isGuest]);

    useEffect(() => () => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    }, []);

    useEffect(() => {
        if (!socket) return;
        socket.on('friend_list_update', () => {
            fetchFriends();
            fetchPendingRequests();
        });
        socket.on('friend_status_update', (data) => {
            setFriends((prev) =>
                prev.map((friend) =>
                    friend.id === data.user_id
                        ? {
                              ...friend,
                              status: data.status,
                              is_online: data.is_online ?? (data.status !== 'offline')
                          }
                        : friend
                )
            );
        });
        return () => {
            socket.off('friend_list_update');
            socket.off('friend_status_update');
        };
    }, [socket]);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (searchRef.current && !searchRef.current.contains(e.target)) {
                setSearchFocused(false);
                setTimeout(() => setSearchResults([]), 150);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const searchUsers = async (query) => {
        if (!query || query.length < 2) {
            searchSeqRef.current += 1;
            setSearchResults([]);
            setSearching(false);
            return;
        }
        const seq = ++searchSeqRef.current;
        setSearching(true);
        try {
            const response = await api.get(`/api/friends/search?q=${encodeURIComponent(query)}`);
            if (seq === searchSeqRef.current) {
                setSearchResults(response.data.users || []);
            }
        } catch (error) {
            console.error('Error searching users:', error);
        } finally {
            if (seq === searchSeqRef.current) {
                setSearching(false);
            }
        }
    };

    const sendFriendRequest = async (receiverId) => {
        if (user?.isGuest) {
            showBanner('error', 'Sign in to add friends.');
            return;
        }
        try {
            await api.post('/api/friends/send-request', { receiver_id: receiverId });
            setSearchQuery('');
            setSearchResults([]);
            showBanner('success', 'Friend request sent.');
        } catch (error) {
            console.error('Error sending friend request:', error);
            showBanner('error', error.response?.data?.error || 'Failed to send friend request.');
        }
    };

    const acceptFriendRequest = async (requestId) => {
        if (user?.isGuest) return;
        try {
            await api.post(`/api/friends/accept/${requestId}`);
            fetchPendingRequests();
            fetchFriends();
        } catch (error) {
            console.error('Error accepting friend request:', error);
        }
    };

    const rejectFriendRequest = async (requestId) => {
        if (user?.isGuest) return;
        try {
            await api.post(`/api/friends/reject/${requestId}`);
            fetchPendingRequests();
        } catch (error) {
            console.error('Error rejecting friend request:', error);
        }
    };

    const handleDeleteFriend = async (friendId, e) => {
        e?.stopPropagation();
        if (user?.isGuest) return;
        if (!window.confirm('Remove this friend?')) return;
        try {
            await api.delete(`/api/friends/delete/${friendId}`);
            fetchFriends();
        } catch (error) {
            console.error('Error deleting friend:', error);
        }
    };

    const handleBlockFriend = async (friendId, e) => {
        e?.stopPropagation();
        if (user?.isGuest) return;
        if (!window.confirm('Block this user? They will be removed from your friends and cannot contact you.')) return;
        try {
            await api.post(`/api/friends/block/${friendId}`);
            fetchFriends();
        } catch (error) {
            console.error('Error blocking user:', error);
            showBanner('error', error.response?.data?.error || 'Failed to block user.');
        }
    };

    const handleSpectate = async (friendId, e) => {
        e?.stopPropagation();
        try {
            const response = await api.get(`/api/game/friend/${friendId}/active-game`);
            if (response.data.room_id) {
                navigate(`/game/${response.data.room_id}?spectate=true`);
            } else {
                showBanner('error', 'Friend is not in an active game.');
            }
        } catch (error) {
            console.error('Error getting friend game:', error);
            showBanner('error', 'Could not find an active game for this player.');
        }
    };

    return (
        <div className="space-y-8 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Friends</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Find players, manage requests, and spectate live matches.
                </p>
            </header>

            {banner && (
                <div role="status" className={`alert ${banner.type === 'error' ? 'alert-error' : 'alert-success'} mb-0 justify-between`}>
                    <div className="flex items-center gap-2.5">
                        {banner.type === 'error' ? <AlertCircle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
                        <span>{banner.text}</span>
                    </div>
                    <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss message" className="p-1 hover:opacity-75">
                        <X size={15} />
                    </button>
                </div>
            )}

            {/* Search */}
            <div ref={searchRef} className="relative max-w-xl">
                <label htmlFor="friend-search" className="sr-only">Search players by username</label>
                <Search size={18} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                    id="friend-search"
                    type="text"
                    placeholder="Search players by username…"
                    value={searchQuery}
                    onChange={(e) => {
                        const val = e.target.value;
                        setSearchQuery(val);
                        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
                        if (val.length >= 2) {
                            searchTimerRef.current = setTimeout(() => searchUsers(val), 250);
                        } else {
                            searchSeqRef.current += 1;
                            setSearchResults([]);
                            setSearching(false);
                        }
                    }}
                    onFocus={() => setSearchFocused(true)}
                    className="input-field pl-10"
                />

                {searchFocused && (searchResults.length > 0 || searching) && (
                    <div className="absolute top-full left-0 right-0 mt-2 rounded-xl border border-border bg-popover shadow-xl overflow-hidden z-30 max-h-72 overflow-y-auto">
                        {searching && searchResults.length === 0 ? (
                            <p className="p-4 text-sm text-muted-foreground">Searching…</p>
                        ) : (
                            searchResults.map((userResult) => (
                                <div
                                    key={userResult.id}
                                    className="px-4 py-3 border-b border-border last:border-0 hover:bg-surface-elevated flex items-center justify-between gap-3 transition-colors"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-9 h-9 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-sm font-semibold text-foreground shrink-0">
                                            {userResult.username[0].toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold text-foreground truncate">
                                                {userResult.full_name || userResult.username}
                                            </div>
                                            <div className="text-xs text-muted-foreground truncate">@{userResult.username}</div>
                                        </div>
                                    </div>
                                    {userResult.id !== user?.id && (
                                        <button
                                            type="button"
                                            onClick={() => sendFriendRequest(userResult.id)}
                                            className="btn-primary min-h-[36px] px-3 py-1.5 text-xs shrink-0"
                                        >
                                            <Plus size={14} aria-hidden="true" />
                                            Add friend
                                        </button>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>

            {/* Incoming Requests */}
            {pendingRequests.length > 0 && (
                <section className="card space-y-4">
                    <h2 className="text-base font-bold text-foreground">
                        Incoming requests ({pendingRequests.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {pendingRequests.map((request) => (
                            <div key={request.id} className="rounded-xl border border-border bg-background p-3.5 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-9 h-9 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-sm font-semibold text-foreground shrink-0">
                                        {request.sender_username[0].toUpperCase()}
                                    </div>
                                    <span className="font-medium text-sm text-foreground truncate">{request.sender_username}</span>
                                </div>
                                <div className="flex gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => acceptFriendRequest(request.id)}
                                        className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-primary hover:bg-primary hover:text-primary-foreground transition-colors inline-flex items-center justify-center border border-[var(--accent-border)]"
                                        aria-label={`Accept request from ${request.sender_username}`}
                                        title="Accept"
                                    >
                                        <Check size={16} aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => rejectFriendRequest(request.id)}
                                        className="w-10 h-10 rounded-lg bg-surface-elevated text-muted-foreground hover:text-destructive transition-colors inline-flex items-center justify-center border border-border"
                                        aria-label={`Decline request from ${request.sender_username}`}
                                        title="Decline"
                                    >
                                        <X size={16} aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Friends Grid */}
            {friends.length === 0 ? (
                <div className="card text-center py-12 space-y-2">
                    <p className="font-semibold text-foreground">No friends added yet</p>
                    <p className="text-sm text-muted-foreground">
                        Search by username above to send a friend request.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {friends.map((friend) => {
                        const statusText = friend.status === 'in_game'
                            ? 'In game'
                            : friend.is_online
                                ? 'Online'
                                : 'Offline';
                        const statusColor = friend.status === 'in_game'
                            ? 'bg-[var(--warning)]'
                            : friend.is_online
                                ? 'bg-[var(--success)]'
                                : 'bg-muted-foreground/50';

                        return (
                            <article key={friend.id} className="card p-5 flex flex-col justify-between gap-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-3.5 min-w-0">
                                        <div className="relative shrink-0">
                                            <img
                                                src={friend.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${friend.username}`}
                                                alt=""
                                                className="w-12 h-12 rounded-full border border-border object-cover bg-background"
                                            />
                                            <span
                                                className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-card ${statusColor}`}
                                                aria-hidden="true"
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="font-bold text-foreground truncate">
                                                {friend.full_name || friend.username}
                                            </h3>
                                            <p className="text-xs text-muted-foreground truncate">
                                                @{friend.username} · {statusText}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={(e) => handleBlockFriend(friend.id, e)}
                                            className="w-9 h-9 rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface-elevated inline-flex items-center justify-center transition-colors"
                                            aria-label={`Block ${friend.username}`}
                                            title="Block user"
                                        >
                                            <Ban size={15} aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => handleDeleteFriend(friend.id, e)}
                                            className="w-9 h-9 rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface-elevated inline-flex items-center justify-center transition-colors"
                                            aria-label={`Remove ${friend.username}`}
                                            title="Remove friend"
                                        >
                                            <Trash2 size={15} aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>

                                <div className="flex gap-2">
                                    {friend.status === 'in_game' && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleSpectate(friend.id, e)}
                                            className="btn-primary flex-1 text-xs min-h-[38px]"
                                        >
                                            <Eye size={15} aria-hidden="true" />
                                            Watch game
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => navigate(profilePath(friend))}
                                        className="btn-outline flex-1 text-xs min-h-[38px]"
                                    >
                                        <User size={15} aria-hidden="true" />
                                        View profile
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default Friends;
