import { useTheme } from '../context/ThemeContext';
import { renderPieceSvg } from '../config/pieceSets';
import { Check } from 'lucide-react';

const PREVIEW_PIECES = ['wK', 'wQ', 'wN', 'bK', 'bN', 'bP'];

const ActivePill = () => (
    <span
        aria-hidden="true"
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold shrink-0"
    >
        <Check size={13} />
        Active
    </span>
);

const cardClass = (isActive) =>
    `rounded-2xl border-2 p-5 text-left transition-all cursor-pointer flex flex-col justify-between gap-4 ${
        isActive ? 'border-primary bg-[var(--accent-soft)]' : 'border-border bg-card hover:border-muted-foreground/40'
    }`;

const Themes = () => {
    const {
        theme: currentTheme,
        changeTheme,
        themes,
        themeConfig,
        boardTheme,
        pieceSet,
        changePieceSet,
        pieceSets,
        pieceSetConfig
    } = useTheme();

    return (
        <div className="space-y-10 pb-8">
            <header className="space-y-1">
                <h1 className="page-title">Board &amp; Pieces Themes</h1>
                <p className="text-muted-foreground text-sm sm:text-base">
                    Customize chessboard squares and piece styles.
                </p>
            </header>

            <section className="space-y-4">
                <h2 className="text-lg font-bold text-foreground">Piece sets</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {pieceSets.map((setKey) => {
                        const info = pieceSetConfig[setKey];
                        const isActive = pieceSet === setKey;
                        return (
                            <button
                                key={setKey}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() => changePieceSet(setKey)}
                                className={cardClass(isActive)}
                            >
                                <div className="flex items-start justify-between gap-3 w-full">
                                    <div>
                                        <span className="block font-bold text-foreground text-lg">{info.name}</span>
                                        <span className="block text-xs text-muted-foreground mt-0.5">{info.description}</span>
                                    </div>
                                    {isActive && <ActivePill />}
                                </div>
                                <div
                                    aria-hidden="true"
                                    className="grid grid-cols-6 w-full rounded-lg overflow-hidden border border-border"
                                >
                                    {PREVIEW_PIECES.map((code, idx) => (
                                        <div
                                            key={code}
                                            className="aspect-square flex items-center justify-center"
                                            style={{ backgroundColor: idx % 2 === 0 ? boardTheme.light : boardTheme.dark }}
                                        >
                                            {renderPieceSvg(setKey, code, 40)}
                                        </div>
                                    ))}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </section>

            <section className="space-y-4">
                <h2 className="text-lg font-bold text-foreground">Board themes</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {themes.map((themeKey) => {
                        const themeInfo = themeConfig[themeKey];
                        const isActive = currentTheme === themeKey;
                        const board = themeInfo.board || { light: '#E6ECE8', dark: '#547A67' };

                        return (
                            <button
                                key={themeKey}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() => changeTheme(themeKey)}
                                className={cardClass(isActive)}
                            >
                                <div className="flex items-start justify-between gap-3 w-full">
                                    <div>
                                        <span className="block font-bold text-foreground text-lg">{themeInfo.name}</span>
                                        <span className="block text-xs text-muted-foreground mt-0.5">{themeInfo.description}</span>
                                    </div>
                                    {isActive && <ActivePill />}
                                </div>

                                <div
                                    aria-hidden="true"
                                    className="grid grid-cols-4 w-full h-14 rounded-lg overflow-hidden border border-border"
                                >
                                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                                        const isLightSq = ((Math.floor(i / 4) + (i % 4)) % 2) === 0;
                                        return (
                                            <span
                                                key={i}
                                                style={{ backgroundColor: isLightSq ? board.light : board.dark }}
                                            />
                                        );
                                    })}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </section>
        </div>
    );
};

export default Themes;
