import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProfileHeader from '../components/Profile/ProfileHeader';
import MatchHistory from '../components/Profile/MatchHistory';
import FriendsGrid from '../components/Profile/FriendsGrid';
import { Loader2, AlertCircle } from 'lucide-react';
import { api } from '../config/api';

const PublicProfile = () => {
    const { username } = useParams();
    const navigate = useNavigate();
    const { user: currentUser } = useAuth();

    const [profile, setProfile] = useState(null);
    const [history, setHistory] = useState([]);
    const [friends, setFriends] = useState([]);
    const [playerBot, setPlayerBot] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeTab, setActiveTab] = useState('history');

    useEffect(() => {
        const fetchProfileData = async () => {
            setLoading(true);
            setError(null);
            try {
                const encoded = encodeURIComponent(username);
                const [profileRes, historyRes, friendsRes, botRes] = await Promise.all([
                    api.get(`/api/users/${encoded}`),
                    api.get(`/api/users/${encoded}/history`),
                    api.get(`/api/users/${encoded}/friends`),
                    api.get(`/api/bots/by-user/${encoded}`).catch(() => null),
                ]);
                setProfile(profileRes.data);
                setHistory(historyRes.data.history);
                setFriends(friendsRes.data.friends);
                setPlayerBot(botRes?.data?.bot || null);
            } catch (err) {
                console.error('Error fetching profile:', err);
                setError(err.response?.data?.error || 'Failed to load profile');
            } finally {
                setLoading(false);
            }
        };

        if (username) {
            fetchProfileData();
        }
    }, [username]);

    const handleFriendAction = async () => {
        if (!currentUser) {
            navigate('/login');
            return;
        }
        if (currentUser?.isGuest) {
            setError('Sign in to add friends.');
            return;
        }

        try {
            const { friend_status, user } = profile;
            if (friend_status === 'none') {
                await api.post('/api/friends/send-request', {
                    receiver_id: user.id
                });
                setProfile((prev) => ({ ...prev, friend_status: 'sent' }));
            } else if (friend_status === 'received') {
                navigate('/dashboard/friends');
            }
        } catch (err) {
            console.error('Friend action error:', err);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <Loader2 className="animate-spin text-primary" size={36} aria-label="Loading profile" />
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
                <button type="button" onClick={() => navigate('/dashboard')} className="btn-primary">
                    Back to Play Online
                </button>
            </div>
        );
    }

    return (
        <div className="max-w-5xl mx-auto space-y-8 pb-8">
            {profile && (
                <ProfileHeader
                    user={profile.user}
                    friendStatus={profile.friend_status}
                    onFriendAction={handleFriendAction}
                    playerBot={playerBot}
                />
            )}

            <div>
                <div role="tablist" aria-label="Profile sections" className="flex border-b border-border mb-6 gap-2">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'history'}
                        onClick={() => setActiveTab('history')}
                        className={`px-4 py-3 font-semibold text-sm transition-colors border-b-2 cursor-pointer ${
                            activeTab === 'history'
                                ? 'border-primary text-primary'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        Match History
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'friends'}
                        onClick={() => setActiveTab('friends')}
                        className={`px-4 py-3 font-semibold text-sm transition-colors border-b-2 cursor-pointer ${
                            activeTab === 'friends'
                                ? 'border-primary text-primary'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        Friends ({friends.length})
                    </button>
                </div>

                <div className="card p-0 overflow-hidden min-h-[260px]">
                    {activeTab === 'history' ? (
                        <MatchHistory history={history} />
                    ) : (
                        <div className="p-6">
                            <FriendsGrid friends={friends} />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default PublicProfile;
