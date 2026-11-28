import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { SocketProvider } from './context/SocketContext';
import Navbar from './components/Navbar';
import NotificationPopup from './components/NotificationPopup';
import GameRejoinHandler from './components/GameRejoinHandler';
import { NotificationProvider } from './context/NotificationContext';
import Landing from './pages/Landing';
import PrivateRoute from './components/PrivateRoute';
import { DOCS_SECTIONS } from './config/docsContent';

const SITE_URL = 'https://cychess.vercel.app';
const INDEX_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NOINDEX_ROBOTS = 'noindex, nofollow';

const PUBLIC_ROUTE_META = {
    '/': {
        title: 'CyChess: Live Online Chess, Stockfish 16 Review and Maia 2 Clones',
        description: 'Play free live chess from 1 to 60 minutes, grade every move in your browser with Stockfish 16, host Swiss and Arena tournaments, and train Maia 2 player clones.'
    },
    '/play-ai': {
        title: 'Play vs AI and Maia 2 Player Clones — CyChess',
        description: 'Spar against calibrated chess bots or train a custom Maia 2 player clone from CyChess, Lichess, Chess.com, or PGN archives.'
    },
    '/analysis': {
        title: 'Free Stockfish 16 Chess Analysis Board — CyChess',
        description: 'Analyze any PGN, FEN, or finished game move by move with Stockfish 16 directly in your browser with zero paywalls.'
    },
    '/docs': {
        title: 'Documentation & Architecture Guide — CyChess',
        description: 'Learn how CyChess multiplayer matchmaking, Swiss and Arena tournaments, Maia 2 player clones, and Stockfish 16 analysis work.'
    },
    '/privacy': {
        title: 'Privacy Policy — CyChess',
        description: 'Read how CyChess collects, stores, and protects account, game, and AI clone training data.'
    },
    '/terms': {
        title: 'Terms of Service — CyChess',
        description: 'Fair play, tournament rules, and service guidelines for using CyChess.'
    },
    '/terms-and-conditions': {
        title: 'Terms and Conditions — CyChess',
        description: 'General conditions for accessing and using the CyChess online chess platform.'
    }
};

const PRIVATE_ROUTE_TITLES = [
    ['/login', 'Sign In — CyChess'],
    ['/register', 'Create Free Account — CyChess'],
    ['/verify', 'Verify Email — CyChess'],
    ['/dashboard/tournaments', 'Tournaments — CyChess'],
    ['/dashboard/friends', 'Friends — CyChess'],
    ['/dashboard/analysis', 'Analysis — CyChess'],
    ['/dashboard/history', 'Game History — CyChess'],
    ['/dashboard', 'Play Lobby — CyChess'],
    ['/themes', 'Board Themes & Piece Sets — CyChess'],
    ['/settings', 'Account Settings — CyChess'],
    ['/pick-gender', 'Choose Avatar — CyChess'],
    ['/profile/', 'Player Profile — CyChess'],
    ['/game/', 'Live Chess Match — CyChess'],
    ['/tournament/', 'Tournament — CyChess']
];

function setMetaTag(selector, attrName, attrValue, content) {
    let el = document.head.querySelector(selector);
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
    }
    el.setAttribute('content', content);
}

function resolveRouteMeta(pathname) {
    if (pathname.startsWith('/docs/')) {
        const sectionId = pathname.slice('/docs/'.length);
        const section = DOCS_SECTIONS.find((s) => s.id === sectionId);
        if (section) {
            return {
                title: `${section.title} — CyChess Docs`,
                description: section.summary,
                canonical: `${SITE_URL}/docs/${section.id}`,
                robots: INDEX_ROBOTS
            };
        }
    }

    if (PUBLIC_ROUTE_META[pathname]) {
        const meta = PUBLIC_ROUTE_META[pathname];
        return {
            title: meta.title,
            description: meta.description,
            canonical: `${SITE_URL}${pathname === '/' ? '/' : pathname}`,
            robots: INDEX_ROBOTS
        };
    }

    const privateMatch = PRIVATE_ROUTE_TITLES.find(([prefix]) =>
        prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix
    );
    return {
        title: privateMatch ? privateMatch[1] : 'Page Not Found — CyChess',
        description: PUBLIC_ROUTE_META['/'].description,
        canonical: `${SITE_URL}/`,
        robots: NOINDEX_ROBOTS
    };
}

const RouteMeta = () => {
    const { pathname } = useLocation();

    useEffect(() => {
        if (typeof document === 'undefined') return;
        const meta = resolveRouteMeta(pathname);
        document.title = meta.title;
        setMetaTag('meta[name="description"]', 'name', 'description', meta.description);
        setMetaTag('meta[name="robots"]', 'name', 'robots', meta.robots);
        setMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
        setMetaTag('meta[property="og:description"]', 'property', 'og:description', meta.description);
        setMetaTag('meta[property="og:url"]', 'property', 'og:url', meta.canonical);
        setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
        setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);
        setMetaTag('meta[name="twitter:url"]', 'name', 'twitter:url', meta.canonical);

        let canonicalEl = document.head.querySelector('link[rel="canonical"]');
        if (!canonicalEl) {
            canonicalEl = document.createElement('link');
            canonicalEl.setAttribute('rel', 'canonical');
            document.head.appendChild(canonicalEl);
        }
        canonicalEl.setAttribute('href', meta.canonical);
    }, [pathname]);

    return null;
};

