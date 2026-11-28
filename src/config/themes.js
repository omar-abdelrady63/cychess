export const THEMES = {
    neon: {
        name: 'Tournament Baize',
        description: 'Crisp sage white paired with deep tournament emerald squares.',
        board: { light: '#E6ECE8', dark: '#547A67' }
    },
    ivory: {
        name: 'Club Slate',
        description: 'High-clarity light grey squares with muted slate greens.',
        board: { light: '#EAECEF', dark: '#6F8778' }
    },
    amber: {
        name: 'Walnut & Brass',
        description: 'Warm maple squares paired with classic walnut wood.',
        board: { light: '#E8D8BE', dark: '#8C6239' }
    },
    blue: {
        name: 'Cobalt Study',
        description: 'Cool ice-blue squares with deep cobalt tournament tones.',
        board: { light: '#DCE4F2', dark: '#4A658A' }
    },
    teal: {
        name: 'Nordic Pine',
        description: 'Soft sea-glass light squares with mineral teal darks.',
        board: { light: '#DCE8E6', dark: '#4F7B78' }
    },
    discord: {
        name: 'Studio Graphite',
        description: 'Neutral chalk squares with balanced graphite contrast.',
        board: { light: '#E2E4E8', dark: '#666D77' }
    }
};

export const getThemeKeys = () => Object.keys(THEMES);

export const migrateLegacyTheme = () => 'neon';
