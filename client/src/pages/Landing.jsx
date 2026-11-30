import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
    PhArrowRight,
    PhArrowCounterClockwise,
    PhSword,
    PhTrophy,
    PhRobot,
    PhChartLineUp,
    PhCaretRight,
    PhCheckCircle,
    PhStar
} from '../components/PhosphorIcons';

const GITHUB_REPO_URL = 'https://github.com/omar-abdelrady63/cychess';

const INITIAL_PREVIEW_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

const SAMPLE_EVALS = [
    { ply: '12. Nxe5', badge: 'Best', evalStr: '+0.18', tone: 'text-[var(--success)]' },
    { ply: '13... Bxc3', badge: 'Inaccuracy', evalStr: '+1.12', tone: 'text-[var(--warning)]' },
    { ply: '14. Qh5', badge: 'Brilliant', evalStr: '+3.40', tone: 'text-primary' }
];

const SAMPLE_DNA = [
    { label: 'Aggression and king attacks', value: 78, color: '#E55353' },
    { label: 'Tactical sharpness', value: 84, color: '#14B8A6' },
    { label: 'Piece trade appetite', value: 46, color: '#E5A94E' },
    { label: 'Middlegame pawn play', value: 62, color: '#4C8BF5' },
    { label: 'Endgame precision', value: 71, color: '#34B37B' }
];

const BENEFITS = [
    {
        icon: PhChartLineUp,
        title: 'Unlimited browser move grading',
        detail: 'Inspect centipawn loss, blunders, and best continuations at depth 16 right inside your browser with zero daily caps.'
    },
    {
        icon: PhRobot,
        title: 'Maia 2 clones of real opponents',
        detail: 'Import games from CyChess, Lichess, Chess.com, or PGN files to spar against a bot modeled on any player repertoire.'
    },
    {
        icon: PhTrophy,
        title: 'Automated Swiss club brackets',
        detail: 'Launch 1 to 20 round tournaments with a 6 character code, automatic pairings, live standings, and spectator boards.'
    },
    {
        icon: PhSword,
        title: 'Distraction free boards and clocks',
        detail: 'Queue across 6 live clock presets from 1 minute Bullet to 60 minute Classical with 6 themes and 6 vector piece sets.'
    }
];

const HOW_IT_WORKS = [
    {
        step: '01',
        title: 'Claim your free handle',
        detail: 'Register in thirty seconds with email verification, or test the lobby immediately in guest mode.'
    },
    {
        step: '02',
        title: 'Play live, run a Swiss lobby, or clone a style',
        detail: 'Queue by rating, send a private friend room link, or build a custom Maia 2 opponent from public game archives.'
    },
    {
        step: '03',
        title: 'Study every critical turn',
        detail: 'Open post game Stockfish 16 analysis or paste external PGNs to turn mistakes into rating gains.'
    }
];

const PLATFORM_METRICS = [
    { value: '6', label: 'Live clock presets' },
    { value: '20', label: 'Max Swiss rounds' },
    { value: '16', label: 'Browser engine depth' },
    { value: '0', label: 'Analysis paywalls' }
];

const TESTIMONIAL_SLOTS = [
    {
        quote: '{{testimonial_club_organizer}}',
        author: '{{club_organizer_name}}',
        role: 'Club tournament director'
    },
    {
        quote: '{{testimonial_competitive_player}}',
        author: '{{competitive_player_name}}',
        role: 'Rapid and Blitz competitor'
    }
];

