import { useState, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DOCS_SECTIONS, DOCS_CATEGORIES } from '../config/docsContent';
import {
    PhArrowLeft,
    PhArrowRight,
    PhBookOpen,
    PhSword,
    PhTrophy,
    PhRobot,
    PhChartLineUp,
    PhPalette,
    PhCheckCircle
} from '../components/PhosphorIcons';

const SECTION_ICONS = {
    book: PhBookOpen,
    sword: PhSword,
    trophy: PhTrophy,
    robot: PhRobot,
    chart: PhChartLineUp,
    palette: PhPalette,
    check: PhCheckCircle
};

function matchesQuery(section, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    if (
        section.title.toLowerCase().includes(q) ||
        section.summary.toLowerCase().includes(q) ||
        section.category.toLowerCase().includes(q)
    ) {
        return true;
    }
    if (section.flow?.some((f) => f.title.toLowerCase().includes(q) || f.detail.toLowerCase().includes(q))) {
        return true;
    }
    return section.blocks.some(
        (b) =>
            b.heading.toLowerCase().includes(q) ||
            b.body.toLowerCase().includes(q) ||
            b.callout?.toLowerCase().includes(q) ||
            b.bullets?.some((item) => item.toLowerCase().includes(q)) ||
            b.table?.rows.some((row) => row.some((cell) => cell.toLowerCase().includes(q)))
    );
}

