import { createContext, useState, useContext, useLayoutEffect } from 'react';
import { THEMES, getThemeKeys, migrateLegacyTheme } from '../config/themes';
import { PIECE_SETS, getPieceSetKeys, normalizePieceSet, renderPieceSvg } from '../config/pieceSets';

const ThemeContext = createContext();

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme must be used within ThemeProvider');
    }
    return context;
};

export const ThemeProvider = ({ children }) => {
    const [theme, setTheme] = useState(() => {
        const savedTheme = localStorage.getItem('theme');
        if (!savedTheme) return 'neon';

        const themeKeys = getThemeKeys();
        if (!themeKeys.includes(savedTheme)) {
            const migratedTheme = migrateLegacyTheme(savedTheme);
            localStorage.setItem('theme', migratedTheme);
            return migratedTheme;
        }

        return savedTheme;
    });

    useLayoutEffect(() => {
        const root = document.documentElement;
        root.classList.remove('light');
        root.classList.add('dark');
        root.style.colorScheme = 'dark';
        localStorage.setItem('theme', theme);
    }, [theme]);

    const [pieceSet, setPieceSet] = useState(() => normalizePieceSet(localStorage.getItem('pieceSet')));

    useLayoutEffect(() => {
        localStorage.setItem('pieceSet', pieceSet);
    }, [pieceSet]);

    const changeTheme = (newTheme) => {
        if (getThemeKeys().includes(newTheme)) {
            setTheme(newTheme);
        }
    };

    const changePieceSet = (nextSet) => {
        if (PIECE_SETS[nextSet]) setPieceSet(nextSet);
    };

    const currentConfig = THEMES[theme] || THEMES.neon;

    const value = {
        theme,
        changeTheme,
        themes: getThemeKeys(),
        themeConfig: THEMES,
        boardTheme: currentConfig.board,
        isLight: false,
        pieceSet,
        changePieceSet,
        pieceSets: getPieceSetKeys(),
        pieceSetConfig: PIECE_SETS,
        customPieces: PIECE_SETS[pieceSet]?.customPieces,
        renderPiece: (pieceCode, size = 36) => renderPieceSvg(pieceSet, pieceCode, size)
    };

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
