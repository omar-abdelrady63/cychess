import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import GenderAvatarPicker from '../components/GenderAvatarPicker';
import { api } from '../config/api';
import { isAvatarForGender } from '../config/avatars';
import { AlertCircle, CheckCircle2, AlertTriangle } from 'lucide-react';

const Settings = () => {
    const { user, updateUser, logout } = useAuth();
    const navigate = useNavigate();
    const { fetchNotifications } = useNotifications();
    const [username, setUsername] = useState(user?.username || '');
    const [gender, setGender] = useState(user?.gender || '');
    const [avatar, setAvatar] = useState(user?.avatar || '');
    const [loading, setLoading] = useState(false);
    const [msg, setMsg] = useState({ type: '', content: '' });

    useEffect(() => {
        if (user) {
            setUsername(user.username || '');
            setGender(user.gender || '');
            setAvatar(user.avatar || '');
        }
    }, [user]);

    const handleUpdateProfile = async (e) => {
        e.preventDefault();
        if (user?.isGuest) return;
        setLoading(true);
        setMsg({ type: '', content: '' });

        try {
            const payload = { username };
            if (gender) {
                payload.gender = gender;
                if (isAvatarForGender(avatar, gender)) {
                    payload.avatar = avatar;
                }
            }
            const res = await api.put('/api/auth/update-profile', payload);
            if (res.data?.user) {
                updateUser(res.data.user);
            }
            await fetchNotifications();
            setMsg({ type: 'success', content: 'Profile updated successfully.' });
        } catch (error) {
            setMsg({ type: 'error', content: error.response?.data?.error || 'Update failed' });
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteAccount = async () => {
        if (user?.isGuest) return;
        if (!window.confirm('Delete your account permanently? All games and ratings will be removed.')) return;

        setLoading(true);
        try {
            await api.delete('/api/auth/delete-account');
            logout();
            navigate('/login', { replace: true });
        } catch {
            setMsg({ type: 'error', content: 'Delete failed' });
            setLoading(false);
        }
    };

    return (
        <div className="max-w-2xl mx-auto space-y-6 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Settings</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Manage your account identity, blocked players, and account deletion.
                </p>
            </header>

            {msg.content && (
                <div role="status" className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'} mb-0`}>
                    {msg.type === 'error' ? (
                        <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                    ) : (
                        <CheckCircle2 size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                    )}
                    <span>{msg.content}</span>
                </div>
            )}

            <section className="card space-y-5">
                <h2 className="text-lg font-bold text-foreground">Account</h2>

                <div className="form-group mb-0">
                    <label htmlFor="settings-email">Email</label>
                    <input
                        id="settings-email"
                        type="email"
                        value={user?.email || ''}
                        disabled
                        className="opacity-65 cursor-not-allowed"
                    />
                    <small>Email addresses cannot be changed.</small>
                </div>

                <form onSubmit={handleUpdateProfile} className="space-y-4 pt-3 border-t border-border">
                    <div className="form-group mb-0">
                        <label htmlFor="settings-username">Username</label>
                        <input
                            id="settings-username"
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            minLength={3}
                            maxLength={20}
                            disabled={user?.isGuest}
                        />
                        <small>Updating your username assigns a new discriminator tag.</small>
                    </div>

                    <GenderAvatarPicker
                        gender={gender}
                        onGenderChange={setGender}
                        avatar={avatar}
                        onAvatarChange={setAvatar}
                        disabled={loading || user?.isGuest}
                    />

                    <button
                        type="submit"
                        className="btn-primary w-full sm:w-auto"
                        disabled={loading || user?.isGuest}
                    >
                        {loading ? 'Saving…' : 'Save changes'}
                    </button>

                    {user?.isGuest && (
                        <p className="text-xs text-[var(--warning)] flex items-center gap-1.5">
                            <AlertTriangle size={14} aria-hidden="true" />
                            Settings cannot be saved in Guest mode.
                        </p>
                    )}
                </form>
            </section>

            <BlockedUsersList setMsg={setMsg} isGuest={user?.isGuest} />

            <section className="card border-[color-mix(in_srgb,var(--destructive)_35%,transparent)] space-y-3">
                <h2 className="text-lg font-bold text-[var(--destructive)]">Delete account</h2>
                <p className="text-sm text-muted-foreground">
                    Permanently deletes your profile, ratings, and saved data. This cannot be undone.
                </p>
                <button
                    type="button"
                    className="btn-danger"
                    onClick={handleDeleteAccount}
                    disabled={loading || user?.isGuest}
                >
                    Delete account
                </button>
            </section>
        </div>
    );
};

const BlockedUsersList = ({ setMsg, isGuest }) => {
    const [blocked, setBlocked] = useState([]);
    const [loading, setLoading] = useState(true);

    const fetchBlocked = async () => {
        try {
            const res = await api.get('/api/friends/blocked');
            setBlocked(res.data.blocked || []);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!isGuest) {
            fetchBlocked();
        } else {
            setLoading(false);
        }
    }, [isGuest]);

    const handleUnblock = async (id) => {
        if (isGuest) return;
        try {
            await api.post(`/api/friends/unblock/${id}`);
            setMsg({ type: 'success', content: 'User unblocked.' });
            fetchBlocked();
        } catch {
            setMsg({ type: 'error', content: 'Failed to unblock user.' });
        }
    };

    return (
        <section className="card space-y-3">
            <h2 className="text-lg font-bold text-foreground">Blocked users</h2>
            {loading ? (
                <p className="text-sm text-muted-foreground">Loading blocked users…</p>
            ) : isGuest ? (
                <p className="text-sm text-muted-foreground">Blocked users list is unavailable in Guest mode.</p>
            ) : blocked.length === 0 ? (
                <p className="text-sm text-muted-foreground">No blocked users.</p>
            ) : (
                <ul className="divide-y divide-border">
                    {blocked.map((blockedUser) => (
                        <li key={blockedUser._id} className="py-2.5 flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-foreground">{blockedUser.username}</span>
                            <button
                                type="button"
                                className="btn-outline min-h-[34px] px-3 py-1 text-xs"
                                onClick={() => handleUnblock(blockedUser._id)}
                            >
                                Unblock
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
};

export default Settings;
