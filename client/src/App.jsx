import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { SocketProvider } from './context/SocketContext';
import Navbar from './components/Navbar';
import NotificationPopup from './components/NotificationPopup';
import GameRejoinHandler from './components/GameRejoinHandler';
import { NotificationProvider } from './context/NotificationContext';
import Landing from './pages/Landing';
import PrivateRoute from './components/PrivateRoute';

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
