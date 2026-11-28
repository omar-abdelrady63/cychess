export const PIECE_CODES = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];

// All shapes drawn on a 45x45 grid. body = filled paths, details = inner contour strokes,
// circles = filled [cx, cy, r].
const BASE = 'M11 39h23v-4H11z';

const TOURNAMENT_SHAPES = {
    P: {
        body: ['m22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47C28.06 24.84 29 23.03 29 21c0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z'],
    },
    R: {
        body: ['M9 39h27v-3H9v3z', 'M12 36v-4h21v4H12z', 'M14 29.5v-13h17v13H14z', 'M14 16.5L11 14h23l-3 2.5H14z', 'M11 14V9h4v2h5V9h5v2h5V9h4v5H11z', 'M12.5 32l1.5-2.5h17l1.5 2.5h-20z'],
        details: ['M12 35.5h21', 'M13 31.5h19', 'M14 29.5h17', 'M14 16.5h17', 'M11 14h23'],
    },
    N: {
        body: ['M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21', 'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3'],
        details: ['M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z', 'M24.55 10.4c8.95 1.45 13.3 8.1 12.95 27.6'],
    },
    B: {
        body: ['M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z', 'M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z'],
        circles: [[22.5, 8, 2.5]],
        details: ['M17.5 26h10', 'M15 30h15', 'M17.5 19c3-1.5 7-1.5 10 0'],
    },
    Q: {
        body: ['M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z', 'M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1 2.5-1 2.5-1.5 1.5 0 2.5 0 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z'],
        circles: [[6, 12, 2], [14, 9, 2], [22.5, 8, 2], [31, 9, 2], [39, 12, 2]],
        details: ['M11.5 30c3.5-1 18.5-1 22 0', 'M12 33.5c6-1 15-1 21 0'],
    },
    K: {
        body: ['M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5z', 'M12.5 37c5.5 3.5 14.5 3.5 20 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 6 10.5 6 10.5v7z'],
        circles: [[22.5, 8.8, 2.7]],
        details: ['M12.5 30c5.5-3 14.5-3 20 0', 'M12.5 33.5c5.5-3 14.5-3 20 0', 'M12.5 37c5.5-3 14.5-3 20 0'],
    },
};

const STAUNTON_SHAPES = {
    P: {
        body: [BASE, 'M22.5 8a5 5 0 0 0-3.2 8.85C16.8 18.4 15.5 21 15.5 24h3.5c-1 4-3 7.5-5.5 11h18c-2.5-3.5-4.5-7-5.5-11h3.5c0-3-1.3-5.6-3.8-7.15A5 5 0 0 0 22.5 8z'],
        details: ['M17.5 24h10'],
    },
    R: {
        body: [BASE, 'M13.5 35l1.5-3h15l1.5 3z', 'M15 32V17h15v15z', 'M12 17V10h4v3h4.5v-3h4v3H29v-3h4v7z'],
        details: ['M15.5 20h14', 'M15.5 29h14'],
    },
    N: {
        body: [BASE, 'M14 35c0-6 2-10 5-13h-3l-3 3-3-2 2-5c2-6.5 7-10.5 13-9.5L30 6l-1 8.5c4 4.5 6 11.5 6 20.5z'],
        details: ['M24 13c3.5 4 5 11 5 21'],
        circles: [[19, 15, 1.4]],
    },
    B: {
        body: [BASE, 'M15 35c1-4 3-6 3.5-10h8c.5 4 2.5 6 3.5 10z', 'M17.5 25c-2-2-3.5-4.5-3.5-7.5C14 13 18 10.5 22.5 8.5 27 10.5 31 13 31 17.5c0 3-1.5 5.5-3.5 7.5z'],
        details: ['M17 18.5c3-1.4 8-1.4 11 0', 'M18 25h9'],
        circles: [[22.5, 6.5, 2.2]],
    },
    Q: {
        body: [BASE, 'M13 35l-1-4h21l-1 4z', 'M12 31L9 14l6.5 9 2-12 5 11 5-11 2 12 6.5-9-3 17z'],
        details: ['M12.5 28h20'],
        circles: [[9, 13.5, 2.2], [17.5, 10.5, 2.2], [27.5, 10.5, 2.2], [36, 13.5, 2.2]],
    },
    K: {
        body: [
            BASE,
            'M13 35l-1-4h21l-1 4z',
            'M18 22L22.5 11.5L27 22Z',
            'M12.5 31c-2-4-3-8-1-11 2.5-3.5 7-3 11 1 4-4 8.5-4.5 11-1 2 3 1 7-1 11z',
        ],
        details: ['M13 27.5h19', 'M14 23.5c2.6-1.4 5.7-1 8.5 1.2 2.8-2.2 5.9-2.6 8.5-1.2'],
        circles: [[22.5, 9, 2.4]],
    },
};

