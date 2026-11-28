import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Lock, X } from 'lucide-react';

const LoginRequiredModal = ({
    isOpen,
    onClose,
    message = 'Sign in to access this feature',
    actionLabel = 'Sign in'
}) => {
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="login-required-title" onClick={onClose}>
            <div className="modal-content modal-centered relative" onClick={(e) => e.stopPropagation()}>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close modal"
                    className="absolute top-3.5 right-3.5 inline-flex items-center justify-center w-9 h-9 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
                >
                    <X size={18} aria-hidden="true" />
                </button>

                <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-primary flex items-center justify-center mx-auto mb-5">
                    <Lock size={22} aria-hidden="true" />
                </div>

                <h3 id="login-required-title" className="text-xl font-bold text-foreground mb-2">
                    Account required
                </h3>
                <p className="text-sm text-muted-foreground mb-6 leading-relaxed">{message}</p>

                <div className="flex flex-col gap-2.5">
                    <Link to="/login" className="btn-primary w-full">
                        {actionLabel}
                    </Link>
                    <Link to="/register" className="btn-outline w-full">
                        Create account
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default LoginRequiredModal;
