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

const render = (changes: Partial<SiteTargetPreviewProps<any>> = {}) => {
    const html = '<p>One two three.</p><p>Four five.</p>';
    const props = {
        plugin: {} as any,
        workTitle: 'A work',
        author: 'Someone',
        onWorkTitleChange: () => {},
        onAuthorChange: () => {},
        onPartTitleChange: () => {},
        partMenu: { open: false, show: () => {} },
        markdown: html,
        exportOutput: new Map([['html', html]]),
        part: { index: 0, count: 1, title: '' },
        config: DEFAULT_RENDER_CONFIG,
        previewConfig: {} as any,
        onPreviewConfigChange: () => {},
        hasLiveRenderer: false,
        error: null,
        renderErrors: [],
        asyncErrors: [],
        ...changes,
    } as unknown as SiteTargetPreviewProps<any>;
    act(() => root.render(createElement(Ao3PreviewHeader, props)));
};

describe('AO3 preview chrome', () => {
    it('leaves posting to the Post panel: the page has the chapter and its titles only', () => {
        render();
        expect(container.querySelectorAll('button')).toHaveLength(0);
        expect(container.textContent).not.toMatch(/Copy|words/);
    });

    it('edits titles in place, on one line however they are pasted', () => {
        const onWorkTitleChange = vi.fn();
        render({ onWorkTitleChange });
        const field = container.querySelector<HTMLTextAreaElement>('[aria-label="Work title"]')!;
        expect(field.value).toBe('A work');
        act(() => Simulate.change(field, { target: { value: 'A longer\r\n  title' } as any }));
        expect(onWorkTitleChange).toHaveBeenCalledWith('A longer title');
    });

    it('opens the menu of chapters from the chapter’s heading, by pointer or keyboard', () => {
        const show = vi.fn();
        render({ partMenu: { open: false, show }, part: { index: 1, count: 3, title: 'Two' } });
        const heading = container.querySelector<HTMLElement>('.chapter.preface [role="button"]')!;
        expect(heading.textContent).toBe('Chapter 2');
        act(() => heading.click());
        for (const key of ['Enter', ' ', 'a']) act(() => Simulate.keyDown(heading, { key }));
        expect(show).toHaveBeenCalledTimes(3);
        expect(show).toHaveBeenCalledWith(heading);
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
