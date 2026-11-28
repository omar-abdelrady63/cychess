import { Link } from 'react-router-dom';
import { PhArrowLeft } from '../components/PhosphorIcons';

const LEGAL_NAV = [
    { key: 'conditions', to: '/terms-and-conditions', label: 'Terms and conditions' },
    { key: 'terms', to: '/terms', label: 'Terms of service' },
    { key: 'privacy', to: '/privacy', label: 'Privacy policy' }
];

const LEGAL_CONTENT = {
    conditions: {
        eyebrow: 'Terms and conditions',
        title: 'General conditions for accessing and using CyChess',
        updated: 'Updated November 2026',
        sections: [
            {
                heading: 'Acceptance of these conditions',
                body: 'By accessing CyChess, creating an account, or playing as a guest, you agree to follow these Terms and Conditions, our Terms of Service, and our Privacy Policy. If you do not agree with any part of these documents, please stop using the platform.'
            },
            {
                heading: 'Eligibility and account security',
                body: 'You must be at least 13 years old, or meet the minimum digital consent age in your jurisdiction, to register an account. You are responsible for verifying your email address, safeguarding your password, and all actions taken under your username and discriminator identity.'
            },
            {
                heading: 'Acceptable community conduct',
                body: 'Respect other players across live match chat, public profiles, friend requests, and tournament lobbies. Harassment, spam, hate speech, malicious impersonation, or abuse of blocking and reporting controls is prohibited.'
            },
            {
                heading: 'Intellectual property and user content',
                body: 'CyChess software, interface design, and branding remain the property of CyChess and its contributors. You retain ownership of your played games and uploaded PGN archives while granting CyChess a non exclusive license to store, analyze, and display them for match replays, tournaments, and Maia 2 player clones.'
            },
            {
                heading: 'External services and third party imports',
                body: 'Optional public game imports from Lichess or Chess.com and external avatar assets remain subject to the terms, rate limits, and availability of those third party services.'
            },
            {
                heading: 'Disclaimer and limitation of liability',
                body: 'CyChess is provided as is and as available without warranties of uninterrupted uptime, error free evaluations, or rating preservation. To the maximum extent permitted by law, CyChess is not liable for indirect, incidental, or consequential damages arising from platform use.'
            },
            {
                heading: 'Changes and contact',
                body: 'We may update these Terms and Conditions as the platform evolves, with revisions taking effect on the updated date shown above. For questions about these conditions, email abdelradyomar7@gmail.com.'
            }
        ]
    },
    privacy: {
        eyebrow: 'Privacy policy',
        title: 'How CyChess collects, uses, and protects your data',
        updated: 'Updated November 2026',
        sections: [
            {
                heading: 'Information we collect',
                body: 'When you register for CyChess, we store your username, assigned six character discriminator tag, email address, bcrypt hashed password, gender preference, chosen avatar, Elo rating, win, loss, and draw stats, completed games, PGN records, tournament entries, friend requests, blocked users list, and short lived notifications.'
            },
            {
                heading: 'How we use your data',
                body: 'We use account data to authenticate sessions with signed JSON Web Tokens valid for 7 days, send 6 digit email verification codes valid for 24 hours over SMTP, run live matchmaking and Swiss or Arena tournaments, and deliver game or social notifications.'
            },
            {
                heading: 'Browser storage and guest sessions',
                body: 'Signed in sessions store your authentication token in browser localStorage. Guest sessions store a temporary guest identifier in localStorage so you can explore the play lobby without registering. Clearing your browser storage removes local session data.'
            },
            {
                heading: 'Live chat, Stockfish analysis, and Maia 2 clones',
                body: 'Live match chat messages are relayed in real time during games and are not permanently stored in the database. Stockfish evaluations run on rate limited server workers or locally inside your browser via WebAssembly. When you train a Maia 2 bot from CyChess, Lichess, Chess.com, or uploaded PGN archives, CyChess stores the resulting style metrics, opening statistics, and neural adapter weights, which you can retrain or delete at any time.'
            },
            {
                heading: 'Data retention and account deletion',
                body: 'Notifications automatically expire and delete after 24 hours. Deleting your account from Settings removes your user profile, friend requests, notifications, waiting tournament entries, and created player clones, while completed match histories may remain as historical opponent records.'
            },
            {
                heading: 'Security and third party processors',
                body: 'Passwords are stored exclusively as salted bcrypt hashes. Verification emails are dispatched through configured SMTP providers, and optional game imports query public Lichess or Chess.com APIs at your request. CyChess does not sell personal data.'
            },
            {
                heading: 'Children and privacy contact',
                body: 'CyChess is not intended for children under 13 without parental consent. For privacy questions or data removal requests, email abdelradyomar7@gmail.com.'
            }
        ]
    },
    terms: {
        eyebrow: 'Terms of service',
        title: 'Rules for fair play, tournaments, and AI features',
        updated: 'Updated November 2026',
        sections: [
            {
                heading: 'Scope of the service',
                body: 'CyChess provides free live WebSocket chess matches, rated matchmaking, Swiss and Arena tournaments, Stockfish game analysis, and Maia 2 player clone bots for study and play.'
            },
            {
                heading: 'Fair play and anti cheating',
                body: 'Live rated games and tournaments must be played without external engine assistance, automated move scripts, opening tablebase lookups during play, sandbagging, or multi account rating manipulation. Built in Stockfish analysis is strictly for post game review and offline practice.'
            },
            {
                heading: 'Tournaments, clocks, and abandonment',
                body: 'Matches and tournaments follow server enforced clocks, automated pairings, and disconnect forfeit timers. Deliberate stalling, repeated abandonment, or exploiting connection timeouts may result in game forfeiture or removal from an event.'
            },
            {
                heading: 'Player clone bots and PGN archives',
                body: 'You may train Maia 2 clones from your own games or publicly accessible archives for study and sparring. Do not upload private games without permission or use clone names to impersonate other players maliciously.'
            },
            {
                heading: 'Rate limits and service availability',
                body: 'Request rate limits and connection caps protect shared Stockfish workers, AI training queues, and matchmaking rooms. Platform features may evolve over time, and you may export your PGN history whenever you wish.'
            },
            {
                heading: 'Suspension, termination, and account deletion',
                body: 'Accounts that violate fair play rules or community conduct standards may have ratings adjusted, privileges restricted, or access terminated. You may also permanently delete your own account at any time from Settings.'
            },
            {
                heading: 'Contact and disputes',
                body: 'Questions regarding these Terms of Service or fair play reviews may be sent to abdelradyomar7@gmail.com.'
            }
        ]
    }
};

