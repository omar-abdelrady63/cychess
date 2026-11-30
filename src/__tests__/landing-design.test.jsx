import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import Navbar from '../components/Navbar';
import Landing from '../pages/Landing';
import LegalPage from '../pages/LegalPage';
import Docs from '../pages/Docs';
import NotFound from '../pages/NotFound';
import { DOCS_SECTIONS } from '../config/docsContent';

vi.mock('react-chessboard', () => ({
    Chessboard: ({ position }) => (
        <div data-testid="mock-chessboard" data-fen={position}>
            Chessboard preview
        </div>
    )
}));

function installStorageShim() {
    const store = new Map();
    globalThis.localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        clear: () => store.clear()
    };
}

function stripTagsAndJsonLd(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&copy;/g, '©')
        .replace(/\s+/g, ' ')
        .trim();
}

function renderWithProviders(element, initialEntries = ['/']) {
    return renderToStaticMarkup(
        <AuthProvider>
            <ThemeProvider>
                <MemoryRouter initialEntries={initialEntries}>{element}</MemoryRouter>
            </ThemeProvider>
        </AuthProvider>
    );
}

describe('CyChess landing page design system compliance', () => {
    beforeEach(() => {
        installStorageShim();
        vi.spyOn(console, 'error').mockImplementation((msg, ...rest) => {
            if (typeof msg === 'string' && msg.includes('useLayoutEffect does nothing on the server')) return;
            console.warn(msg, ...rest);
        });
    });

    it('renders zero hyphens and zero banned filler words in visible marketing text', () => {
        const pages = [
            renderWithProviders(<Navbar />, ['/']),
            renderWithProviders(<Landing />, ['/']),
            renderWithProviders(<LegalPage variant="conditions" />, ['/terms-and-conditions']),
            renderWithProviders(<LegalPage variant="privacy" />, ['/privacy']),
            renderWithProviders(<LegalPage variant="terms" />, ['/terms']),
            renderWithProviders(<NotFound />, ['/missing'])
        ];

        const banned = [
            'revolutionize',
            'supercharge',
            'cutting edge',
            'effortless',
            'transform your workflow',
            'take it to the next level',
            'harness the power',
            'world class'
        ];

        for (const html of pages) {
            const visibleText = stripTagsAndJsonLd(html);
            expect(visibleText).not.toContain('-');
            const lower = visibleText.toLowerCase();
            for (const phrase of banned) {
                expect(lower).not.toContain(phrase);
            }
        }
    });

    it('enforces single hero CTA matching final CTA, tagline reveal words, 8 FAQ details, and B8 placeholders', () => {
        const html = renderWithProviders(<Landing />, ['/']);

        expect(html).toContain('class="heading-3 sm:heading-2 lg:heading-1 lp-hero-heading max-w-[680px]"');

        const heroSectionMatch = html.match(/<section[^>]*id="hero"[\s\S]*?<\/section>/);
        expect(heroSectionMatch).toBeTruthy();
        const heroLinks = heroSectionMatch[0].match(/<a\b[^>]*href="[^"]*"/g) || [];
        expect(heroLinks).toHaveLength(1);
        expect(heroLinks[0]).toContain('href="https://github.com/omar-abdelrady63/cychess"');
        expect(heroSectionMatch[0]).toContain('lp-btn-primary');
        expect(heroSectionMatch[0]).toContain('Star on GitHub');

        const finalSectionMatch = html.match(/<section[^>]*id="start"[\s\S]*?<\/section>/);
        expect(finalSectionMatch).toBeTruthy();
        expect(finalSectionMatch[0]).toContain('href="https://github.com/omar-abdelrady63/cychess"');
        expect(finalSectionMatch[0]).toContain('Star on GitHub');
        expect(finalSectionMatch[0]).toContain('href="/register"');
        expect(finalSectionMatch[0]).toContain('Create free account');

        const taglineSectionMatch = html.match(/<section[^>]*id="tagline"[\s\S]*?<\/section>/);
        expect(taglineSectionMatch).toBeTruthy();
        const wordSpans = taglineSectionMatch[0].match(/<span\b/g) || [];
        expect(wordSpans.length).toBeGreaterThanOrEqual(16);

        expect(html).toContain('{{testimonial_club_organizer}}');
        expect(html).toContain('{{club_organizer_name}}');
        expect(html).toContain('{{testimonial_competitive_player}}');
        expect(html).toContain('{{competitive_player_name}}');

        const faqSectionMatch = html.match(/<section[^>]*id="faq"[\s\S]*?<\/section>/);
        expect(faqSectionMatch).toBeTruthy();
        const detailsCount = (faqSectionMatch[0].match(/<details\b/g) || []).length;
        expect(detailsCount).toBe(8);
        const summaries = faqSectionMatch[0].match(/<summary[\s\S]*?<\/summary>/g) || [];
        expect(summaries).toHaveLength(8);
        for (const summary of summaries) {
            expect(summary).not.toMatch(/<h[1-6]\b/i);
        }

        expect(html).toContain('href="/play-ai"');
        expect(html).toContain('href="/docs"');
        expect(html).toContain('href="/privacy"');
        expect(html).toContain('href="/terms"');
        expect(html).toContain('href="/terms-and-conditions"');
        expect(html).not.toContain('href="/themes"');
        expect(html).not.toContain('cychess-docs.vercel.app');
        expect(html).not.toContain('href="#"');
    });

    it('renders Terms and Conditions, Terms of Service, and Privacy Policy with cross-links', () => {
        const cases = [
            {
                variant: 'conditions',
                route: '/terms-and-conditions',
                title: 'General conditions for accessing and using CyChess'
            },
            {
                variant: 'terms',
                route: '/terms',
                title: 'Rules for fair play, tournaments, and AI features'
            },
            {
                variant: 'privacy',
                route: '/privacy',
                title: 'How CyChess collects, uses, and protects your data'
            }
        ];

        for (const item of cases) {
            const html = renderWithProviders(<LegalPage variant={item.variant} />, [item.route]);
            expect(html).toContain(item.title);
            expect((html.match(/<section\b/g) || []).length).toBeGreaterThanOrEqual(5);
            expect(html).toMatch(new RegExp(`<a[^>]*aria-current="page"[^>]*href="${item.route}"`));
            expect(html).toContain('href="/terms-and-conditions"');
            expect(html).toContain('href="/terms"');
            expect(html).toContain('href="/privacy"');
        }
    });

    it('renders active route indicator in Navbar and home return link on NotFound', () => {
        const navHtml = renderWithProviders(<Navbar />, ['/']);
        expect(navHtml).toContain('aria-current="page"');
        expect(navHtml).toContain('href="/play-ai"');
        expect(navHtml).toContain('href="/docs"');
        expect(navHtml).toContain('href="https://github.com/omar-abdelrady63/cychess"');
        expect(navHtml).toContain('Star on GitHub');
        expect(navHtml).toContain('lp-btn-primary');
        expect(navHtml).not.toContain('href="/themes"');
        expect(navHtml).not.toContain('cychess-docs.vercel.app');
        expect(navHtml).not.toContain('href="#"');

        const playAiNavHtml = renderWithProviders(<Navbar />, ['/play-ai']);
        expect(playAiNavHtml).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/play-ai"/);

        const docsNavHtml = renderWithProviders(<Navbar />, ['/docs/tournaments']);
        expect(docsNavHtml).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/docs"/);

        const notFoundHtml = renderWithProviders(<NotFound />, ['/unknown']);
        expect(notFoundHtml).toContain('Page not found');
        expect(notFoundHtml).toContain('href="/"');
    });

    it('renders internal Docs portal across sections with flow diagrams and design-system compliance', () => {
        const defaultHtml = renderWithProviders(<Docs />, ['/docs']);
        expect(defaultHtml).toContain('Overview and architecture');
        for (const section of DOCS_SECTIONS) {
            expect(defaultHtml).toContain(`href="/docs/${section.id}"`);
        }

        const tournamentsHtml = renderWithProviders(
            <Routes>
                <Route path="/docs/:sectionId" element={<Docs />} />
            </Routes>,
            ['/docs/tournaments']
        );
        expect(tournamentsHtml).toContain('Tournaments: Swiss and Arena');
        expect(tournamentsHtml).toContain('End-to-end flow');
        expect(tournamentsHtml).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/docs\/tournaments"/);
    });

    it('enforces B2 spacing, no single-sided borders, no italic/ultra-bold, and no radial gradients in landing source files', () => {
        const root = path.resolve(process.cwd(), 'src');
        const files = ['pages/Landing.jsx', 'components/Navbar.jsx', 'pages/LegalPage.jsx', 'pages/Docs.jsx', 'pages/NotFound.jsx'];
        const offScaleSpacing = /\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|space-x|space-y|top|bottom|left|right|inset)-(?:1\.5|2\.5|3\.5|5|7|9|11|14|28|32)\b/;
        const singleBorder = /\bborder-(?:t|b|l|r)(?:-\d+|-\[[^\]]+\])?\b/;

        for (const rel of files) {
            const src = fs.readFileSync(path.join(root, rel), 'utf8');
            expect(src, `${rel} off-scale spacing`).not.toMatch(offScaleSpacing);
            expect(src, `${rel} single-sided border`).not.toMatch(singleBorder);
            expect(src, `${rel} italic`).not.toMatch(/\bitalic\b/);
            expect(src, `${rel} ultra-bold`).not.toMatch(/\bfont-(?:extrabold|black)\b/);
            expect(src, `${rel} radial-gradient`).not.toContain('radial-gradient');
            expect(src, `${rel} lucide-react`).not.toContain('lucide-react');
        }
    });

    it('includes Geist fonts, updated social/SEO tags, brand assets, and structured data', () => {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        const publicDir = path.resolve(process.cwd(), 'public');
        const indexHtml = fs.readFileSync(htmlPath, 'utf8');

        expect(indexHtml).toContain('family=Geist:');
        expect(indexHtml).toContain('family=Geist+Mono:');
        expect(indexHtml).toContain('rel="canonical"');
        expect(indexHtml).toContain('https://cychess.vercel.app/og-image.png');
        expect(indexHtml).toContain('og:image:width');
        expect(indexHtml).toContain('og:image:height');
        expect(indexHtml).toContain('apple-touch-icon.png');
        expect(indexHtml).toContain('site.webmanifest');
        expect(indexHtml).toContain('"@type": "FAQPage"');
        expect(indexHtml).toContain('"@type": "WebApplication"');
        expect(indexHtml).not.toContain('cychessreal.jpg');

        expect(fs.existsSync(path.join(publicDir, 'og-image.png'))).toBe(true);
        expect(fs.existsSync(path.join(publicDir, 'apple-touch-icon.png'))).toBe(true);
        expect(fs.existsSync(path.join(publicDir, 'icon-512.png'))).toBe(true);
        expect(fs.existsSync(path.join(publicDir, 'robots.txt'))).toBe(true);
        expect(fs.existsSync(path.join(publicDir, 'sitemap.xml'))).toBe(true);
        expect(fs.existsSync(path.join(publicDir, 'site.webmanifest'))).toBe(true);
        expect(fs.existsSync(path.join(publicDir, 'cychessreal.jpg'))).toBe(false);
    });
});