const FAQ_ITEMS = [
    {
        q: 'Is Stockfish 16 game review completely free?',
        a: 'Yes. Stockfish 16 runs inside your browser tab using WebAssembly, so you can grade every finished game or pasted PGN without daily analysis limits or paid tiers.'
    },
    {
        q: 'How do Maia 2 player clones work?',
        a: 'You supply a CyChess handle, Lichess username, Chess.com username, or PGN file. CyChess extracts opening preferences and five playstyle dimensions to train a bot that mirrors human decisions.'
    },
    {
        q: 'Can I try CyChess without creating an account?',
        a: 'Yes. You can play moves directly on the interactive hero board or open the play lobby as a guest. Creating a free account unlocks saved ratings, Swiss tournaments, and custom Maia 2 clones.'
    },
    {
        q: 'What time controls are supported for live play?',
        a: 'Live matchmaking and private challenge links support Bullet, Blitz, Rapid, and Classical clocks from 1 minute up to 60 minutes.'
    },
    {
        q: 'How do Swiss tournaments handle pairings?',
        a: 'Create a tournament from the lobby, share the 6 character invite code, and CyChess pairs each round automatically while tracking live standings and spectator rooms.'
    },
    {
        q: 'Can I import games from Lichess or Chess.com?',
        a: 'Yes. You can paste any standard PGN or FEN directly into the analysis board, or point the Maia 2 bot trainer at public Lichess and Chess.com archives.'
    },
    {
        q: 'Does CyChess work cleanly on mobile phones?',
        a: 'Yes. Boards, clocks, move logs, and tournament brackets adapt cleanly down to 390px viewports with bottom navigation inside the play lobby.'
    },
    {
        q: 'Can I switch board colors and chess pieces?',
        a: 'Yes. Six interface and board themes, including Club Ivory light mode and Walnut and Brass, pair with six custom vector piece sets.'
    }
];

const RevealSection = ({ as: Tag = 'section', className = '', children, ...props }) => {
    const ref = useRef(null);
    const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

    useEffect(() => {
        const el = ref.current;
        if (!el || visible || typeof IntersectionObserver === 'undefined') return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setVisible(true);
                    observer.disconnect();
                }
            },
            { threshold: 0.12, rootMargin: '0px 0px -32px 0px' }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [visible]);

    return (
        <Tag ref={ref} className={`lp-reveal ${visible ? 'is-visible' : ''} ${className}`} {...props}>
            {children}
        </Tag>
    );
};

const TaglineReveal = ({ text }) => {
    const words = text.split(' ');
    const sectionRef = useRef(null);
    const [activeCount, setActiveCount] = useState(() => {
        if (typeof window === 'undefined') return words.length;
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? words.length : 0;
    });

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reduced) {
            setActiveCount(words.length);
            return;
        }

        const el = sectionRef.current;
        if (!el) return;

        let rafId = 0;
        let inView = false;

        const updateProgress = () => {
            rafId = 0;
            if (!sectionRef.current) return;
            const rect = sectionRef.current.getBoundingClientRect();
            const vh = window.innerHeight || 800;
            const start = vh * 0.85;
            const end = vh * 0.25;
            const raw = (start - rect.top) / Math.max(1, start - end);
            const clamped = Math.max(0, Math.min(1, raw));
            const nextCount = Math.round(clamped * words.length);
            setActiveCount((prev) => (prev === nextCount ? prev : nextCount));
        };

        const onScroll = () => {
            if (!inView || rafId) return;
            rafId = window.requestAnimationFrame(updateProgress);
        };

        if (typeof IntersectionObserver === 'undefined') {
            setActiveCount(words.length);
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                inView = entries.some((entry) => entry.isIntersecting);
                if (inView) {
                    updateProgress();
                }
            },
            { threshold: 0, rootMargin: '80px 0px 80px 0px' }
        );

        observer.observe(el);
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll, { passive: true });
        updateProgress();

        return () => {
            observer.disconnect();
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
            if (rafId) window.cancelAnimationFrame(rafId);
        };
    }, [words.length]);

    return (
        <section ref={sectionRef} id="tagline" aria-label="Core promise" className="py-20 lg:py-24 bg-[var(--lp-bg-alt)]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
                <p className="heading-4 sm:heading-3 lg:heading-2 max-w-[680px]">
                    {words.map((word, idx) => (
                        <span
                            key={`${idx}-${word}`}
                            className={`inline-block transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                idx < activeCount ? 'opacity-100 text-foreground' : 'opacity-30 text-foreground'
                            }`}
                        >
                            {word}
                            {idx < words.length - 1 ? '\u00A0' : ''}
                        </span>
                    ))}
                </p>
            </div>
        </section>
    );
};

