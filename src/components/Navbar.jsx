import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { profilePath } from '../config/api';
import {
    ChessMark,
    PhBookOpen,
    PhRobot,
    PhSignOut,
    PhArrowRight,
    PhStar
} from './PhosphorIcons';

const GITHUB_REPO_URL = 'https://github.com/omar-abdelrady63/cychess';

const Navbar = () => {
    const { user, isAuthenticated, logout } = useAuth();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [menuVisible, setMenuVisible] = useState(false);

    useEffect(() => {
        setMobileMenuOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!mobileMenuOpen) {
            setMenuVisible(false);
            return undefined;
        }
        const raf = requestAnimationFrame(() => setMenuVisible(true));
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (e) => {
            if (e.key === 'Escape') setMobileMenuOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            cancelAnimationFrame(raf);
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [mobileMenuOpen]);

    const handleLogout = () => {
        logout();
        navigate('/login');
        setMobileMenuOpen(false);
    };

    const closeMobileMenu = () => setMobileMenuOpen(false);

    const isNavActive = (path) =>
        path === '/docs' ? pathname === '/docs' || pathname.startsWith('/docs/') : pathname === path;

    const navLinkClass = (path) => {
        const active = isNavActive(path);
        return `inline-flex items-center gap-2 px-3 py-2 rounded-lg title-4 border transition-[background-color,border-color,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            active
                ? 'bg-[var(--lp-surface-2)] border-[var(--lp-border)] text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-[var(--lp-surface)]'
        }`;
    };

    const mobileItemStyle = (index) => ({
        transitionDelay: menuVisible ? `${Math.min(index * 60, 400)}ms` : '0ms'
    });

    const mobileItemClass = `transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity ${
        menuVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 motion-reduce:translate-y-0'
    }`;

    const navItems = [
        { to: '/', label: 'Home' },
        { to: '/play-ai', label: 'Play vs AI', icon: PhRobot },
        { to: '/docs', label: 'Docs', icon: PhBookOpen }
    ];

    return (
        <header className="lp-shell fixed top-4 inset-x-0 z-50 px-4 pointer-events-none flex justify-center">
            <nav
                aria-label="Primary"
                className="lp-nav-bar relative z-50 pointer-events-auto rounded-2xl border p-2 pl-4 flex items-center justify-between gap-4 shadow-lg max-w-full"
            >
                <Link
                    to="/"
                    onClick={closeMobileMenu}
                    aria-current={pathname === '/' ? 'page' : undefined}
                    className="inline-flex items-center gap-2 title-3 text-foreground hover:opacity-85 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0"
                >
                    <ChessMark />
                    <span>CyChess</span>
                </Link>

                <div className="hidden lg:flex items-center gap-1">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const active = isNavActive(item.to);
                        return (
                            <Link
                                key={item.to}
                                to={item.to}
                                aria-current={active ? 'page' : undefined}
                                className={navLinkClass(item.to)}
                            >
                                {active && <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />}
                                {Icon && <Icon size={16} />}
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </div>

                <div className="hidden lg:flex items-center gap-2 shrink-0">
                    {isAuthenticated ? (
                        <>
                            {!user?.isGuest ? (
                                <>
                                    <Link
                                        to={profilePath(user)}
                                        aria-current={pathname.startsWith('/profile/') ? 'page' : undefined}
                                        className="inline-flex items-center gap-2 px-3 py-1 rounded-lg border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] hover:bg-[var(--lp-surface)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                    >
                                        <img
                                            src={user?.avatar || `https://api.dicebear.com/7.x/pixel-art/svg?seed=${user?.username}`}
                                            alt={`${user?.username || 'Player'} avatar`}
                                            className="w-6 h-6 rounded-full border border-[var(--lp-border)] object-cover"
                                        />
                                        <span className="title-4 text-foreground truncate max-w-[120px]">
                                            {user?.full_name || user?.username}
                                        </span>
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className="lp-btn-ghost button-sm text-muted-foreground hover:text-destructive"
                                        aria-label="Sign out"
                                    >
                                        <PhSignOut size={16} />
                                        <span>Sign out</span>
                                    </button>
                                </>
                            ) : (
                                <Link
                                    to="/login"
                                    aria-current={pathname === '/login' ? 'page' : undefined}
                                    className={navLinkClass('/login')}
                                >
                                    Sign in
                                </Link>
                            )}
                            <Link to="/dashboard" className="lp-btn-secondary button-sm">
                                <span>Open play lobby</span>
                                <PhArrowRight size={16} />
                            </Link>
                        </>
                    ) : (
                        <>
                            <Link
                                to="/login"
                                aria-current={pathname === '/login' ? 'page' : undefined}
                                className={navLinkClass('/login')}
                            >
                                Sign in
                            </Link>
                            <Link
                                to="/register"
                                aria-current={pathname === '/register' ? 'page' : undefined}
                                className="lp-btn-secondary button-sm"
                            >
                                <span>Create free account</span>
                            </Link>
                        </>
                    )}
                    <a
                        href={GITHUB_REPO_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="lp-btn-primary button-sm"
                    >
                        <PhStar size={16} />
                        <span>Star on GitHub</span>
                    </a>
                </div>

                <button
                    type="button"
                    onClick={() => setMobileMenuOpen((open) => !open)}
                    className="lg:hidden relative inline-flex items-center justify-center w-10 h-10 rounded-lg text-foreground hover:bg-[var(--lp-surface)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                    aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                    aria-expanded={mobileMenuOpen}
                    aria-controls="mobile-nav-panel"
                >
                    <span
                        aria-hidden="true"
                        className={`absolute w-4 h-0.5 rounded-full bg-current transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                            mobileMenuOpen ? 'translate-y-0 rotate-45' : '-translate-y-1 rotate-0'
                        }`}
                    />
                    <span
                        aria-hidden="true"
                        className={`absolute w-4 h-0.5 rounded-full bg-current transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                            mobileMenuOpen ? 'translate-y-0 -rotate-45' : 'translate-y-1 rotate-0'
                        }`}
                    />
                </button>
            </nav>

            {mobileMenuOpen && (
                <div
                    id="mobile-nav-panel"
                    className="pointer-events-auto lg:hidden fixed inset-0 z-40 min-h-dvh px-6 pt-24 pb-8 flex flex-col justify-between lp-mobile-panel"
                >
                    <div className="flex flex-col gap-2">
                        {navItems.map((item, idx) => {
                            const Icon = item.icon;
                            const active = isNavActive(item.to);
                            return (
                                <Link
                                    key={item.to}
                                    to={item.to}
                                    onClick={closeMobileMenu}
                                    aria-current={active ? 'page' : undefined}
                                    style={mobileItemStyle(idx)}
                                    className={`${mobileItemClass} flex items-center justify-between px-4 py-3 rounded-xl border title-2 ${
                                        active
                                            ? 'border-primary bg-[var(--lp-surface-2)] text-foreground'
                                            : 'border-[var(--lp-border)] bg-[var(--lp-bg-alt)] text-foreground'
                                    }`}
                                >
                                    <span className="inline-flex items-center gap-3">
                                        {Icon && <Icon size={20} className="text-primary" />}
                                        <span>{item.label}</span>
                                    </span>
                                    {active && <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />}
                                </Link>
                            );
                        })}
                    </div>

                    <div className="flex flex-col gap-3">
                        <a
                            href={GITHUB_REPO_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={closeMobileMenu}
                            style={mobileItemStyle(3)}
                            className={`${mobileItemClass} lp-btn-primary button-md w-full`}
                        >
                            <PhStar size={18} />
                            <span>Star on GitHub</span>
                            <PhArrowRight size={18} />
                        </a>
                        {isAuthenticated ? (
                            <>
                                <Link
                                    to="/dashboard"
                                    onClick={closeMobileMenu}
                                    style={mobileItemStyle(4)}
                                    className={`${mobileItemClass} lp-btn-secondary button-md w-full`}
                                >
                                    <span>Open play lobby</span>
                                    <PhArrowRight size={18} />
                                </Link>
                                {!user?.isGuest ? (
                                    <>
                                        <Link
                                            to={profilePath(user)}
                                            onClick={closeMobileMenu}
                                            style={mobileItemStyle(5)}
                                            className={`${mobileItemClass} lp-btn-secondary button-md w-full`}
                                        >
                                            Profile ({user?.username})
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={handleLogout}
                                            style={mobileItemStyle(6)}
                                            className={`${mobileItemClass} lp-btn-secondary button-md w-full text-destructive`}
                                        >
                                            <PhSignOut size={18} />
                                            <span>Sign out</span>
                                        </button>
                                    </>
                                ) : (
                                    <Link
                                        to="/login"
                                        onClick={closeMobileMenu}
                                        style={mobileItemStyle(5)}
                                        className={`${mobileItemClass} lp-btn-secondary button-md w-full`}
                                    >
                                        Sign in
                                    </Link>
                                )}
                            </>
                        ) : (
                            <>
                                <Link
                                    to="/register"
                                    onClick={closeMobileMenu}
                                    style={mobileItemStyle(4)}
                                    className={`${mobileItemClass} lp-btn-secondary button-md w-full`}
                                >
                                    <span>Create free account</span>
                                    <PhArrowRight size={18} />
                                </Link>
                                <Link
                                    to="/login"
                                    onClick={closeMobileMenu}
                                    style={mobileItemStyle(5)}
                                    className={`${mobileItemClass} lp-btn-secondary button-md w-full`}
                                >
                                    Sign in
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            )}
        </header>
    );
};

export default Navbar;
