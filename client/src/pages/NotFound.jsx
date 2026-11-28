import { Link } from 'react-router-dom';
import { PhArrowLeft, PhArrowRight } from '../components/PhosphorIcons';

const NotFound = () => {
    return (
        <div className="lp-shell bg-[var(--lp-bg)] text-foreground min-h-[calc(100svh-4rem)] pt-24 pb-16 px-4 sm:px-6 flex items-center justify-center overflow-x-clip">
            <article className="max-w-lg w-full rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-8 flex flex-col items-start gap-6">
                <span className="font-mono caption-3 text-primary">404</span>
                <div className="flex flex-col gap-3">
                    <h1 className="heading-2 text-foreground">Page not found</h1>
                    <p className="body-3 text-muted-foreground">
                        The board or route you requested does not exist. Return to the main page or open your play lobby.
                    </p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <Link to="/" className="lp-btn-primary button-md">
                        <PhArrowLeft size={18} />
                        <span>Return to home</span>
                    </Link>
                    <Link to="/dashboard" className="lp-btn-secondary button-md">
                        <span>Open play lobby</span>
                        <PhArrowRight size={18} />
                    </Link>
                </div>
            </article>
        </div>
    );
};

export default NotFound;
