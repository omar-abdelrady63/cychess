const iconProps = {
    viewBox: '0 0 256 256',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '16',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true'
};

export const ChessMark = () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-primary shrink-0">
        <path
            d="M19 20H5v-2h14v2ZM6.5 16c.3-2.9 2.1-5.1 4.2-6.6L8.8 10 7 8.4l2.4-3.7c.7-1.1 2-1.7 3.3-1.7h1.8l1 1.7c2 1.2 3.3 3.4 3.3 5.9 0 2.1-.9 4-2.3 5.4H6.5Z"
            fill="currentColor"
        />
    </svg>
);

export const PhArrowRight = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <line x1="40" y1="128" x2="216" y2="128" />
        <polyline points="144 56 216 128 144 200" />
    </svg>
);

export const PhArrowLeft = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <line x1="216" y1="128" x2="40" y2="128" />
        <polyline points="112 56 40 128 112 200" />
    </svg>
);

export const PhArrowCounterClockwise = ({ size = 16, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <polyline points="79.84 99.72 31.84 99.72 31.84 51.72" />
        <path d="M65.77,190.23a88,88,0,1,0,0-124.46L31.84,99.72" />
    </svg>
);

export const PhSword = ({ size = 20, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <polyline points="148 40 216 40 216 108 116 208 48 140 148 40" />
        <line x1="160" y1="96" x2="80" y2="176" />
        <line x1="40" y1="184" x2="72" y2="216" />
        <line x1="24" y1="216" x2="56" y2="184" />
    </svg>
);

export const PhTrophy = ({ size = 20, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <line x1="96" y1="224" x2="160" y2="224" />
        <line x1="128" y1="184" x2="128" y2="224" />
        <path d="M58,128H48A32,32,0,0,1,16,96V80a8,8,0,0,1,8-8H56" />
        <path d="M198,128h10a32,32,0,0,0,32-32V80a8,8,0,0,0-8-8H200" />
        <path d="M56,48H200v63.1c0,39.7-31.75,72.6-71.45,72.9A72,72,0,0,1,56,112Z" />
    </svg>
);

export const PhRobot = ({ size = 20, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <rect x="32" y="56" width="192" height="160" rx="24" />
        <line x1="128" y1="56" x2="128" y2="16" />
        <circle cx="88" cy="120" r="12" fill="currentColor" stroke="none" />
        <circle cx="168" cy="120" r="12" fill="currentColor" stroke="none" />
        <rect x="76" y="156" width="104" height="28" rx="14" />
    </svg>
);

export const PhChartLineUp = ({ size = 20, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <polyline points="224 208 32 208 32 48" />
        <polyline points="200 72 128 144 96 112 32 176" />
        <polyline points="200 112 200 72 160 72" />
    </svg>
);

export const PhPalette = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <path d="M128,32a96,96,0,0,0,0,192c13.25,0,24-10.75,24-24a23.82,23.82,0,0,0-6.08-16A24,24,0,0,1,163.84,144H192a32,32,0,0,0,32-32C224,67.76,181,32,128,32Z" />
        <circle cx="128" cy="76" r="10" fill="currentColor" stroke="none" />
        <circle cx="84" cy="100" r="10" fill="currentColor" stroke="none" />
        <circle cx="84" cy="148" r="10" fill="currentColor" stroke="none" />
        <circle cx="172" cy="100" r="10" fill="currentColor" stroke="none" />
    </svg>
);

export const PhBookOpen = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <path d="M128,88a32,32,0,0,1,32-32h64a8,8,0,0,1,8,8V192a8,8,0,0,1-8,8H160a32,32,0,0,0-32,32" />
        <path d="M24,192a8,8,0,0,0,8,8H96a32,32,0,0,1,32,32V88A32,32,0,0,0,96,56H32a8,8,0,0,0-8,8Z" />
    </svg>
);

export const PhSignOut = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <polyline points="174 86 216 128 174 170" />
        <line x1="104" y1="128" x2="216" y2="128" />
        <path d="M104,216H48a8,8,0,0,1-8-8V48a8,8,0,0,1,8-8h56" />
    </svg>
);

export const PhCheckCircle = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <polyline points="88 136 112 160 168 104" />
        <circle cx="128" cy="128" r="96" />
    </svg>
);

export const PhCaretRight = ({ size = 16, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <polyline points="96 48 176 128 96 208" />
    </svg>
);

export const PhStar = ({ size = 18, className = '' }) => (
    <svg width={size} height={size} className={`shrink-0 ${className}`} {...iconProps}>
        <path d="M128,189.09l54.72,33.65a8.4,8.4,0,0,0,12.52-9.17l-14.88-62.79,48.7-42A8.46,8.46,0,0,0,224.27,94L160.36,88.8,135.74,29.2a8.36,8.36,0,0,0-15.48,0L95.64,88.8,31.73,94a8.46,8.46,0,0,0-4.79,14.83l48.7,42L60.76,213.57a8.4,8.4,0,0,0,12.52,9.17Z" />
    </svg>
);
