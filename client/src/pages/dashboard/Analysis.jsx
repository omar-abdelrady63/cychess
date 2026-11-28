import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Play, AlertCircle, Compass, Cpu, Gauge, ArrowRight } from 'lucide-react';

const SAMPLES = [
    {
        label: 'Opera Game (1858)',
        white: 'Paul Morphy',
        black: 'Duke Karl / Count Isouard',
        pgn: '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#',
    },
    {
        label: "Scholar's Mate",
        white: 'White',
        black: 'Black',
        pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#',
    },
];

const Analysis = () => {
    const navigate = useNavigate();
    const [tab, setTab] = useState('pgn');
    const [pgn, setPgn] = useState('');
    const [fen, setFen] = useState('');
    const [depth, setDepth] = useState(12);
    const [error, setError] = useState('');

    const handleLaunch = (mode) => {
        setError('');
        try {
            const chess = new Chess();

            if (mode === 'board') {
                navigate('/analysis', {
                    state: { fen: chess.fen(), depth, white_player: { username: 'White' }, black_player: { username: 'Black' } },
                });
                return;
            }

            if (mode === 'pgn') {
                if (!pgn.trim()) throw new Error('Enter a PGN game record first.');
                try {
                    chess.loadPgn(pgn);
                } catch {
                    throw new Error('Could not parse PGN format.');
                }
                if (chess.history().length === 0) throw new Error('No playable moves found in PGN.');
                navigate('/analysis', { state: { pgn, depth } });
                return;
            }

            if (!fen.trim()) throw new Error('Enter a FEN string first.');
            try {
                chess.load(fen);
            } catch {
                throw new Error('Could not parse FEN position.');
            }
            navigate('/analysis', { state: { fen: chess.fen(), depth } });
        } catch (err) {
            setError(err.message || 'Could not start analysis.');
        }
    };

    return (
        <div className="space-y-6 pb-8 max-w-5xl mx-auto">
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="page-title">Game Analysis</h1>
                    <p className="text-muted-foreground text-sm mt-1">
                        Review any PGN, inspect a FEN, or explore lines live with Stockfish 19.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => handleLaunch('board')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#272727] hover:bg-[#313131] border border-[#313131] text-sm font-semibold text-foreground transition-colors cursor-pointer"
                >
                    <Compass size={16} className="text-[#34B37B]" aria-hidden="true" />
                    Analysis Board
                    <ArrowRight size={15} className="text-muted-foreground" aria-hidden="true" />
                </button>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <section className="lg:col-span-7 bg-[#1F1F1F] border border-[#313131] rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div role="tablist" aria-label="Import format" className="inline-flex p-1 rounded-lg bg-[#181818] border border-[#313131]">
                            {[
                                { id: 'pgn', label: 'Import PGN' },
                                { id: 'fen', label: 'Load FEN' },
                            ].map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === item.id}
                                    onClick={() => {
                                        setTab(item.id);
                                        setError('');
                                    }}
                                    className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-colors cursor-pointer ${
                                        tab === item.id
                                            ? 'bg-[#34B37B] text-[#071710]'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>

                        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#181818] border border-[#313131]" aria-label="Engine depth">
                            {[
                                { value: 12, label: 'Fast · 12' },
                                { value: 16, label: 'Deep · 16' },
                            ].map((opt) => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={depth === opt.value}
                                    onClick={() => setDepth(opt.value)}
                                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                        depth === opt.value
                                            ? 'bg-[#272727] text-foreground border border-[#313131]'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {error && (
                        <div role="alert" className="alert alert-error mb-0">
                            <AlertCircle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}

                    {tab === 'pgn' ? (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <label htmlFor="analysis-pgn-input" className="text-sm font-medium text-foreground">
                                    PGN moves or tags
                                </label>
                                <div className="flex items-center gap-2">
                                    {SAMPLES.map((s) => (
                                        <button
                                            key={s.label}
                                            type="button"
                                            onClick={() => {
                                                setPgn(`[White "${s.white}"]\n[Black "${s.black}"]\n${s.pgn}`);
                                                setError('');
                                            }}
                                            className="text-xs px-2.5 py-1 rounded-md bg-[#272727] hover:bg-[#313131] text-muted-foreground hover:text-foreground border border-[#313131] transition-colors cursor-pointer"
                                        >
                                            {s.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <textarea
                                id="analysis-pgn-input"
                                value={pgn}
                                onChange={(e) => setPgn(e.target.value)}
                                placeholder={'[Event "Club Match"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'}
                                rows={10}
                                className="input-field font-mono text-sm leading-relaxed resize-y"
                            />
                            <button
                                type="button"
                                onClick={() => handleLaunch('pgn')}
                                disabled={!pgn.trim()}
                                className="btn-primary w-full py-3 text-base"
                            >
                                <Play size={17} aria-hidden="true" />
                                Analyze Game
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div>
                                <label htmlFor="analysis-fen-input" className="block text-sm font-medium text-foreground mb-2">
                                    FEN string
                                </label>
                                <input
                                    id="analysis-fen-input"
                                    type="text"
                                    value={fen}
                                    onChange={(e) => setFen(e.target.value)}
                                    placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                                    className="input-field font-mono text-sm"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => handleLaunch('fen')}
                                disabled={!fen.trim()}
                                className="btn-primary w-full py-3 text-base"
                            >
                                <Play size={17} aria-hidden="true" />
                                Inspect Position
                            </button>
                        </div>
                    )}
                </section>

                <aside className="lg:col-span-5 bg-[#1F1F1F] border border-[#313131] rounded-2xl p-5 sm:p-6 space-y-4">
                    <h2 className="text-base font-bold text-foreground">What you get</h2>
                    <ul className="space-y-3.5 text-sm text-muted-foreground">
                        <li className="flex items-start gap-3">
                            <Cpu size={18} className="text-[#34B37B] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                                <strong className="text-foreground">Live variation lines:</strong> play any alternative move on the board to see Stockfish&apos;s best reply arrow and continuation.
                            </span>
                        </li>
                        <li className="flex items-start gap-3">
                            <Gauge size={18} className="text-[#34B37B] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                                <strong className="text-foreground">Accuracy &amp; key moments:</strong> win-probability graph, White/Black accuracy %, and one-click jump to mistakes and blunders.
                            </span>
                        </li>
                    </ul>
                </aside>
            </div>
        </div>
    );
};

export default Analysis;
