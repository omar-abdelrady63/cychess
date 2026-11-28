import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import GenderAvatarPicker from '../components/GenderAvatarPicker';
import { api } from '../config/api';
import { getDefaultAvatar, isAvatarForGender } from '../config/avatars';
import { AlertCircle } from 'lucide-react';

const PickGender = () => {
    const { user, updateUser } = useAuth();
    const { fetchNotifications } = useNotifications();
    const navigate = useNavigate();

    const [gender, setGender] = useState(user?.gender || '');
    const [avatar, setAvatar] = useState(user?.avatar || '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (user?.gender) {
            setGender(user.gender);
            setAvatar(isAvatarForGender(user.avatar, user.gender) ? user.avatar : getDefaultAvatar(user.gender));
        }
    }, [user?.gender, user?.avatar]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (user?.isGuest) return;
        if (!gender) {
            setError('Please choose a gender first');
            return;
        }
        setSaving(true);
        setError('');
        try {
            const nextAvatar = isAvatarForGender(avatar, gender) ? avatar : getDefaultAvatar(gender);
            const { data } = await api.put('/api/auth/update-profile', { gender, avatar: nextAvatar });
            if (data.user) {
                updateUser(data.user);
            }
            await fetchNotifications();
            navigate('/dashboard');
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to save selection');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="max-w-2xl mx-auto space-y-6 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Choose your gender</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Pick your gender to choose an avatar. You can change both anytime in Settings.
                </p>
            </header>

            {error && (
                <div role="alert" className="alert alert-error">
                    <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                    <span>{error}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="card space-y-6">
                <GenderAvatarPicker
                    gender={gender}
                    onGenderChange={setGender}
                    avatar={avatar}
                    onAvatarChange={setAvatar}
                    disabled={saving || user?.isGuest}
                />

                <button
                    type="submit"
                    className="btn-primary w-full sm:w-auto"
                    disabled={saving || !gender || user?.isGuest}
                >
                    {saving ? 'Saving…' : 'Save & continue'}
                </button>
            </form>
        </div>
    );
};

export default PickGender;
