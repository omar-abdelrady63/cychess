import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

const Verify = () => {
    const location = useLocation();
    const [email, setEmail] = useState(location.state?.email || '');
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [resending, setResending] = useState(false);
    const [resendMessage, setResendMessage] = useState('');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const { verify, resendVerification } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setResendMessage('');
        if (!email.trim()) {
            setError('Enter your email address');
            return;
        }
        setLoading(true);

        try {
            await verify(email.trim(), code);
            setSuccess(true);
            setTimeout(() => {
                navigate('/login');
            }, 2000);
        } catch (err) {
            setError(err.response?.data?.error || 'Verification failed');
        } finally {
            setLoading(false);
        }
    };

    const handleResend = async () => {
        setError('');
        setResendMessage('');
        if (!email.trim()) {
            setError('Enter your email address to resend the code');
            return;
        }
        setResending(true);
        try {
            const res = await resendVerification(email.trim());
            setResendMessage(res.message || 'Verification code sent.');
        } catch (err) {
            setError(err.response?.data?.error || 'Could not resend verification code');
        } finally {
            setResending(false);
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-card">
                <h1>Verify email</h1>
                <p className="text-muted-foreground text-sm text-center mb-6">
                    Enter the 6-digit code sent to {email || 'your email'}
                </p>

                {error && (
                    <div role="alert" className="alert alert-error">
                        <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                        <span>{error}</span>
                    </div>
                )}
                {resendMessage && !error && (
                    <div role="status" className="alert alert-success">
                        <CheckCircle2 size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                        <span>{resendMessage}</span>
                    </div>
                )}
                {success && (
                    <div role="status" className="alert alert-success">
                        <CheckCircle2 size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                        <span>Email verified. Redirecting to sign in…</span>
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="verify-email">Email</label>
                        <input
                            id="verify-email"
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="your@email.com"
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="verify-code">Verification code</label>
                        <input
                            id="verify-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                            placeholder="000000"
                            required
                            maxLength={6}
                            pattern="[0-9]{6}"
                            className="font-mono text-2xl text-center tracking-[0.4em] tabular-nums"
                        />
                    </div>

                    <button type="submit" className="btn-primary w-full" disabled={loading || success}>
                        {loading ? 'Verifying…' : 'Verify email'}
                    </button>

                    <button
                        type="button"
                        onClick={handleResend}
                        className="btn-ghost w-full mt-2"
                        disabled={resending || loading || success}
                    >
                        {resending ? 'Sending…' : 'Resend verification code'}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default Verify;