const Landing = () => {
    const { user, isAuthenticated, loginAsGuest } = useAuth();
    const { boardTheme, customPieces } = useTheme();
    const navigate = useNavigate();

    const chessRef = useRef(new Chess(INITIAL_PREVIEW_FEN));
    const [fen, setFen] = useState(INITIAL_PREVIEW_FEN);
    const [selectedSquare, setSelectedSquare] = useState(null);
    const [optionSquares, setOptionSquares] = useState({});
    const [lastMoveSan, setLastMoveSan] = useState('');

    const isRegisteredUser = isAuthenticated && !user?.isGuest;
    const secondaryCtaTo = isRegisteredUser ? '/dashboard' : '/register';
    const secondaryCtaLabel = isRegisteredUser ? 'Open play lobby' : 'Create free account';

    const handleExplore = () => {
        loginAsGuest();
        navigate('/dashboard');
    };

    const resetBoard = () => {
        chessRef.current = new Chess(INITIAL_PREVIEW_FEN);
        setFen(INITIAL_PREVIEW_FEN);
        setSelectedSquare(null);
        setOptionSquares({});
        setLastMoveSan('');
    };

    const tryMove = (from, to) => {
        try {
            const move = chessRef.current.move({ from, to, promotion: 'q' });
            if (!move) return false;
            setFen(chessRef.current.fen());
            setLastMoveSan(move.san);
            setSelectedSquare(null);
            setOptionSquares({});
            return true;
        } catch {
            return false;
        }
    };

    const highlightMoves = (square) => {
        const moves = chessRef.current.moves({ square, verbose: true });
        if (!moves.length) {
            setOptionSquares({});
            return;
        }
        const next = {};
        moves.forEach((m) => {
            next[m.to] = {
                backgroundColor: chessRef.current.get(m.to)
                    ? 'rgba(52, 179, 123, 0.36)'
                    : 'rgba(52, 179, 123, 0.22)'
            };
        });
        next[square] = { backgroundColor: 'rgba(52, 179, 123, 0.44)' };
        setOptionSquares(next);
    };

    const onSquareClick = (square) => {
        if (!selectedSquare) {
            const piece = chessRef.current.get(square);
            if (piece && piece.color === chessRef.current.turn()) {
                setSelectedSquare(square);
                highlightMoves(square);
            }
            return;
        }
        if (square === selectedSquare) {
            setSelectedSquare(null);
            setOptionSquares({});
            return;
        }
        if (!tryMove(selectedSquare, square)) {
            const piece = chessRef.current.get(square);
            if (piece && piece.color === chessRef.current.turn()) {
                setSelectedSquare(square);
                highlightMoves(square);
            } else {
                setSelectedSquare(null);
                setOptionSquares({});
            }
        }
    };

    const turnLabel = chessRef.current.isGameOver()
        ? 'Game over'
        : chessRef.current.turn() === 'w'
            ? 'White to move'
            : 'Black to move';

    return (
        <div className="lp-shell bg-[var(--lp-bg)] text-foreground overflow-x-clip">
            {/* 1. Hero (Above the fold) */}
            <section id="hero" aria-labelledby="hero-heading" className="min-h-[calc(100svh-4rem)] pt-24 pb-16 lg:py-24 flex items-center">
                <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center hero-enter">
                    <div className="lg:col-span-7 flex flex-col items-start gap-6">
                        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] px-3 py-1 caption-3 text-muted-foreground">
                            <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
                            <span>Stockfish 16 WASM · Maia 2 player clones</span>
                        </span>

                        <h1 id="hero-heading" className="heading-3 sm:heading-2 lg:heading-1 lp-hero-heading max-w-[680px]">
                            Win more chess games
                            <br className="hidden sm:inline" /> without engine limits
                        </h1>

                        <p className="body-3 text-muted-foreground max-w-[680px]">
                            Play live matches from 1 to 60 minutes, grade every move locally in your browser with Stockfish 16, and train Maia 2 bots on real player archives for free.
                        </p>

                        <div className="flex flex-col items-start gap-2">
                            <a
                                href={GITHUB_REPO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="lp-btn-primary button-md"
                            >
                                <PhStar size={18} />
                                <span>Star on GitHub</span>
                                <PhArrowRight size={18} />
                            </a>
                            <p className="caption-2 text-muted-foreground">
                                Open source on GitHub · Free forever · Unlimited browser review
                            </p>
                        </div>

                        <div className="w-full max-w-[680px] grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                            <div className="rounded-xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-3">
                                <div className="font-mono title-4 text-foreground tabular-nums">1 to 60 min</div>
                                <div className="caption-4 text-muted-foreground mt-1">Live WebSocket clocks</div>
                            </div>
                            <div className="rounded-xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-3">
                                <div className="font-mono title-4 text-foreground tabular-nums">Depth 16</div>
                                <div className="caption-4 text-muted-foreground mt-1">Local Stockfish WASM</div>
                            </div>
                            <div className="rounded-xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-3">
                                <div className="font-mono title-4 text-foreground">Maia 2</div>
                                <div className="caption-4 text-muted-foreground mt-1">Real player clones</div>
                            </div>
                        </div>
                    </div>

                    <aside aria-label="Interactive chess preview" className="lg:col-span-5 w-full max-w-[460px] mx-auto lg:ml-auto">
                        <div className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-4 flex flex-col gap-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 caption-3 text-muted-foreground">
                                    <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
                                    <span>Italian Game</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-foreground">{turnLabel}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={resetBoard}
                                    className="lp-btn-ghost button-xsm rounded-lg py-1 px-2"
                                >
                                    <PhArrowCounterClockwise size={14} />
                                    <span>Reset</span>
                                </button>
                            </div>

                            <div className="rounded-lg overflow-hidden border border-[var(--lp-border)]">
                                <Chessboard
                                    position={fen}
                                    onPieceDrop={tryMove}
                                    onSquareClick={onSquareClick}
                                    customSquareStyles={optionSquares}
                                    customLightSquareStyle={{ backgroundColor: boardTheme.light }}
                                    customDarkSquareStyle={{ backgroundColor: boardTheme.dark }}
                                    customPieces={customPieces}
                                    animationDuration={150}
                                />
                            </div>

                            <div className="rounded-lg bg-[var(--lp-surface)] border border-[var(--lp-border)] px-3 py-2 flex items-center justify-between gap-2">
                                <span className="caption-4 text-muted-foreground">
                                    {lastMoveSan ? 'Last move played' : 'Select any piece on turn to test legal moves'}
                                </span>
                                {lastMoveSan && (
                                    <span className="font-mono caption-3 text-primary">{lastMoveSan}</span>
                                )}
                            </div>
                        </div>
                    </aside>
                </div>
            </section>

            {/* 2. Problem to Solution + Engine & DNA Preview */}
            <RevealSection id="why-cychess" aria-labelledby="problem-heading" className="py-20 lg:py-24 bg-[var(--lp-bg-alt)]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                    <div className="lg:col-span-5 flex flex-col items-start gap-4">
                        <span className="caption-3 text-primary">Why players switch</span>
                        <h2 id="problem-heading" className="heading-3 text-foreground">
                            Stop hitting daily paywalls after your sharpest games
                        </h2>
                        <p className="body-3 text-muted-foreground">
                            Most chess sites lock full engine review behind monthly tiers. CyChess runs Stockfish 16 in your browser tab via WebAssembly and maps your habits onto a five axis Maia 2 profile at zero cost.
                        </p>
                        <div className="pt-2">
                            <Link
                                to={isRegisteredUser ? '/dashboard/analysis' : '/register'}
                                className="lp-btn-secondary button-sm"
                            >
                                <span>{isRegisteredUser ? 'Open game analysis' : 'Unlock local analysis'}</span>
                                <PhArrowRight size={16} />
                            </Link>
                        </div>
                    </div>

                    <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <article className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-4 flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                                <span className="title-4 text-foreground">Evaluation log</span>
                                <span className="caption-4 font-mono text-muted-foreground">Depth 16</span>
                            </div>
                            <div className="flex flex-col gap-2">
                                {SAMPLE_EVALS.map((row) => (
                                    <div
                                        key={row.ply}
                                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--lp-surface)] border border-[var(--lp-border)]"
                                    >
                                        <span className="font-mono body-5 text-foreground">{row.ply}</span>
                                        <div className="flex items-center gap-2">
                                            <span className={`caption-3 ${row.tone}`}>{row.badge}</span>
                                            <span className="font-mono caption-4 text-muted-foreground tabular-nums">{row.evalStr}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </article>

                        <article className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-4 flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                                <span className="title-4 text-foreground">Playstyle DNA</span>
                                <span className="caption-4 font-mono text-muted-foreground">Maia 2</span>
                            </div>
                            <div className="flex flex-col gap-3">
                                {SAMPLE_DNA.map((axis) => (
                                    <div key={axis.label} className="flex flex-col gap-1">
                                        <div className="flex justify-between gap-2">
                                            <span className="caption-4 text-muted-foreground">{axis.label}</span>
                                            <span className="font-mono caption-3 text-foreground tabular-nums">{axis.value}</span>
                                        </div>
                                        <div className="h-2 rounded-full bg-[var(--lp-surface)] overflow-hidden">
                                            <div className="h-full rounded-full" style={{ width: `${axis.value}%`, backgroundColor: axis.color }} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </article>
                    </div>
                </div>
            </RevealSection>

            {/* 3. Benefits */}
            <RevealSection id="benefits" aria-labelledby="benefits-heading" className="py-20 lg:py-24 bg-[var(--lp-bg)]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-12">
                    <div className="max-w-[680px] flex flex-col gap-3">
                        <span className="caption-3 text-primary">Built for improvement</span>
                        <h2 id="benefits-heading" className="heading-3 text-foreground">
                            Four ways CyChess sharpens every match
                        </h2>
                        <p className="body-3 text-muted-foreground">
                            Live boards, Swiss brackets, and engine review share one fast interface without paywalls or cluttered sidebars.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {BENEFITS.map((item) => {
                            const Icon = item.icon;
                            return (
                                <article
                                    key={item.title}
                                    className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-8 flex flex-col gap-4"
                                >
                                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-primary flex items-center justify-center">
                                        <Icon size={20} />
                                    </div>
                                    <h3 className="heading-6 text-foreground">{item.title}</h3>
                                    <p className="body-6 text-muted-foreground">{item.detail}</p>
                                </article>
                            );
                        })}
                    </div>
                </div>
            </RevealSection>

            {/* 4. Mandatory Tagline Reveal (B11) */}
            <TaglineReveal text="Every game you play stays yours to study. Grade your blunders locally, clone real opponents, and run full Swiss brackets without hitting a daily review wall." />

            {/* 5. How it works */}
            <RevealSection id="how-it-works" aria-labelledby="steps-heading" className="py-20 lg:py-24 bg-[var(--lp-bg)]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-12">
                    <div className="max-w-[680px] flex flex-col gap-3">
                        <span className="caption-3 text-primary">How it works</span>
                        <h2 id="steps-heading" className="heading-3 text-foreground">
                            From first challenge to post game review in three steps
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {HOW_IT_WORKS.map((item) => (
                            <article
                                key={item.step}
                                className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-8 flex flex-col gap-4"
                            >
                                <span className="font-mono caption-3 text-primary">{item.step}</span>
                                <h3 className="heading-6 text-foreground">{item.title}</h3>
                                <p className="body-6 text-muted-foreground">{item.detail}</p>
                            </article>
                        ))}
                    </div>
                </div>
            </RevealSection>

            {/* 6. Social Proof */}
            <RevealSection id="proof" aria-labelledby="proof-heading" className="py-20 lg:py-24 bg-[var(--lp-bg-alt)]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-12">
                    <div className="max-w-[680px] flex flex-col gap-3">
                        <span className="caption-3 text-primary">Verified capabilities</span>
                        <h2 id="proof-heading" className="heading-3 text-foreground">
                            Real specifications and space for verified player voices
                        </h2>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        {PLATFORM_METRICS.map((metric) => (
                            <div
                                key={metric.label}
                                className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-6 flex flex-col gap-2"
                            >
                                <span className="font-mono heading-4 text-foreground tabular-nums">{metric.value}</span>
                                <span className="caption-2 text-muted-foreground">{metric.label}</span>
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {TESTIMONIAL_SLOTS.map((slot) => (
                            <article
                                key={slot.author}
                                className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-8 flex flex-col justify-between gap-6"
                            >
                                <p className="body-3 text-foreground">{slot.quote}</p>
                                <div className="flex flex-col gap-1">
                                    <span className="title-4 text-foreground">{slot.author}</span>
                                    <span className="caption-4 text-muted-foreground">{slot.role}</span>
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            </RevealSection>

            {/* 7. FAQ */}
            <RevealSection id="faq" aria-labelledby="faq-heading" className="py-20 lg:py-24 bg-[var(--lp-bg)]">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col gap-8">
                    <div className="max-w-[680px] flex flex-col gap-3">
                        <span className="caption-3 text-primary">Answers</span>
                        <h2 id="faq-heading" className="heading-3 text-foreground">
                            Frequently asked questions
                        </h2>
                    </div>

                    <div className="lp-faq flex flex-col gap-3">
                        {FAQ_ITEMS.map((item) => (
                            <details
                                key={item.q}
                                className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-6"
                            >
                                <summary className="title-3 text-foreground flex items-center gap-2 cursor-pointer">
                                    <PhCaretRight size={16} className="lp-caret shrink-0 text-muted-foreground" />
                                    <span>{item.q}</span>
                                </summary>
                                <p className="body-6 text-muted-foreground pt-4 pl-6">{item.a}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </RevealSection>

            {/* 8. Risk Reversal + Final CTA */}
            <RevealSection id="start" aria-labelledby="final-cta-heading" className="py-20 lg:py-24 bg-[var(--lp-bg-alt)]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6">
                    <div className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-8 sm:p-12 flex flex-col items-start lg:items-center lg:text-center gap-6">
                        <div className="flex flex-wrap items-center gap-4 caption-1 text-muted-foreground">
                            <span className="inline-flex items-center gap-2">
                                <PhCheckCircle size={18} className="text-primary shrink-0" />
                                <span>Free account forever</span>
                            </span>
                            <span className="inline-flex items-center gap-2">
                                <PhCheckCircle size={18} className="text-primary shrink-0" />
                                <span>No credit card required</span>
                            </span>
                            <span className="inline-flex items-center gap-2">
                                <PhCheckCircle size={18} className="text-primary shrink-0" />
                                <span>Export PGN archives anytime</span>
                            </span>
                        </div>

                        <h2 id="final-cta-heading" className="heading-3 sm:heading-2 text-foreground max-w-[680px]">
                            Play your next match with full local engine review
                        </h2>

                        <div className="flex flex-col items-start lg:items-center gap-3">
                            <a
                                href={GITHUB_REPO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="lp-btn-primary button-md"
                            >
                                <PhStar size={18} />
                                <span>Star on GitHub</span>
                                <PhArrowRight size={18} />
                            </a>

                            <div className="flex flex-wrap items-center gap-4 caption-2 text-muted-foreground">
                                <Link
                                    to={secondaryCtaTo}
                                    className="underline hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                >
                                    {secondaryCtaLabel}
                                </Link>
                                {!isRegisteredUser && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={handleExplore}
                                            className="underline hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                                        >
                                            Or open guest lobby first
                                        </button>
                                        <Link
                                            to="/login"
                                            className="underline hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                        >
                                            Already registered? Sign in
                                        </Link>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </RevealSection>

            {/* 9. Footer */}
            <footer className="py-12 bg-[var(--lp-bg)]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6">
                    <div className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                        <p className="caption-2 text-muted-foreground">
                            &copy; {new Date().getFullYear()} CyChess · Created by{' '}
                            <a
                                href="https://github.com/omar-abdelrady63"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-foreground hover:text-primary transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            >
                                Omar Abdelrady
                            </a>
                        </p>

                        <nav aria-label="Footer" className="flex flex-wrap items-center gap-6 caption-2 text-muted-foreground">
                            <a
                                href={GITHUB_REPO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            >
                                GitHub
                            </a>
                            <Link to="/play-ai" className="hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                Play vs AI
                            </Link>
                            <Link to="/docs" className="hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                Documentation
                            </Link>
                            <Link to="/privacy" className="hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                Privacy policy
                            </Link>
                            <Link to="/terms" className="hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                Terms of service
                            </Link>
                            <Link to="/terms-and-conditions" className="hover:text-foreground transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                Terms and conditions
                            </Link>
                        </nav>
                    </div>
                </div>
            </footer>
        </div>
    );
};

export default Landing;