const MainLayout = lazy(() => import('./components/MainLayout'));

const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Verify = lazy(() => import('./pages/Verify'));
const Game = lazy(() => import('./pages/Game'));
const GameHistory = lazy(() => import('./pages/GameHistory'));
const GameAnalysis = lazy(() => import('./pages/GameAnalysis'));
const Settings = lazy(() => import('./pages/Settings'));
const Themes = lazy(() => import('./pages/Themes'));
const TournamentLobby = lazy(() => import('./pages/TournamentLobby'));
const TournamentDashboard = lazy(() => import('./pages/TournamentDashboard'));
const PublicProfile = lazy(() => import('./pages/PublicProfile'));
const PlayAI = lazy(() => import('./pages/PlayAI'));
const PickGender = lazy(() => import('./pages/PickGender'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const Docs = lazy(() => import('./pages/Docs'));
const NotFound = lazy(() => import('./pages/NotFound'));
const ActiveGames = lazy(() => import('./pages/dashboard/ActiveGames'));
const Tournaments = lazy(() => import('./pages/dashboard/Tournaments'));
const Friends = lazy(() => import('./pages/dashboard/Friends'));
const Analysis = lazy(() => import('./pages/dashboard/Analysis'));

const PageFallback = (
    <div className="flex-1 flex items-center justify-center py-24 text-sm text-muted-foreground">
        Loading…
    </div>
);

const HybridLayout = () => {
    const { isAuthenticated, loading } = useAuth();

    if (loading) {
        return PageFallback;
    }

    if (isAuthenticated) {
        return <MainLayout />;
    }

    return (
        <>
            <Navbar />
            <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none pt-24 pb-16 px-4 sm:px-6">
                <div className="max-w-6xl mx-auto">
                    <Outlet />
                </div>
            </main>
        </>
    );
};

function App() {
    return (
        <AuthProvider>
            <ThemeProvider>
                <SocketProvider>
                    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                        <RouteMeta />
                        <NotificationProvider>
                            <a href="#main-content" className="skip-link">
                                Skip to main content
                            </a>
                            <GameRejoinHandler />
                            <div className="min-h-screen flex flex-col bg-background text-foreground transition-colors duration-200">
                                <NotificationPopup />
                                <Suspense fallback={PageFallback}>
                                    <Routes>
                                    <Route path="/" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><Landing /></main></>} />
                                    <Route path="/login" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><Login /></main></>} />
                                    <Route path="/register" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><Register /></main></>} />
                                    <Route path="/verify" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><Verify /></main></>} />
                                    <Route path="/docs" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><Docs /></main></>} />
                                    <Route path="/docs/:sectionId" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><Docs /></main></>} />
                                    <Route path="/privacy" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><LegalPage variant="privacy" /></main></>} />
                                    <Route path="/terms" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><LegalPage variant="terms" /></main></>} />
                                    <Route path="/terms-and-conditions" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><LegalPage variant="conditions" /></main></>} />

                                    <Route element={<HybridLayout />}>
                                        <Route path="/play-ai" element={<PlayAI />} />
                                        <Route path="/analysis" element={<GameAnalysis />} />
                                    </Route>

                                    <Route element={<PrivateRoute><MainLayout /></PrivateRoute>}>
                                        <Route path="/dashboard" element={<ActiveGames />} />
                                        <Route path="/dashboard/tournaments" element={<Tournaments />} />
                                        <Route path="/dashboard/friends" element={<Friends />} />
                                        <Route path="/dashboard/analysis" element={<Analysis />} />

                                        <Route path="/dashboard/history" element={<GameHistory />} />
                                        <Route path="/themes" element={<Themes />} />
                                        <Route path="/settings" element={<Settings />} />
                                        <Route path="/pick-gender" element={<PickGender />} />
                                        <Route path="/profile/:username" element={<PublicProfile />} />

                                        <Route path="/game/:roomId" element={<Game />} />
                                        <Route path="/game/:gameId/analysis" element={<GameAnalysis />} />

                                        <Route path="/tournament/:tournamentId/lobby" element={<TournamentLobby />} />
                                        <Route path="/tournament/:tournamentId" element={<TournamentDashboard />} />

                                        <Route path="/history" element={<Navigate to="/dashboard/history" replace />} />
                                    </Route>

                                    <Route path="*" element={<><Navbar /><main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none"><NotFound /></main></>} />
                                </Routes>
                                </Suspense>
                            </div>
                        </NotificationProvider>
                    </Router>
                </SocketProvider>
            </ThemeProvider>
        </AuthProvider>
    );
}

export default App;
