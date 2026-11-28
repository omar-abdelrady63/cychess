import { Dna, Sprout, Flame, Zap, Skull } from 'lucide-react';

export const AVATAR_SVGS = {
    // Nerd with orange hair, vivid green eyes, subtle freckles, preppy sweater vest, NO glasses
    sehs: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <radialGradient id="sehs-bg" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stop-color="#1E3A2F"/>
                <stop offset="100%" stop-color="#0F1B16"/>
            </radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#sehs-bg)"/>
        <!-- Shoulders & Sweater Vest -->
        <path d="M12 100 C14 78, 30 72, 50 72 C70 72, 86 78, 88 100 Z" fill="#1E293B"/>
        <path d="M36 72 L50 92 L64 72 Z" fill="#F8FAFC"/>
        <!-- Tiny green bow tie -->
        <polygon points="50,82 42,78 42,86" fill="#22C55E"/>
        <polygon points="50,82 58,78 58,86" fill="#22C55E"/>
        <circle cx="50" cy="82" r="2.2" fill="#15803D"/>
        <!-- Neck & Head -->
        <rect x="42" y="61" width="16" height="15" rx="6" fill="#EAC1A4"/>
        <ellipse cx="23" cy="52" rx="4.5" ry="6.5" fill="#F4CBB0"/>
        <ellipse cx="77" cy="52" rx="4.5" ry="6.5" fill="#F4CBB0"/>
        <path d="M24 46 C24 24, 76 24, 76 46 C76 66, 65 75, 50 75 C35 75, 24 66, 24 46 Z" fill="#FCE4D2"/>
        <!-- Cheek blush & light freckles -->
        <g fill="#D97736" opacity="0.55">
            <circle cx="33" cy="55" r="0.9"/><circle cx="37" cy="56.5" r="0.8"/><circle cx="35" cy="58.5" r="0.9"/>
            <circle cx="67" cy="55" r="0.9"/><circle cx="63" cy="56.5" r="0.8"/><circle cx="65" cy="58.5" r="0.9"/>
        </g>
        <!-- Tousled Vibrant Orange Hair -->
        <path d="M21 47 C18 28, 30 12, 50 11 C71 11, 82 27, 79 47 C77 36, 71 29, 64 27 C61 32, 54 34, 48 31 C45 35, 38 35, 34 30 C28 33, 24 38, 21 47 Z" fill="#E85D04"/>
        <path d="M29 24 C36 12, 56 10, 68 20 C61 17, 50 17, 42 22 C37 19, 32 21, 29 24 Z" fill="#FB8500"/>
        <path d="M45 12 C48 7, 56 8, 59 13 C55 12, 49 12, 45 12 Z" fill="#FFB703"/>
        <path d="M35 28 C42 24, 52 25, 58 29" fill="none" stroke="#C2410C" stroke-width="2" stroke-linecap="round"/>
        <!-- Brows -->
        <path d="M31 41 Q37 38 43 40" fill="none" stroke="#B45309" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M57 40 Q63 38 69 41" fill="none" stroke="#B45309" stroke-width="2.2" stroke-linecap="round"/>
        <!-- Vivid Green Eyes (No Glasses) -->
        <ellipse cx="37" cy="48" rx="5.5" ry="5" fill="#FFFFFF"/>
        <ellipse cx="63" cy="48" rx="5.5" ry="5" fill="#FFFFFF"/>
        <circle cx="37.5" cy="48.2" r="3.6" fill="#16A34A"/>
        <circle cx="63.5" cy="48.2" r="3.6" fill="#16A34A"/>
        <circle cx="37.5" cy="48.2" r="1.8" fill="#052E16"/>
        <circle cx="63.5" cy="48.2" r="1.8" fill="#052E16"/>
        <circle cx="39" cy="46.8" r="1.1" fill="#FFFFFF"/>
        <circle cx="65" cy="46.8" r="1.1" fill="#FFFFFF"/>
        <!-- Nose & Unbothered Nerd Grin -->
        <path d="M50 47 L48.5 55.5 Q50 57 52 55.5" fill="none" stroke="#D49B78" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M42 63 Q50 66.5 58 62.5" fill="none" stroke="#B87A5C" stroke-width="2" stroke-linecap="round"/>
    </svg>`,

    // Khaled: Same core features (olive skin, thick jet-black hair, dark sharp eyes, smirk, dark navy collar w/ amber trim) upgraded
    khaled: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <radialGradient id="khaled-bg" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stop-color="#382B19"/>
                <stop offset="100%" stop-color="#171412"/>
            </radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#khaled-bg)"/>
        <!-- Jacket -->
        <path d="M12 100 C15 78, 30 72, 50 72 C70 72, 85 78, 88 100 Z" fill="#162231"/>
        <path d="M36 72 L50 88 L64 72 L59 71 L50 81 L41 71 Z" fill="#E5A94E"/>
        <line x1="50" y1="88" x2="50" y2="100" stroke="#0F172A" stroke-width="2"/>
        <!-- Neck & Face -->
        <rect x="42" y="61" width="16" height="15" rx="5" fill="#CFA682"/>
        <ellipse cx="23" cy="51" rx="4.5" ry="6.5" fill="#DFB895"/>
        <ellipse cx="77" cy="51" rx="4.5" ry="6.5" fill="#DFB895"/>
        <path d="M24 44 C24 23, 76 23, 76 44 C76 62, 65 75, 50 75 C35 75, 24 62, 24 44 Z" fill="#E8C6A6"/>
        <!-- Thick Black Hair -->
        <path d="M22 47 C19 25, 31 11, 51 11 C71 11, 81 24, 78 47 C76 34, 71 27, 61 25 C52 27, 38 27, 30 29 C25 32, 23 39, 22 47 Z" fill="#141418"/>
        <path d="M30 22 C39 14, 58 13, 68 20 C60 18, 45 19, 34 24 Z" fill="#2A2A32"/>
        <!-- Confident Brows & Sharp Dark Eyes -->
        <path d="M30 41 L44 43" fill="none" stroke="#18181B" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M70 41 L56 43" fill="none" stroke="#18181B" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="37" cy="48.5" rx="5.2" ry="4.2" fill="#FFFFFF"/>
        <ellipse cx="63" cy="48.5" rx="5.2" ry="4.2" fill="#FFFFFF"/>
        <circle cx="37.5" cy="48.5" r="3.2" fill="#1E1B18"/>
        <circle cx="62.5" cy="48.5" r="3.2" fill="#1E1B18"/>
        <circle cx="38.8" cy="47.2" r="1" fill="#FFFFFF"/>
        <circle cx="63.8" cy="47.2" r="1" fill="#FFFFFF"/>
        <!-- Nose & Cocky Smirk -->
        <path d="M50 47 L49 56 L52 57" fill="none" stroke="#B98B68" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M41 64 Q51 67 60 61.5" fill="none" stroke="#8C5B42" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,

    // Sheks (1200): Black guy, tight clean buzzcut, big prominent LONG narrow nose (NOT wide), warm chill vibe
    sheks: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <radialGradient id="sheks-bg" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stop-color="#17324A"/>
                <stop offset="100%" stop-color="#0E1726"/>
            </radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#sheks-bg)"/>
        <!-- Hoodie -->
        <path d="M12 100 C15 77, 30 71, 50 71 C70 71, 85 77, 88 100 Z" fill="#1F2937"/>
        <path d="M31 73 Q50 85 69 73 L64 69 Q50 78 36 69 Z" fill="#111827"/>
        <line x1="42" y1="81" x2="42" y2="96" stroke="#38BDF8" stroke-width="2" stroke-linecap="round"/>
        <line x1="58" y1="81" x2="58" y2="96" stroke="#38BDF8" stroke-width="2" stroke-linecap="round"/>
        <!-- Neck & Face (Rich Warm Dark Brown) -->
        <rect x="41" y="61" width="18" height="15" rx="5" fill="#52311A"/>
        <ellipse cx="23" cy="51" rx="4.5" ry="6.5" fill="#5E3920"/>
        <ellipse cx="77" cy="51" rx="4.5" ry="6.5" fill="#5E3920"/>
        <path d="M24 44 C24 22, 76 22, 76 44 C76 63, 65 76, 50 76 C35 76, 24 63, 24 44 Z" fill="#6F4427"/>
        <path d="M28 53 C30 68, 40 75, 50 75 C60 75, 70 68, 72 53 C66 67, 58 71, 50 71 C42 71, 34 67, 28 53 Z" fill="#5C371E" opacity="0.55"/>
        <!-- Clean Tight Buzzcut with Crisp Hairline -->
        <path d="M24 40 C24 19, 35 14, 50 14 C65 14, 76 19, 76 40 C74 33, 72 28, 69 27 L31 27 C28 28, 26 33, 24 40 Z" fill="#141110"/>
        <path d="M31 27 C39 25.5, 61 25.5, 69 27" fill="none" stroke="#1E1918" stroke-width="1.5"/>
        <!-- Brows & Eyes -->
        <path d="M30 40 Q37 37.5 43.5 39.5" fill="none" stroke="#141110" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M56.5 39.5 Q63 37.5 70 40" fill="none" stroke="#141110" stroke-width="2.5" stroke-linecap="round"/>
        <ellipse cx="37" cy="46.5" rx="5" ry="4.2" fill="#FFFFFF"/>
        <ellipse cx="63" cy="46.5" rx="5" ry="4.2" fill="#FFFFFF"/>
        <circle cx="37.5" cy="46.5" r="3" fill="#1F130B"/>
        <circle cx="62.5" cy="46.5" r="3" fill="#1F130B"/>
        <circle cx="38.8" cy="45.2" r="1" fill="#FFFFFF"/>
        <circle cx="63.8" cy="45.2" r="1" fill="#FFFFFF"/>
        <!-- Big Prominent Nose (Tall Long Narrow Bridge & Sculpted Pronounced Tip, NOT Wide) -->
        <path d="M47.5 43 L47 59.5 C47 62.5, 53 62.5, 53 59.5 L52.5 43 Z" fill="#5B351C"/>
        <path d="M48.5 44 L48.2 58.5 C48.2 61, 51.8 61, 51.8 58.5 L51.5 44 Z" fill="#855434"/>
        <ellipse cx="50" cy="60" rx="3.4" ry="3.8" fill="#7D4E2F"/>
        <path d="M46.8 60.5 Q50 63.8 53.2 60.5" fill="none" stroke="#3D210F" stroke-width="1.6" stroke-linecap="round"/>
        <!-- Relaxed Confident Smile -->
        <path d="M41 66.5 Q50 70.5 59 66.5" fill="none" stroke="#3A1F10" stroke-width="2.1" stroke-linecap="round"/>
    </svg>`,

    // Yahia (1900): Shorter hair with clean taper on sides + curly textured top
    yahia: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <radialGradient id="yahia-bg" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stop-color="#3E1D22"/>
                <stop offset="100%" stop-color="#181216"/>
            </radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#yahia-bg)"/>
        <!-- Dark Jacket w/ Crimson Collar Accent -->
        <path d="M12 100 C15 78, 30 72, 50 72 C70 72, 85 78, 88 100 Z" fill="#232B3D"/>
        <path d="M36 72 L50 88 L64 72 L58 71 L50 80 L42 71 Z" fill="#EF4444"/>
        <!-- Neck & Head -->
        <rect x="42" y="61" width="16" height="15" rx="5" fill="#D5B293"/>
        <ellipse cx="23" cy="51" rx="4.5" ry="6.5" fill="#E3C2A3"/>
        <ellipse cx="77" cy="51" rx="4.5" ry="6.5" fill="#E3C2A3"/>
        <path d="M24 44 C24 24, 76 24, 76 44 C76 63, 65 75, 50 75 C35 75, 24 63, 24 44 Z" fill="#EED0B4"/>
        <!-- Tapered Short Sides (no long hair) -->
        <path d="M24 46 C23 36, 25 28, 30 24 L31 32 C27 35, 26 40, 25.5 46 Z" fill="#4A2F1C"/>
        <path d="M76 46 C77 36, 75 28, 70 24 L69 32 C73 35, 74 40, 74.5 46 Z" fill="#4A2F1C"/>
        <!-- Curly Textured Crown on Top -->
        <g fill="#5E3C23">
            <circle cx="33" cy="24" r="7.5"/>
            <circle cx="42" cy="18" r="8.5"/>
            <circle cx="53" cy="16.5" r="9"/>
            <circle cx="64" cy="20" r="8"/>
            <circle cx="70" cy="26" r="6.5"/>
            <circle cx="30" cy="28" r="5.5"/>
        </g>
        <g fill="#7C5133">
            <circle cx="37" cy="21" r="5.5"/>
            <circle cx="47" cy="16" r="6"/>
            <circle cx="58" cy="18" r="5.5"/>
            <circle cx="65" cy="24" r="4.5"/>
            <circle cx="43" cy="25" r="5.2"/>
            <circle cx="54" cy="24" r="5"/>
        </g>
        <path d="M36 22 Q41 17 46 21 M50 17 Q55 13 60 18 M40 26 Q47 22 52 26" fill="none" stroke="#9B6B46" stroke-width="1.6" stroke-linecap="round"/>
        <!-- Sharp Brows & Focused Eyes -->
        <path d="M30 41 Q37 38.5 43.5 41.5" fill="none" stroke="#3F2716" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M56.5 41.5 Q63 38.5 70 41" fill="none" stroke="#3F2716" stroke-width="2.4" stroke-linecap="round"/>
        <ellipse cx="37" cy="48.5" rx="5.2" ry="4.3" fill="#FFFFFF"/>
        <ellipse cx="63" cy="48.5" rx="5.2" ry="4.3" fill="#FFFFFF"/>
        <circle cx="37.5" cy="48.5" r="3.2" fill="#3B2314"/>
        <circle cx="62.5" cy="48.5" r="3.2" fill="#3B2314"/>
        <circle cx="38.8" cy="47.2" r="1" fill="#FFFFFF"/>
        <circle cx="63.8" cy="47.2" r="1" fill="#FFFFFF"/>
        <!-- Nose & Assured Smile -->
        <path d="M50 47 L49 56 Q50.5 57.5 52 56" fill="none" stroke="#C59876" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M40 64 Q50 68.5 60 63.5" fill="none" stroke="#9C694C" stroke-width="2.1" stroke-linecap="round"/>
    </svg>`
};

export const LEVELS = [
    {
        id: 'sehs',
        label: 'Sehs',
        rating: 450,
        avatarSvg: AVATAR_SVGS.sehs,
        depth: 2,
        skillLevel: 1,
        moveTime: 500,
        errorRate: 0.45,
        speechChance: 0.35,
        color: '#22C55E',
        icon: Sprout,
        border: '#22C55E',
        description: 'Perpetually unbothered. Will blunder his queen and shrug.',
        thinkingLines: ['...', 'sure i guess', 'hold on', 'idk'],
        moveLines: ['k', 'whatever', 'sure', 'fine', 'ok', 'moving on'],
        winLines: ['oh. won. ok.', 'huh.'],
        lossLines: ['k', 'sure', 'whatever']
    },
    {
        id: 'khaled',
        label: 'Khaled',
        rating: 1050,
        avatarSvg: AVATAR_SVGS.khaled,
        depth: 8,
        skillLevel: 10,
        moveTime: 1000,
        errorRate: 0.15,
        speechChance: 0.4,
        color: '#E5A94E',
        icon: Flame,
        border: '#E5A94E',
        description: 'Ruthlessly competitive. Will make it personal.',
        thinkingLines: ['I see it.', 'obvious.', 'found it.', "you're already losing."],
        moveLines: ['come on.', 'is that it?', 'really?', 'pathetic.', 'next.', "that's your move?"],
        winLines: ['called it.', 'easy.'],
        lossLines: ['rematch.', 'luck.', "I wasn't focused."]
    },
    {
        id: 'sheks',
        label: 'Sheks',
        rating: 1200,
        avatarSvg: AVATAR_SVGS.sheks,
        depth: 10,
        skillLevel: 12,
        moveTime: 1100,
        errorRate: 0.08,
        speechChance: 0.4,
        color: '#38BDF8',
        icon: Zap,
        border: '#38BDF8',
        description: 'chill. Will offer brief commentary on the game. but sometimes he is stupid',
        thinkingLines: ['hmm let me see...', 'clean.', 'interesting idea', 'hold up'],
        moveLines: ['too easy', 'watch this', 'solid.', 'nice try though', 'check that diagonal', 'let us see how you handle that'],
        winLines: ['gg, clean finish', 'told you'],
        lossLines: ['respect.', 'clean game', 'run it back']
    },
    {
        id: 'yahia',
        label: 'Yahia',
        rating: 1900,
        avatarSvg: AVATAR_SVGS.yahia,
        depth: 18,
        skillLevel: 20,
        moveTime: 1500,
        errorRate: 0,
        speechChance: 0.45,
        color: '#EF4444',
        icon: Skull,
        border: '#EF4444',
        description: 'Strong and vocal. Will offer unsolicited positional advice.',
        thinkingLines: ['wait...', 'hold on let me cook', 'ok so...', 'I see like 5 ways to end you right now'],
        moveLines: ['there you go', "that's gonna hurt", "don't panic but...", "chess is easy when you're good", 'ok next problem'],
        adviceLines: [
            'your rook would be better on an open file',
            'castle soon bro',
            'that knight is hanging by the way',
            'bishops like open diagonals. just saying.',
            'might want to think about your king safety'
        ],
        winLines: ['gg', 'knew it'],
        lossLines: ['ok fine', "that's actually impressive", 'alright you earned that']
    }
];

export const botToLevel = (bot) => ({
    id: `custom_${bot._id}`,
    botId: bot._id,
    isCustomBot: true,
    label: bot.bot_name,
    subtitle: bot.archetype || 'Player Clone',
    rating: bot.estimated_rating || 1200,
    avatarUrl: bot.avatar || `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(bot.bot_name)}`,
    color: '#14B8A6',
    icon: Dna,
    border: '#14B8A6',
    description: bot.style_summary || 'Personalized Maia-2 player clone.',
    thinkingLines: bot.persona_lines?.thinking?.length ? bot.persona_lines.thinking : ['Checking my repertoire...'],
    moveLines: bot.persona_lines?.move?.length ? bot.persona_lines.move : ['Your move.'],
    winLines: bot.persona_lines?.win?.length ? bot.persona_lines.win : ['gg!'],
    lossLines: bot.persona_lines?.loss?.length ? bot.persona_lines.loss : ['Well played!'],
    botDoc: bot
});