const Docs = () => {
    const { sectionId } = useParams();
    const [searchQuery, setSearchQuery] = useState('');

    const activeIndex = useMemo(() => {
        const idx = DOCS_SECTIONS.findIndex((s) => s.id === sectionId);
        return idx >= 0 ? idx : 0;
    }, [sectionId]);

    const activeSection = DOCS_SECTIONS[activeIndex];
    const prevSection = activeIndex > 0 ? DOCS_SECTIONS[activeIndex - 1] : null;
    const nextSection = activeIndex < DOCS_SECTIONS.length - 1 ? DOCS_SECTIONS[activeIndex + 1] : null;

    const filteredSections = useMemo(
        () => DOCS_SECTIONS.filter((s) => matchesQuery(s, searchQuery.trim())),
        [searchQuery]
    );

    const ActiveIcon = SECTION_ICONS[activeSection.icon] || PhBookOpen;

    return (
        <div className="lp-shell bg-[var(--lp-bg)] text-foreground min-h-[calc(100svh-4rem)] pt-24 pb-16 px-4 sm:px-6">
            <div className="max-w-6xl mx-auto flex flex-col gap-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <Link to="/" className="lp-btn-secondary button-sm self-start">
                        <PhArrowLeft size={16} />
                        <span>Return to home</span>
                    </Link>

                    <div className="flex flex-wrap items-center gap-3">
                        <Link
                            to="/terms-and-conditions"
                            className="rounded-full border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] px-4 py-2 caption-2 text-muted-foreground hover:text-foreground transition-colors"
                        >
                            Legal policies
                        </Link>
                        <Link to="/dashboard" className="lp-btn-primary button-sm">
                            <span>Open play lobby</span>
                            <PhArrowRight size={16} />
                        </Link>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-8 items-start">
                    <aside className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-6 flex flex-col gap-6 lg:sticky lg:top-24">
                        <div className="flex flex-col gap-2">
                            <span className="caption-3 text-primary">Documentation</span>
                            <h2 className="title-2 text-foreground">CyChess guide</h2>
                            <p className="caption-2 text-muted-foreground">
                                Architecture, game flows, engines, and player features.
                            </p>
                        </div>

                        <label className="flex flex-col gap-2">
                            <span className="sr-only">Filter documentation sections</span>
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Filter topics..."
                                className="w-full rounded-xl border border-[var(--lp-border)] bg-[var(--lp-bg)] px-3 py-2 body-6 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                            />
                        </label>

                        <nav aria-label="Documentation sections" className="flex flex-col gap-4">
                            {DOCS_CATEGORIES.map((category) => {
                                const items = filteredSections.filter((s) => s.category === category);
                                if (items.length === 0) return null;
                                return (
                                    <div key={category} className="flex flex-col gap-2">
                                        <p className="caption-3 text-muted-foreground px-2">{category}</p>
                                        <div className="flex flex-col gap-1">
                                            {items.map((item) => {
                                                const isActive = item.id === activeSection.id;
                                                const Icon = SECTION_ICONS[item.icon] || PhBookOpen;
                                                return (
                                                    <Link
                                                        key={item.id}
                                                        to={`/docs/${item.id}`}
                                                        aria-current={isActive ? 'page' : undefined}
                                                        className={`flex items-center gap-3 rounded-xl border px-3 py-2 body-5 transition-colors ${
                                                            isActive
                                                                ? 'border-primary bg-primary/10 text-primary'
                                                                : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-[var(--lp-surface)]'
                                                        }`}
                                                    >
                                                        <Icon size={16} />
                                                        <span className="truncate">{item.title}</span>
                                                    </Link>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}

                            {filteredSections.length === 0 && (
                                <p className="caption-2 text-muted-foreground px-2 py-4 rounded-xl border border-[var(--lp-border)] bg-[var(--lp-bg)]">
                                    No matching sections for that filter.
                                </p>
                            )}
                        </nav>
                    </aside>

                    <article className="rounded-3xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-6 sm:p-8 flex flex-col gap-8">
                        <header className="flex flex-col gap-3">
                            <div className="inline-flex items-center gap-2 text-primary">
                                <ActiveIcon size={18} />
                                <span className="caption-3">{activeSection.category}</span>
                            </div>
                            <h1 className="heading-3 text-foreground">{activeSection.title}</h1>
                            <p className="body-3 text-muted-foreground">{activeSection.summary}</p>
                        </header>

                        {activeSection.flow && activeSection.flow.length > 0 && (
                            <section
                                aria-label="End-to-end flow"
                                className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-6 flex flex-col gap-4"
                            >
                                <h2 className="title-3 text-foreground">End-to-end flow</h2>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {activeSection.flow.map((step) => (
                                        <div
                                            key={step.step}
                                            className="rounded-xl border border-[var(--lp-border)] bg-[var(--lp-bg-alt)] p-4 flex flex-col gap-2"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono caption-3 text-primary">{step.step}</span>
                                                <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
                                            </div>
                                            <h3 className="title-3 text-foreground">{step.title}</h3>
                                            <p className="body-6 text-muted-foreground">{step.detail}</p>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}

                        <div className="flex flex-col gap-6">
                            {activeSection.blocks.map((block) => (
                                <section
                                    key={block.heading}
                                    className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-6 flex flex-col gap-4"
                                >
                                    <h2 className="title-2 text-foreground">{block.heading}</h2>
                                    <p className="body-3 text-muted-foreground">{block.body}</p>

                                    {block.bullets && block.bullets.length > 0 && (
                                        <ul className="flex flex-col gap-2">
                                            {block.bullets.map((bullet) => (
                                                <li
                                                    key={bullet}
                                                    className="flex items-start gap-3 body-5 text-muted-foreground"
                                                >
                                                    <span
                                                        className="mt-2 w-2 h-2 rounded-full bg-primary shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    <span>{bullet}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    {block.table && (
                                        <div className="overflow-x-auto rounded-xl border border-[var(--lp-border)]">
                                            <table className="w-full text-left border-collapse">
                                                <thead className="bg-[var(--lp-bg-alt)]">
                                                    <tr>
                                                        {block.table.headers.map((header) => (
                                                            <th
                                                                key={header}
                                                                scope="col"
                                                                className="px-4 py-3 caption-3 text-foreground border border-[var(--lp-border)]"
                                                            >
                                                                {header}
                                                            </th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {block.table.rows.map((row, idx) => (
                                                        <tr key={idx} className="bg-[var(--lp-bg)]">
                                                            {row.map((cell, cellIdx) => (
                                                                <td
                                                                    key={cellIdx}
                                                                    className="px-4 py-3 body-6 text-muted-foreground border border-[var(--lp-border)] align-top"
                                                                >
                                                                    {cell}
                                                                </td>
                                                            ))}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}

                                    {block.callout && (
                                        <div className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 body-5 text-foreground">
                                            {block.callout}
                                        </div>
                                    )}
                                </section>
                            ))}
                        </div>

                        {activeSection.quickLinks && activeSection.quickLinks.length > 0 && (
                            <div className="flex flex-wrap items-center gap-3">
                                {activeSection.quickLinks.map((link) => (
                                    <Link key={link.to} to={link.to} className="lp-btn-secondary button-sm">
                                        <span>{link.label}</span>
                                        <PhArrowRight size={14} />
                                    </Link>
                                ))}
                            </div>
                        )}

                        <nav
                            aria-label="Documentation pagination"
                            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                        >
                            {prevSection ? (
                                <Link
                                    to={`/docs/${prevSection.id}`}
                                    className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-4 flex flex-col gap-1 hover:border-primary transition-colors"
                                >
                                    <span className="caption-4 text-muted-foreground inline-flex items-center gap-2">
                                        <PhArrowLeft size={14} />
                                        <span>Previous</span>
                                    </span>
                                    <span className="title-3 text-foreground">{prevSection.title}</span>
                                </Link>
                            ) : (
                                <div />
                            )}

                            {nextSection && (
                                <Link
                                    to={`/docs/${nextSection.id}`}
                                    className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg)] p-4 flex flex-col items-end gap-1 text-right hover:border-primary transition-colors"
                                >
                                    <span className="caption-4 text-muted-foreground inline-flex items-center gap-2">
                                        <span>Next</span>
                                        <PhArrowRight size={14} />
                                    </span>
                                    <span className="title-3 text-foreground">{nextSection.title}</span>
                                </Link>
                            )}
                        </nav>
                    </article>
                </div>
            </div>
        </div>
    );
};

export default Docs;