const BAUHAUS_BASE = 'M12 39h21v-4H12z';
const BAUHAUS_SHAPES = {
    P: { body: [BAUHAUS_BASE, 'M19.5 35V24h6v11z'], circles: [[22.5, 17.5, 6]] },
    R: { body: [BAUHAUS_BASE, 'M14 35V10h4.5v5h2.5v-5h3v5h2.5v-5H31v25z'], details: ['M14 20h17'] },
    N: { body: [BAUHAUS_BASE, 'M15 35V18l7.5-8H31v25z'], details: ['M15 24h8.5v11'] },
    B: { body: [BAUHAUS_BASE, 'M16.5 35V21l6-12 6 12v14z'], details: ['M17.5 20h10'] },
    Q: { body: [BAUHAUS_BASE, 'M16 35V19h13v16z', 'M16 19l2.5-5 4 3 4-3 2.5 5z'], circles: [[22.5, 9.5, 4]] },
    K: { body: [BAUHAUS_BASE, 'M15.5 35V18h14v17z', 'M22.5 5l6 6-6 6-6-6z'], details: ['M15.5 24h14'] },
};

const PALETTES = {
    classic: {
        w: { fill: '#FFFFFF', stroke: '#111827', detail: '#111827', width: 1.5, join: 'round' },
        b: { fill: '#111827', stroke: '#111827', detail: '#F8FAFC', width: 1.5, join: 'round' },
    },
    neo: {
        w: { fill: '#F8FAFC', stroke: '#1E293B', detail: '#94A3B8', width: 2, join: 'round' },
        b: { fill: '#253041', stroke: '#0B0F17', detail: '#7C8EA6', width: 2, join: 'round' },
    },
    wood: {
        w: { fill: 'url(#cy-wood-w)', stroke: '#4A3520', detail: '#8A6A42', width: 1.4, join: 'round' },
        b: { fill: 'url(#cy-wood-b)', stroke: '#0E0805', detail: '#B89372', width: 1.4, join: 'round' },
    },
    engraved: {
        w: { fill: '#FAF8F2', stroke: '#18181B', detail: '#18181B', width: 1.6, join: 'miter' },
        b: { fill: 'url(#cy-engrave-b)', stroke: '#18181B', detail: '#18181B', width: 1.6, join: 'miter' },
    },
    minimal: {
        w: { fill: '#F1F5F9', stroke: '#0F172A', detail: '#94A3B8', width: 1.3, join: 'miter' },
        b: { fill: '#1F2937', stroke: '#0B0F17', detail: '#6B7280', width: 1.3, join: 'miter' },
    },
};

const WOOD_DEFS = (
    <defs>
        <linearGradient id="cy-wood-w" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#FFF7E2" />
            <stop offset="0.55" stopColor="#F2DDA9" />
            <stop offset="1" stopColor="#CFA96E" />
        </linearGradient>
        <linearGradient id="cy-wood-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#5C4033" />
            <stop offset="0.55" stopColor="#2E1E16" />
            <stop offset="1" stopColor="#160D08" />
        </linearGradient>
    </defs>
);

const ENGRAVE_DEFS = (
    <defs>
        <pattern id="cy-engrave-b" width="4" height="3" patternUnits="userSpaceOnUse">
            <rect width="4" height="3" fill="#CBD5E1" />
            <path d="M0 1.5h4" stroke="#18181B" strokeWidth="1.6" />
        </pattern>
    </defs>
);

const svgFrame = (children, size) => (
    <svg
        viewBox="0 0 45 45"
        width={size}
        height={size}
        aria-hidden="true"
        focusable="false"
        style={{ display: 'block' }}
    >
        {children}
    </svg>
);

