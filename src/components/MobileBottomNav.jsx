import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { profilePath } from '../config/api';
import NotificationList from './NotificationList';
import {
    Swords,
    Bot,
    LineChart,
    Users,
    MoreHorizontal,
    Trophy,
    History,
    Palette,
    Settings,
    Bell,
    User,
    LogOut,
    LogIn,
    ChevronLeft
} from 'lucide-react';

const MobileBottomNav = () => {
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

    const [moreOpen, setMoreOpen] = useState(false);
    const [showNotifs, setShowNotifs] = useState(false);
    const navRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (navRef.current && !navRef.current.contains(e.target)) {
                setMoreOpen(false);
                setShowNotifs(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                setMoreOpen(false);
                setShowNotifs(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    useEffect(() => {
        setMoreOpen(false);
        setShowNotifs(false);
    }, [location.pathname]);

    const isActive = (paths) => {
        if (Array.isArray(paths)) {
            return paths.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));
        }
        return location.pathname === paths;
    };

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const primaryTabs = [
        { label: 'Play', path: '/dashboard', icon: Swords },
        { label: 'AI', path: '/play-ai', icon: Bot },
        { label: 'Analysis', path: ['/dashboard/analysis', '/analysis'], icon: LineChart },
        { label: 'Friends', path: '/dashboard/friends', icon: Users, dot: unreadCount > 0 }
    ];

    const moreActive = isActive([
        '/dashboard/tournaments',
        '/tournament',
        '/dashboard/history',
        '/themes',
        '/settings',
        '/profile'
    ]);

    return (
        <nav
            ref={navRef}
            aria-label="Mobile navigation"
            className="lg:hidden fixed bottom-0 inset-x-0 z-50 nav-chrome border-t border-border pb-[env(safe-area-inset-bottom)]"
        >
            {moreOpen && (
                <div className="absolute bottom-full right-3 left-3 sm:left-auto sm:w-72 mb-2 rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl overflow-hidden">
                    {showNotifs ? (
                        <div className="flex flex-col max-h-72">
                            <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-border">
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowNotifs(false)}
                                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-surface-elevated text-foreground"
                                        aria-label="Back to menu"
                                    >
                                        <ChevronLeft size={18} />
                                    </button>
                                    <span className="text-sm font-semibold">Notifications</span>
                                </div>
                                {unreadCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={markAllAsRead}
                                        className="text-xs font-medium text-primary hover:underline cursor-pointer"
                                    >
                                        Mark all read
                                    </button>
                                )}
                            </div>
                            <div className="p-2 overflow-y-auto space-y-1.5">
                                <NotificationList
                                    notifications={notifications}
                                    limit={10}
                                    compact
                                    onAcceptInvite={(n) => {
                                        setMoreOpen(false);
                                        setShowNotifs(false);
                                        acceptGameInvite(n);
                                    }}
                                    onNavigate={(url) => {
                                        setMoreOpen(false);
                                        setShowNotifs(false);
                                        navigate(url);
                                    }}
                                    onMarkRead={markAsRead}
                                    onDelete={deleteNotification}
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="p-2 grid grid-cols-1 gap-0.5">
                            <Link to="/dashboard/tournaments" className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-foreground hover:bg-surface-elevated">
                                <Trophy size={18} aria-hidden="true" className="text-muted-foreground" />
                                Tournaments
                            </Link>
                            <Link to="/dashboard/history" className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-foreground hover:bg-surface-elevated">
                                <History size={18} aria-hidden="true" className="text-muted-foreground" />
                                Game History
                            </Link>
                            <Link to="/themes" className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-foreground hover:bg-surface-elevated">
                                <Palette size={18} aria-hidden="true" className="text-muted-foreground" />
                                Themes
                            </Link>
                            <Link to="/settings" className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-foreground hover:bg-surface-elevated">
                                <Settings size={18} aria-hidden="true" className="text-muted-foreground" />
                                Settings
                            </Link>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowNotifs(true);
                                    fetchNotifications();
                                }}
                                className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-foreground hover:bg-surface-elevated text-left"
                            >
                                <Bell size={18} aria-hidden="true" className="text-muted-foreground" />
                                <span className="flex-1">Notifications</span>
                                {unreadCount > 0 && (
                                    <span className="min-w-[20px] h-5 rounded-full bg-primary text-primary-foreground text-xs font-semibold tabular-nums flex items-center justify-center px-1.5">
                                        {unreadCount > 99 ? '99+' : unreadCount}
                                    </span>
                                )}
                            </button>

                            <div className="my-1 border-t border-border" />

                            {user && !user.isGuest ? (
                                <>
                                    <Link to={profilePath(user)} className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-foreground hover:bg-surface-elevated">
                                        <User size={18} aria-hidden="true" className="text-muted-foreground" />
                                        Profile ({user.username})
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium text-destructive hover:bg-surface-elevated text-left"
                                    >
                                        <LogOut size={18} aria-hidden="true" />
                                        Sign out
                                    </button>
                                </>
                            ) : (
                                <Link to="/login" className="flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-semibold text-primary hover:bg-surface-elevated">
                                    <LogIn size={18} aria-hidden="true" />
                                    Sign in
                                </Link>
                            )}
                        </div>
                    )}
                </div>
            )}

            <div className="grid grid-cols-5 items-center px-1">
                {primaryTabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = isActive(tab.path);
                    const target = Array.isArray(tab.path) ? tab.path[0] : tab.path;
                    return (
                        <Link
                            key={tab.label}
                            to={target}
                            aria-current={active ? 'page' : undefined}
                            className={`relative flex flex-col items-center justify-center gap-1 min-h-[56px] py-1.5 text-[11px] font-medium transition-colors ${
                                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <span className="relative">
                                <Icon size={20} aria-hidden="true" />
                                {tab.dot && (
                                    <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-primary" />
                                )}
                            </span>
                            <span>{tab.label}</span>
                        </Link>
                    );
                })}

                <button
                    type="button"
                    aria-expanded={moreOpen}
                    aria-label="More navigation"
                    onClick={() => {
                        setMoreOpen((open) => !open);
                        setShowNotifs(false);
                    }}
                    className={`flex flex-col items-center justify-center gap-1 min-h-[56px] py-1.5 text-[11px] font-medium transition-colors ${
                        moreActive || moreOpen ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                    }`}
                >
                    <MoreHorizontal size={20} aria-hidden="true" />
                    <span>More</span>
                </button>
            </div>
        </nav>
    );
};

export default MobileBottomNav;