const LegalPage = ({ variant = 'privacy' }) => {
    const activeVariant = LEGAL_CONTENT[variant] ? variant : 'privacy';
    const doc = LEGAL_CONTENT[activeVariant];

    return (
        <div className="lp-shell bg-[var(--lp-bg)] text-foreground min-h-[calc(100svh-4rem)] pt-24 pb-16 px-4 sm:px-6">
            <div className="max-w-3xl mx-auto flex flex-col gap-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <Link to="/" className="lp-btn-secondary button-sm self-start">
                        <PhArrowLeft size={16} />
                        <span>Return to home</span>
                    </Link>

                    <nav aria-label="Legal documents" className="flex flex-wrap items-center gap-2">
                        {LEGAL_NAV.map((item) => {
                            const isActive = activeVariant === item.key;
                            return (
                                <Link
                                    key={item.key}
                                    to={item.to}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={`rounded-full border px-4 py-2 caption-2 transition-colors ${
                                        isActive
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : 'border-[var(--lp-border)] bg-[var(--lp-bg-alt)] text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                <article className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-8 flex flex-col gap-8">
                    <header className="flex flex-col gap-3">
                        <span className="caption-3 text-primary">{doc.eyebrow}</span>
                        <h1 className="heading-3 text-foreground">{doc.title}</h1>
                        <p className="caption-2 text-muted-foreground">{doc.updated}</p>
                    </header>

                    <div className="flex flex-col gap-6">
                        {doc.sections.map((section) => (
                            <section key={section.heading} className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-6 flex flex-col gap-2">
                                <h2 className="title-2 text-foreground">{section.heading}</h2>
                                <p className="body-3 text-muted-foreground">{section.body}</p>
                            </section>
                        ))}
                    </div>
                </article>
            </div>
        </div>
    );
};

export default LegalPage;