function drawShape(shape, p, extra = null) {
    return (
        <g strokeLinejoin={p.join} strokeLinecap="round">
            {extra}
            {shape.body.map((d, i) => (
                <path key={`b${i}`} d={d} fill={p.fill} stroke={p.stroke} strokeWidth={p.width} />
            ))}
            {(shape.circles || []).map(([cx, cy, r], i) => (
                <circle key={`c${i}`} cx={cx} cy={cy} r={r} fill={p.fill} stroke={p.stroke} strokeWidth={p.width} />
            ))}
            {(shape.details || []).map((d, i) => (
                <path key={`d${i}`} d={d} fill="none" stroke={p.detail} strokeWidth={p.width * 0.7} />
            ))}
        </g>
    );
}

const RENDERERS = {
    classic: (color, type) => drawShape(TOURNAMENT_SHAPES[type], PALETTES.classic[color]),
    neo: (color, type) => drawShape(STAUNTON_SHAPES[type], PALETTES.neo[color]),
    wood: (color, type) => (
        <>
            {WOOD_DEFS}
            {drawShape(STAUNTON_SHAPES[type], PALETTES.wood[color])}
            <path d="M12 37h21" fill="none" stroke={PALETTES.wood[color].detail} strokeWidth="0.9" />
        </>
    ),
    engraved: (color, type) => (
        <>
            {ENGRAVE_DEFS}
            {drawShape(STAUNTON_SHAPES[type], PALETTES.engraved[color])}
        </>
    ),
    minimal: (color, type) => drawShape(BAUHAUS_SHAPES[type], PALETTES.minimal[color]),
    algebraic: (color, type) => {
        const white = color === 'w';
        return (
            <g>
                <circle cx="22.5" cy="22.5" r="17.5" fill={white ? '#F8FAFC' : '#18202A'} stroke="#0F172A" strokeWidth="1.8" />
                <circle cx="22.5" cy="22.5" r="14" fill="none" stroke={white ? '#CBD5E1' : '#64748B'} strokeWidth="1" />
                <text
                    x="22.5"
                    y="29.5"
                    fontSize="19"
                    fontWeight="700"
                    fontFamily="'JetBrains Mono', ui-monospace, monospace"
                    textAnchor="middle"
                    fill={white ? '#0F172A' : '#F8FAFC'}
                >
                    {type}
                </text>
            </g>
        );
    },
};

function buildCustomPieces(setKey) {
    const pieces = {};
    for (const code of PIECE_CODES) {
        const node = RENDERERS[setKey](code[0], code[1]);
        pieces[code] = ({ squareWidth }) => svgFrame(node, squareWidth);
    }
    return pieces;
}

const SET_META = {
    classic: { name: 'Classic Royal', description: 'Tournament silhouettes recreated with royal orb finials.' },
    neo: { name: 'Club Neo', description: 'Smooth modern silhouettes with bold outlines for fast blitz play.' },
    wood: { name: 'Carved Boxwood', description: 'Turned boxwood and ebony pieces with warm lathe shading.' },
    engraved: { name: 'Book Engraved', description: 'Print diagram style with fine inner contour lines.' },
    minimal: { name: 'Bauhaus Geometric', description: 'Architectural forms inspired by the 1923 Hartwig Bauhaus set.' },
    algebraic: { name: 'Algebraic Discs', description: 'Circular study tokens with high-legibility K Q R B N P notation.' },
};

// Built once so <Chessboard customPieces> keeps a stable reference across re-renders.
export const PIECE_SETS = Object.fromEntries(
    Object.entries(SET_META).map(([key, meta]) => [
        key,
        { ...meta, customPieces: buildCustomPieces(key) },
    ])
);

export const getPieceSetKeys = () => Object.keys(PIECE_SETS);

export const normalizePieceSet = (key) => (PIECE_SETS[key] ? key : 'classic');

export function renderPieceSvg(setKey, pieceCode, size = 36) {
    const renderer = RENDERERS[normalizePieceSet(setKey)];
    return svgFrame(renderer(pieceCode[0], pieceCode[1]), size);
}
