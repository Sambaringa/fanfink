import { createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ao3PreviewHeader } from '../../src/targets/ao3/preview-chrome';
import { DEFAULT_RENDER_CONFIG } from '../../src/targets/ao3/config';
import type { SiteTargetPreviewProps } from '../../src/targets/types';

vi.mock('../../src/uikit/dir-popover', () => ({
    DirPopover: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
        open ? children : null,
}));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const render = (editPanel?: { open: boolean; onOpen: () => void }) => {
    const html = '<p>One two three.</p><p>Four five.</p>';
    const props = {
        plugin: {} as any,
        workTitle: 'A work',
        author: 'Someone',
        onWorkTitleChange: () => {},
        onAuthorChange: () => {},
        onPartTitleChange: () => {},
        markdown: html,
        exportOutput: new Map([['html', html]]),
        part: { index: 0, count: 1, title: '' },
        posting: {
            posted: null,
            copiedUnmarked: false,
            changedSincePosted: false,
            onCopied: () => {},
            markPosted: () => {},
            unmarkPosted: () => {},
        },
        sizing: { size: html.length, max: null, split: () => null },
        config: DEFAULT_RENDER_CONFIG,
        previewConfig: {} as any,
        onPreviewConfigChange: () => {},
        hasLiveRenderer: false,
        error: null,
        renderErrors: [],
        asyncErrors: [],
        editPanel,
    } as unknown as SiteTargetPreviewProps<any>;
    act(() => root.render(createElement(Ao3PreviewHeader, props)));
};

const panelButton = () =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === 'Open Sections');

describe('AO3 preview chrome', () => {
    it('shows the chapter word count above the chapter and next to the size', () => {
        render();
        expect(container.querySelector('.chapter-word-count')?.textContent).toBe('5 words');
        expect(container.querySelector('.post-word-count')?.textContent).toBe('≈ 5 words');
        expect(container.textContent).not.toContain('Edit Chapter');
    });

    it('opens the edit panel, and is disabled while it is open', () => {
        const onOpen = vi.fn();
        render({ open: false, onOpen });
        act(() => Simulate.click(panelButton()!));
        expect(onOpen).toHaveBeenCalledTimes(1);

        render({ open: true, onOpen });
        expect(panelButton()!.disabled).toBe(true);
    });

    it('leaves the button out when the view has no edit panel', () => {
        render();
        expect(panelButton()).toBeUndefined();
    });

    it('renders the decorative AO3 chrome as inert non-textual glyphs with no interactive controls', () => {
        render();
        const header = container.querySelector('#header');
        const kudos = container.querySelector('#kudos');
        const comment = container.querySelector('#add_comment_placeholder');

        expect(header).not.toBeNull();
        expect(kudos).not.toBeNull();
        expect(comment).not.toBeNull();

        for (const region of [header!, kudos!, comment!]) {
            expect(region.classList.contains('eo3-chrome-inert')).toBe(true);
            expect(region.getAttribute('aria-hidden')).toBe('true');
            expect(
                region.querySelectorAll(
                    'a, button, input, select, textarea, form, .dropdown, .dropdown-menu'
                )
            ).toHaveLength(0);
            expect(region.querySelectorAll('.eo3-chrome-glyph').length).toBeGreaterThan(0);
        }

        // Header keeps fanf.ink brand text as a plain span; no AO3 copy or links remain.
        expect(header!.textContent).toBe('fanf.ink');
        expect(kudos!.textContent).toBe('');
        expect(comment!.textContent).toBe('');
        expect(container.innerHTML).not.toContain('archiveofourown.org');
        expect(container.textContent).not.toMatch(
            /Archive of Our Own|Fandoms|Browse|Hi, User!|Log Out|kudos|Post Comment|characters left/i
        );
    });
});
