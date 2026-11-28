export const DOCS_SECTIONS = [
    {
        id: 'overview',
        category: 'Getting started',
        title: 'Overview and architecture',
        summary: 'How CyChess combines live WebSocket chess, tournament pairing, Stockfish evaluation, and Maia 2 player clones in one unified platform.',
        icon: 'book',
        flow: [
            {
                step: '01',
                title: 'React + Vite client',
                detail: 'Handles the interactive board, local preferences, Browser WASM Stockfish fallback, and WebSocket subscriptions.'
            },
            {
                step: '02',
                title: 'Express + Socket.IO server',
                detail: 'Validates moves, runs authoritative game clocks, pairs Swiss and Arena events, and persists ratings and PGNs in MongoDB.'
            },
            {
                step: '03',
                title: 'FastAPI + Maia 2 service',
                detail: 'Ingests public Lichess, Chess.com, CyChess, or PGN archives to profile playing style and train personal neural adapters.'
            }
        ],
        blocks: [
            {
                heading: 'Three-tier runtime flow',
                body: 'Every board move, matchmaking request, and tournament pairing runs through the Node.js and Socket.IO game server so both players share one authoritative clock and board state. Heavy analysis and clone training are offloaded cleanly.',
                bullets: [
                    'Live matches sync over Socket.IO rooms with per-player millisecond timers synced from the server.',
                    'Game history, user ratings, friend graphs, and tournaments persist in MongoDB.',
                    'Post-game evaluation calls pooled native Stockfish workers on the server and transparently falls back to browser Stockfish 16 WASM if the server pool is busy or unreachable.',
                    'Player clone bots train asynchronously inside the Python Maia 2 service and poll progress until the adapter is ready for play.'
                ]
            },
            {
                heading: 'Four core user journeys',
                body: 'CyChess supports four everyday workflows depending on how you enter the app:',
                table: {
                    headers: ['Role', 'Entry point', 'What you can do'],
                    rows: [
                        ['Guest', 'Continue as guest on Login', 'Explore the dashboard layout, test AI bots locally, inspect public themes and docs; prompted to sign in before saving rated games.'],
                        ['Registered player', 'Register + 6-digit email verification', 'Play rated matchmaking, create friend invites, track Elo progression, export PGNs, and train personal clones.'],
                        ['Tournament organizer', 'Tournaments dashboard', 'Launch Swiss or Arena events, configure clocks and ranked mode, share 6-character invite codes, and start rounds.'],
                        ['Clone trainer', 'Play vs AI -> Clone a Player', 'Build a neural bot modeled on your own games or public masters from CyChess, Lichess, Chess.com, or PGN files.']
                    ]
                }
            }
        ],
        quickLinks: [
            { label: 'Create free account', to: '/register' },
            { label: 'Open play lobby', to: '/dashboard' },
            { label: 'Browse board themes', to: '/themes' }
        ]
    },
    {
        id: 'accounts',
        category: 'Getting started',
        title: 'Accounts, identity, and sessions',
        summary: 'Understand username#discriminator handles, 6-digit email verification, guest mode, signed sessions, and full account removal.',
        icon: 'check',
        flow: [
            {
                step: '01',
                title: 'Register',
                detail: 'Choose a username, email, password, gender preference, and avatar SVG preset.'
            },
            {
                step: '02',
                title: 'Assign tag',
                detail: 'Server generates a unique 6-character discriminator (username#123456) and initializes Elo at 1200.'
            },
            {
                step: '03',
                title: 'Verify email',
                detail: 'Enter the 6-digit SMTP code (valid for 24 hours) to unlock authenticated play.'
            },
            {
                step: '04',
                title: 'Session & profile',
                detail: 'Receive a 7-day signed session token, public profile page, and Settings controls.'
            }
        ],
        blocks: [
            {
                heading: 'Identity and discriminator tags',
                body: 'Every registered user receives an uppercase 6-character discriminator appended to their display name (for example, Alex#4F9A1C). Usernames do not have to be globally unique on their own; the full handle disambiguates friend searches, mentions, and public profiles.',
                bullets: [
                    'Public profiles are reachable at /profile/username or /profile/username%23TAG.',
                    'Changing your display settings preserves your discriminator and match history.',
                    'Blocked players are prevented from challenging you, sending friend requests, or messaging you.'
                ]
            },
            {
                heading: 'Email verification and resending codes',
                body: 'New accounts receive a 6-digit verification code via configured SMTP mail before rated sessions begin. If you mistyped your email or your 24-hour code expired, the Verify page lets you edit your email address directly and request a fresh verification code without re-registering.',
                callout: 'Verification codes remain valid for 24 hours. Keep the /verify screen open or return with your email address to complete activation.'
            },
            {
                heading: 'Guest sessions vs registered sessions',
                body: 'Guest mode creates a temporary client-side identity stored in localStorage so you can inspect the interface immediately. Signed-in accounts store a 7-day session token locally and sync across tabs.',
                bullets: [
                    'Rated multiplayer rooms, tournament creation, friend lists, and private bot ownership require a verified account.',
                    'Signing out or clearing browser storage exits guest mode immediately.'
                ]
            },
            {
                heading: 'Settings and permanent account deletion',
                body: 'In Settings, you can update your password, avatar, and personal preferences or permanently delete your account. Account deletion removes your user record, friend requests, notifications, pending tournament registrations, and bots you created, while completed historical games remain intact for opponents.'
            }
        ],
        quickLinks: [
            { label: 'Register account', to: '/register' },
            { label: 'Sign in / Guest mode', to: '/login' },
            { label: 'Privacy policy', to: '/privacy' }
        ]
    },
    {
        id: 'play-online',
        category: 'Core gameplay',
        title: 'Live multiplayer and matchmaking',
        summary: 'How quick rated queues, private invite rooms, clocks, abandonment protection, automatic rejoin, and Elo updates work.',
        icon: 'sword',
        flow: [
            {
                step: '01',
                title: 'Queue or invite',
                detail: 'Join quick matchmaking (1 to 60 min) or generate a private room link.'
            },
            {
                step: '02',
                title: 'Server pairing',
                detail: 'Matchmaker scans every 2s starting at +/-50 Elo and widens by +50 up to +/-1000.'
            },
            {
                step: '03',
                title: 'Live Socket.IO room',
                detail: 'Moves are validated on the server, clocks tick authoritatively, and PGN updates live.'
            },
            {
                step: '04',
                title: 'Completion & Elo',
                detail: 'Checkmate, resignation, timeout, draw, or abandonment settles K=32 Elo and saves the PGN.'
            }
        ],
        blocks: [
            {
                heading: 'Time controls and matchmaking queue',
                body: 'Quick matchmaking supports six standard time presets across Bullet, Blitz, Rapid, and Classical play. Leaving the Active Games view automatically leaves the queue so you are never paired while away.',
                table: {
                    headers: ['Category', 'Time controls', 'Starting range', 'Expansion cadence'],
                    rows: [
                        ['Bullet', '1 min', '+/-50 Elo', '+50 Elo every 2 seconds (max +/-1000)'],
                        ['Blitz', '3 min, 5 min', '+/-50 Elo', '+50 Elo every 2 seconds (max +/-1000)'],
                        ['Rapid', '10 min', '+/-50 Elo', '+50 Elo every 2 seconds (max +/-1000)'],
                        ['Classical', '30 min, 60 min', '+/-50 Elo', '+50 Elo every 2 seconds (max +/-1000)']
                    ]
                }
            },
            {
                heading: 'Private rooms and color choice',
                body: 'When creating a direct room from the Play Online dashboard, you choose your preferred side (White, Black, or Random) and copy the invite link to send to a friend. Opening the invite URL joins the room as your opponent and starts both clocks on the first move.'
            },
            {
                heading: 'In-game actions, chat, and disconnect recovery',
                body: 'The game board keeps controls responsive while letting the backend enforce every rule and timeout:',
                bullets: [
                    'Pawn promotion opens an interactive piece selector before transmitting the SAN/UCI move.',
                    'Draw offers send a prompt to your opponent and automatically clear on move completion or cancellation.',
                    'Match chat supports live messages up to 200 characters per message during the match and is not stored in the database after the game ends.',
                    'If a player disconnects mid-game, an abandonment countdown starts and notifies the opponent; reconnecting cancels the timer, and GameRejoinHandler prompts you back into active matches from anywhere in the app.'
                ]
            },
            {
                heading: 'Elo rating calculation',
                body: 'Casual and ranked outcomes follow standard FIDE-style Elo with a K-factor of 32 for decisive ranked games. Expected score equals 1 / (1 + 10 ^ ((OpponentRating - YourRating) / 400)), and ratings round to the nearest integer after every completed ranked match.'
            }
        ],
        quickLinks: [
            { label: 'Play Online dashboard', to: '/dashboard' },
            { label: 'Fair play rules (ToS)', to: '/terms' }
        ]
    },
    {
        id: 'tournaments',
        category: 'Core gameplay',
        title: 'Tournaments: Swiss and Arena',
        summary: 'Organize and compete in structured Swiss rounds or continuous Arena events with streak scoring and live leaderboards.',
        icon: 'trophy',
        flow: [
            {
                step: '01',
                title: 'Configure event',
                detail: 'Pick Swiss or Arena, clock + increment, ranked status, and share the 6-character code.'
            },
            {
                step: '02',
                title: 'Join lobby',
                detail: 'Participants join via invite code until the organizer starts the tournament.'
            },
            {
                step: '03',
                title: 'Automated pairings',
                detail: 'Swiss pairs round by round; Arena pairs waiting players immediately after each game.'
            },
            {
                step: '04',
                title: 'Standings & completion',
                detail: 'Points and streaks update automatically when games conclude until final round or timer end.'
            }
        ],
        blocks: [
            {
                heading: 'Format comparison and limits',
                body: 'Organizers can host either traditional multi-round Swiss events or fast continuous Arena tournaments from the Tournaments workspace.',
                table: {
                    headers: ['Setting', 'Swiss', 'Arena'],
                    rows: [
                        ['Length', '1 to 20 rounds', '5 to 240 minutes total clock'],
                        ['Base time control', '1 to 180 minutes', '1 to 180 minutes'],
                        ['Increment', '0 to 60 seconds', '0 to 60 seconds'],
                        ['Win / Draw / Loss points', '1 / 0.5 / 0', '2 / 1 / 0 (doubled to 4 / 2 / 0 on 2+ win streak)'],
                        ['Odd player count', '1-point automatic bye for unpaired player', 'Continuous queue avoids repeat last opponent'],
                        ['Pause between games', 'Fixed per-round schedule', 'Players can toggle pause/resume anytime']
                    ]
                }
            },
            {
                heading: 'Swiss pairing behavior',
                body: 'Round 1 shuffles participants randomly. Subsequent rounds sort standings by total points and wins, avoid repeat pairings whenever a valid non-rematch exists, and assign at most one 1-point bye per player if the participant count is odd. The next round begins automatically once all matches in the current round finish (or when triggered in the dashboard).'
            },
            {
                heading: 'Arena pairing and streak bonus',
                body: 'During an active Arena window, anyone not currently seated and not paused is matched immediately, prioritizing someone other than their previous opponent. Winning two consecutive games activates a streak multiplier that awards 4 points per win and 2 points per draw until a loss or draw resets the streak. When the Arena clock expires, an automatic completion sweep finalizes the standings.'
            }
        ],
        quickLinks: [
            { label: 'Browse tournaments', to: '/dashboard/tournaments' }
        ]
    },
    {
        id: 'ai-clones',
        category: 'Intelligence and engines',
        title: 'Play vs AI and Maia 2 player clones',
        summary: 'Spar offline against four built-in Stockfish personalities or clone any chess player from public archives using neural adapters.',
        icon: 'robot',
        flow: [
            {
                step: '01',
                title: 'Select data source',
                detail: 'Pick a CyChess user, Lichess handle, Chess.com username, or upload a .pgn file.'
            },
            {
                step: '02',
                title: 'Ingest and profile',
                detail: 'AI service computes opening repertoire, win rates, aggression, tactical sharpness, and phase style.'
            },
            {
                step: '03',
                title: 'Train Maia 2 adapter',
                detail: 'Background job tunes a lightweight neural adapter and reports stage progress percentages.'
            },
            {
                step: '04',
                title: 'Spar or inspect',
                detail: 'Challenge the clone on the AI board, inspect its Style DNA modal, toggle visibility, or retrain.'
            }
        ],
        blocks: [
            {
                heading: 'Built-in Stockfish personalities',
                body: 'Four resident bots run straight in your browser via Stockfish WebAssembly so you can always play even when offline or if the external Python AI service is paused:',
                table: {
                    headers: ['Bot', 'Elo', 'Engine depth / Skill', 'Personality'],
                    rows: [
                        ['Sehs', '450', 'Depth 2, Skill 1 (high error)', 'Unbothered casual sparring partner with dry commentary.'],
                        ['Khaled', '1050', 'Depth 8, Skill 10', 'Competitive club player with sharp trash-talk lines.'],
                        ['Sheks', '1200', 'Depth 10, Skill 12', 'Relaxed intermediate bot offering light commentary.'],
                        ['Yahia', '1900', 'Depth 18, Skill 20 (0 error)', 'Strong master-level personality offering unsolicited positional tips.']
                    ]
                }
            },
            {
                heading: 'Maia 2 clone pipeline and management',
                body: 'Choosing Clone a Player lets you model human tendencies rather than robotic top-engine lines. Public archives are fetched on demand, analyzed for opening frequencies and phase characteristics, and saved as a reusable PlayerBot.',
                bullets: [
                    'Live status polling checks job stages (ingesting, profiling, training, ready) every 2.5 seconds.',
                    'If retraining fails on an existing ready bot, CyChess preserves the previous working neural model automatically.',
                    'Creators can view full style radar stats and top White/Black openings, switch bots between Public and Private visibility, retrain with newer games, or delete bots permanently.'
                ]
            }
        ],
        quickLinks: [
            { label: 'Open Play vs AI', to: '/play-ai' }
        ]
    },
    {
        id: 'analysis',
        category: 'Intelligence and engines',
        title: 'Stockfish analysis and game history',
        summary: 'Review every played match or imported PGN/FEN with centipawn loss formulas, move classifications, accuracy scores, and best lines.',
        icon: 'chart',
        flow: [
            {
                step: '01',
                title: 'Pick game or PGN',
                detail: 'Open any saved match from History or paste custom PGN / FEN on the Analysis page.'
            },
            {
                step: '02',
                title: 'Engine evaluation',
                detail: 'Requests rate-limited server Stockfish workers first and drops smoothly to local browser WASM.'
            },
            {
                step: '03',
                title: 'Classify every ply',
                detail: 'Computes win-chance drop, centipawn loss, and forced-mate misses for White and Black.'
            },
            {
                step: '04',
                title: 'Inspect lines',
                detail: 'Step forward/back, scrub the eval graph, and replay converted SAN principal variations.'
            }
        ],
        blocks: [
            {
                heading: 'Move classification thresholds',
                body: 'After computing centipawn loss and win probability change (winChance mapped from centipawn evaluation), every move is tagged with a clear quality label and accuracy percentage:',
                table: {
                    headers: ['Classification', 'Badge', 'Condition'],
                    rows: [
                        ['Best', '★', 'Matches engine best move, checkmate on board, or cpLoss <= 10'],
                        ['Excellent', '!', 'cpLoss <= 25 and win-chance drop < 2.5%'],
                        ['Good', '✓', 'Solid playable move outside stricter thresholds'],
                        ['Inaccuracy', '?!', 'cpLoss >= 50 or win-chance drop >= 5%'],
                        ['Mistake', '?', 'cpLoss >= 100 or win-chance drop >= 10%'],
                        ['Blunder', '??', 'cpLoss >= 250 or win-chance drop >= 20%'],
                        ['Missed Win', '×', 'Lost forced mate or dropped win chance from >= 85% down to <= 55%']
                    ]
                }
            },
            {
                heading: 'History filtering and PGN export',
                body: 'Game History stores every finished multiplayer match attached to your account along with move lists, timestamps, opponent Elo, and full PGN strings. You can inspect game summaries, jump straight into full-board analysis, or copy raw PGN text for external study tools.'
            }
        ],
        quickLinks: [
            { label: 'Open Analysis workspace', to: '/dashboard/analysis' },
            { label: 'View Game History', to: '/dashboard/history' }
        ]
    },
    {
        id: 'social-themes',
        category: 'Community and customization',
        title: 'Social, notifications, and board themes',
        summary: 'Connect with friends, manage live notifications, configure privacy blocking, and customize boards across 6 palettes and 6 piece sets.',
        icon: 'palette',
        blocks: [
            {
                heading: 'Friends, presence, and challenges',
                body: 'Search players by username or full discriminator tag on the Friends page. Accepted friends broadcast live online/offline presence over Socket.IO and can be challenged directly to rated or casual rooms.',
                bullets: [
                    'Send, accept, or decline friend requests directly from Friends or notification popups.',
                    'Blocking a user hides them from challenges, friend requests, and match chat interactions.'
                ]
            },
            {
                heading: 'Notification inbox lifecycle',
                body: 'Real-time notifications keep you informed of incoming game invites, friend requests, acceptances, and tournament events across both desktop sidebar and mobile navigation.',
                bullets: [
                    'Click individual items to mark them as read, or use Mark all read to clear the unread counter badge.',
                    'Delete unwanted items directly from the notification menu.',
                    'All notifications automatically expire and clean up after 24 hours.'
                ]
            },
            {
                heading: 'Board themes and SVG piece sets',
                body: 'Personalize both square colors and chess piece geometry from the Themes gallery. Changes apply immediately via CSS variables and persist automatically in localStorage.',
                table: {
                    headers: ['Category', 'Available presets'],
                    rows: [
                        ['Board palettes (6)', 'Tournament Baize, Club Slate, Walnut & Brass, Cobalt Study, Nordic Pine, Studio Graphite'],
                        ['Piece sets (6)', 'Classic Royal, Club Neo, Carved Boxwood, Book Engraved, Bauhaus Geometric, Algebraic Discs']
                    ]
                }
            }
        ],
        quickLinks: [
            { label: 'Explore Themes gallery', to: '/themes' },
            { label: 'Friends workspace', to: '/dashboard/friends' }
        ]
    },
    {
        id: 'reference',
        category: 'Reference',
        title: 'Routes, rules, and troubleshooting',
        summary: 'Complete page map, platform policy references, and quick solutions for common setup or gameplay questions.',
        icon: 'book',
        blocks: [
            {
                heading: 'Platform route directory',
                body: 'Every main view on CyChess has a clean URL for direct bookmarking or sharing:',
                table: {
                    headers: ['Path', 'Access', 'Purpose'],
                    rows: [
                        ['/', 'Public', 'Landing overview, live board demo, and FAQ'],
                        ['/play-ai and /analysis', 'Public', 'Spar against Stockfish personalities or public Maia 2 clones, and review AI games without signing in'],
                        ['/docs and /docs/:sectionId', 'Public', 'Built-in CyChess documentation portal'],
                        ['/login, /register, /verify', 'Public', 'Sign in, guest access, registration, and 6-digit email verification'],
                        ['/terms-and-conditions, /terms, /privacy', 'Public', 'Legal conditions, Terms of Service, and Privacy Policy'],
                        ['/dashboard, /dashboard/tournaments, /dashboard/friends', 'Authenticated', 'Quick play lobby, Swiss/Arena hub, and friend management'],
                        ['/dashboard/history, /dashboard/analysis, /themes', 'Authenticated', 'PGN archive, Stockfish analyzer workspace, and board theme gallery'],
                        ['/game/:roomId, /tournament/:tournamentId', 'Authenticated', 'Live multiplayer match room and real-time tournament bracket'],
                        ['/settings, /profile/:username', 'Authenticated', 'Account preferences, deletion, and player profile cards']
                    ]
                }
            },
            {
                heading: 'Troubleshooting common issues',
                body: 'Most everyday issues resolve cleanly without support intervention:',
                bullets: [
                    'AI clone training shows AI service offline: Built-in Stockfish bots (Sehs through Yahia) still run locally in your browser while the remote Python clone service wakes up or restarts.',
                    'Browser WASM Stockfish runs single-threaded slower than expected: Modern browsers give Stockfish WebAssembly fast multi-threaded memory when cross-origin isolation headers are active; closing heavy tabs speeds evaluation up.',
                    'Verification email never arrived: Open /verify, check spam folders, verify the typed email address, and click Resend verification code.',
                    'Stale guest session or old theme state: Sign out or clear localStorage for this site in browser DevTools to start fresh.'
                ]
            }
        ],
        quickLinks: [
            { label: 'Terms and conditions', to: '/terms-and-conditions' },
            { label: 'Terms of service', to: '/terms' },
            { label: 'Privacy policy', to: '/privacy' }
        ]
    }
];

export const DOCS_CATEGORIES = Array.from(new Set(DOCS_SECTIONS.map((s) => s.category)));
