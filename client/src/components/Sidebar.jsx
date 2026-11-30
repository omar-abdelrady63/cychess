import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { profilePath } from '../config/api';
import { ChessMark } from './PhosphorIcons';
import NotificationList from './NotificationList';
import {
    Swords,
    Bot,
    Trophy,
    LineChart,
    History,
    Users,
    Palette,
    BookOpen,
    Settings,
    Bell,
    LogOut,
    ChevronRight,
    Star
} from 'lucide-react';

const GITHUB_REPO_URL = 'https://github.com/omar-abdelrady63/cychess';

const Sidebar = () => {
    const { user, logout } = useAuth();
    const {
        notifications,
        unreadCount,
        acceptGameInvite,
        fetchNotifications,
        markAsRead,
        markAllAsRead,
        deleteNotification,
    } = useNotifications();
    const location = useLocation();
    const navigate = useNavigate();
    const [notifOpen, setNotifOpen] = useState(false);
    const notifRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (notifRef.current && !notifRef.current.contains(e.target)) {
                setNotifOpen(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setNotifOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const isActive = (path) => location.pathname === path;

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const playItems = [
        { path: '/dashboard', icon: Swords, label: 'Play Online' },
        { path: '/play-ai', icon: Bot, label: 'Play vs AI' },
        { path: '/dashboard/tournaments', icon: Trophy, label: 'Tournaments' }
    ];

    const libraryItems = [
        { path: '/dashboard/analysis', icon: LineChart, label: 'Analysis' },
        { path: '/dashboard/history', icon: History, label: 'History' },
        { path: '/dashboard/friends', icon: Users, label: 'Friends' }
    ];

    const prefItems = [
        { path: '/themes', icon: Palette, label: 'Themes' },
        { path: '/docs', icon: BookOpen, label: 'Docs' },
        { path: '/settings', icon: Settings, label: 'Settings' }
    ];

    const renderNavLink = (item) => {
        const Icon = item.icon;
        const active = isActive(item.path);
        return (
            <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 px-3 min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
                    active
                        ? 'bg-[var(--accent-soft)] text-primary border border-[var(--accent-border)]'
                        : 'text-muted-foreground border border-transparent hover:text-foreground hover:bg-surface-elevated'
                }`}
            >
                <Icon size={18} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{item.label}</span>
            </Link>
        );
    };

    return (
        <aside className="hidden lg:flex w-[248px] shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-[var(--sidebar-border)]">
            <div className="h-16 shrink-0 flex items-center px-5 border-b border-[var(--sidebar-border)]">
                <Link to="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight text-foreground hover:opacity-85 transition-opacity">
                    <ChessMark />
                    <span>CyChess</span>
                </Link>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5 no-scrollbar" aria-label="Workspace">
                <div>
                    <p className="px-3 mb-1.5 text-xs font-medium text-muted-foreground">Play</p>
                    <div className="space-y-1">{playItems.map(renderNavLink)}</div>
                </div>

                <div>
                    <p className="px-3 mb-1.5 text-xs font-medium text-muted-foreground">Library</p>
                    <div className="space-y-1">{libraryItems.map(renderNavLink)}</div>
                </div>

                <div className="pt-4 border-t border-[var(--sidebar-border)] space-y-1">
                    {prefItems.map(renderNavLink)}
                    <a
                        href={GITHUB_REPO_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-3 px-3 min-h-[40px] rounded-lg text-sm font-medium text-primary border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90 transition-opacity"
                    >
                        <Star size={18} aria-hidden="true" className="shrink-0" />
                        <span className="truncate">Star on GitHub</span>
                    </a>
                </div>
            </nav>

            <div className="shrink-0 px-3 py-2 border-t border-[var(--sidebar-border)] relative" ref={notifRef}>
                <button
                    type="button"
                    aria-expanded={notifOpen}
                    onClick={() => {
                        setNotifOpen((open) => !open);
                        fetchNotifications();
                    }}
                    className="w-full flex items-center gap-3 px-3 min-h-[40px] rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
                >
                    <Bell size={18} aria-hidden="true" className="shrink-0" />
                    <span className="flex-1 text-left">Notifications</span>
                    {unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 rounded-full bg-primary text-primary-foreground text-xs font-semibold tabular-nums flex items-center justify-center px-1.5">
                            {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                    )}
                </button>

                {notifOpen && (
                    <div className="absolute left-3 right-3 bottom-full mb-2 max-h-[300px] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg z-[60] flex flex-col">
                        <div className="px-3.5 py-2.5 border-b border-border shrink-0 flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">Notifications</span>
                            {unreadCount > 0 && (
                                <button
                                    type="button"
                                    onClick={markAllAsRead}
                                    className="text-xs font-medium text-primary hover:underline cursor-pointer"
                                >
                                    Mark all read ({unreadCount})
                                </button>
                            )}
                        </div>
                        <div className="p-2 overflow-y-auto no-scrollbar flex-1 min-h-0 space-y-1.5">
                            <NotificationList
                                notifications={notifications}
                                limit={20}
                                onAcceptInvite={(n) => {
                                    setNotifOpen(false);
                                    acceptGameInvite(n);
                                }}
                                onNavigate={(url) => {
                                    setNotifOpen(false);
                                    navigate(url);
                                }}
                                onMarkRead={markAsRead}
                                onDelete={deleteNotification}
                            />
                        </div>
                    </div>
                )}
            </div>

            <div className="shrink-0 p-3 border-t border-[var(--sidebar-border)] space-y-2">
                {!user?.isGuest ? (
                    <>
                        <button
                            type="button"
                            onClick={() => navigate(profilePath(user))}
                            className="w-full flex items-center gap-3 p-2.5 rounded-lg border border-border bg-card hover:bg-surface-elevated transition-colors text-left group"
                        >
                            <img
                                src={user?.avatar || `https://api.dicebear.com/7.x/pixel-art/svg?seed=${user?.username}`}
                                alt=""
                                className="w-9 h-9 rounded-full border border-border object-cover shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-foreground truncate text-sm">{user?.username}</div>
                                <div className="text-xs text-muted-foreground font-mono tabular-nums">
                                    Elo {user?.rating ?? '—'}
                                </div>
                            </div>
                            <ChevronRight size={15} aria-hidden="true" className="text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
                        </button>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="w-full flex items-center justify-center gap-2 px-3 min-h-[38px] rounded-lg text-sm font-medium text-muted-foreground hover:text-destructive hover:bg-surface-elevated transition-colors"
                        >
                            <LogOut size={16} aria-hidden="true" />
                            Sign out
                        </button>
                    </>
                ) : (
                    <div className="space-y-2 p-2.5 rounded-lg border border-border bg-card">
                        <div>
                            <p className="text-sm font-semibold text-foreground">Guest session</p>
                            <p className="text-xs text-muted-foreground">Sign in to save games and ratings</p>
                        </div>
                        <Link to="/login" className="btn-primary w-full min-h-[38px] text-xs">
                            Sign in
                        </Link>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="btn-ghost w-full min-h-[36px] text-xs"
                        >
                            Exit guest mode
                        </button>
                    </div>
                )}
            </div>
        </aside>
    );
};

export default Sidebar;
