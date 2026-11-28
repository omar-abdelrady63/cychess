import { Check } from 'lucide-react';
import { GENDERS, AVATARS_BY_GENDER, getDefaultAvatar, isAvatarForGender } from '../config/avatars';

const GenderAvatarPicker = ({ gender, onGenderChange, avatar, onAvatarChange, disabled = false }) => {
    const avatars = AVATARS_BY_GENDER[gender] || [];

    const handleSelectGender = (nextGender) => {
        if (disabled) return;
        onGenderChange(nextGender);
        if (!isAvatarForGender(avatar, nextGender)) {
            onAvatarChange(getDefaultAvatar(nextGender));
        }
    };

    return (
        <div className="space-y-4">
            <div className="form-group mb-0">
                <label>Gender</label>
                <div className="grid grid-cols-2 gap-2.5">
                    {GENDERS.map((g) => {
                        const active = gender === g.id;
                        return (
                            <button
                                key={g.id}
                                type="button"
                                disabled={disabled}
                                aria-pressed={active}
                                onClick={() => handleSelectGender(g.id)}
                                className={`min-h-[44px] px-4 rounded-lg border text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                                    active
                                        ? 'border-primary bg-[var(--accent-soft)] text-primary'
                                        : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-surface-elevated'
                                } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                            >
                                {active && <Check size={15} aria-hidden="true" />}
                                <span>{g.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {avatars.length > 0 && (
                <div className="space-y-2">
                    <span className="block text-sm font-medium text-foreground">Choose avatar</span>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                        {avatars.map((item) => {
                            const selected = avatar === item.url;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    disabled={disabled}
                                    aria-label={item.label}
                                    aria-pressed={selected}
                                    onClick={() => onAvatarChange(item.url)}
                                    className={`relative aspect-square rounded-xl border-2 overflow-hidden transition-all ${
                                        selected
                                            ? 'border-primary ring-2 ring-primary/30 scale-[1.03]'
                                            : 'border-border bg-background hover:border-muted-foreground/50'
                                    } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                                >
                                    <img src={item.url} alt={item.label} className="w-full h-full object-cover" />
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

export default GenderAvatarPicker;
