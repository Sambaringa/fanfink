// @vitest-environment jsdom
import { createElement } from 'react';
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { HELP_TOPICS, linkHelpHtml, openHelp, renderHelpMarkdown } from '../../src/ui/help-content';
import { HelpHost } from '../../src/ui/help';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REPO = 'https://github.com/example/eo3';

/** Guides load on demand, so wait for the open one's heading instead of a fixed time. */
async function guideShown(dialog: HTMLElement, heading: string) {
    await vi.waitFor(async () => {
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(dialog.querySelector('.help-markdown h1')?.textContent).toBe(heading);
    }, 5000);
}

describe('Help guides', () => {
    it('renders Markdown with tables and code, dropping raw HTML', async () => {
        const html = await renderHelpMarkdown(
            '# Title\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```html\n<p data-edit="text">x</p>\n```\n\n<script>alert(1)</script>\n'
        );
        expect(html).toContain('<h1>Title</h1>');
        expect(html).toContain('<table>');
        expect(html).toContain('&#x3C;p data-edit="text">x&#x3C;/p>');
        expect(html).not.toContain('<script');
    });

    it('points links at other guides, the repository, or a new tab', () => {
        const linked = linkHelpHtml(
            '<a href="group-settings.md">settings</a><a href="../AGENTS.md">agents</a>' +
                '<a href="https://example.com/">web</a><a href="#fields">here</a>',
            REPO
        );
        const box = document.createElement('div');
        box.innerHTML = linked;
        const [topic, repo, web, anchor] = Array.from(box.querySelectorAll('a'));
        expect(topic.getAttribute('data-help-topic')).toBe('group-settings');
        expect(repo.getAttribute('href')).toBe(`${REPO}/blob/main/AGENTS.md`);
        expect(repo.getAttribute('target')).toBe('_blank');
        expect(web.getAttribute('target')).toBe('_blank');
        expect(web.getAttribute('rel')).toBe('noopener noreferrer');
        expect(anchor.getAttribute('href')).toBe('#fields');
        expect(anchor.hasAttribute('target')).toBe(false);
    });

    it('loads and renders every guide in English and Russian', async () => {
        const russianTitles: Record<string, string> = {
            'style-packs':
                '\u{421}\u{442}\u{438}\u{43b}\u{438} \u{438} \u{43d}\u{430}\u{431}\u{43e}\u{440}\u{44b} \u{441}\u{442}\u{438}\u{43b}\u{435}\u{439}',
            'group-settings':
                '\u{41d}\u{430}\u{441}\u{442}\u{440}\u{43e}\u{439}\u{43a}\u{438} \u{431}\u{43b}\u{43e}\u{43a}\u{43e}\u{432}',
            'inline-editing':
                '\u{420}\u{435}\u{434}\u{430}\u{43a}\u{442}\u{438}\u{440}\u{43e}\u{432}\u{430}\u{43d}\u{438}\u{435} \u{431}\u{43b}\u{43e}\u{43a}\u{43e}\u{432} \u{43f}\u{440}\u{44f}\u{43c}\u{43e} \u{432} \u{433}\u{43b}\u{430}\u{432}\u{435}',
        };

        for (const locale of ['en', 'ru'] as const) {
            for (const topic of HELP_TOPICS) {
                const markdown = await topic.load(locale);

                expect(markdown.length).toBeGreaterThan(100);

                const html = await renderHelpMarkdown(markdown);
                expect(html).toMatch(/<h1>/);

                if (locale === 'ru') {
                    expect(html).toContain(`<h1>${russianTitles[topic.id]}</h1>`);
                }
            }
        }
    });

    it('opens from anywhere and follows links between guides', async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);
        act(() => root.render(createElement(HelpHost)));
        const dialog = container.querySelector('dialog.help-dialog') as HTMLDialogElement;
        expect(dialog.open).toBe(false);

        act(() => openHelp('inline-editing'));
        await guideShown(dialog, 'Edit blocks in the chapter');
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector('[aria-current="page"]')?.textContent).toContain(
            'Edit blocks in the chapter'
        );

        // inline-editing.md links to group-settings.md: it opens in Help.
        const link = dialog.querySelector<HTMLAnchorElement>('a[data-help-topic="group-settings"]');
        expect(link).not.toBeNull();
        act(() => link!.click());
        await guideShown(dialog, 'Block settings');

        act(() => (dialog.querySelector('button[aria-label="Close help"]') as HTMLElement).click());
        expect(dialog.open).toBe(false);

        act(() => root.unmount());
        container.remove();
    });
});
