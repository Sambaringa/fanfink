import { createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostData, PostPart, PostSkin } from '../../src/ui/components/post-preview/post-data';
import { PostPanel, StatusDetails } from '../../src/ui/components/post-preview/post-panel';
import { formatSize, isNearLimit } from '../../src/ui/components/post-preview/size';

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

const plugin = {
    title: 'Archive of Our Own',
    shortTitle: 'AO3',
    partLabel: 'Chapter',
    outputs: [
        { id: 'html', label: 'Chapter', scope: 'part' },
        { id: 'css', label: 'Work Skin', scope: 'work' },
    ],
    exportActions: [
        { id: 'copy-html', label: 'Copy HTML', outputId: 'html' },
        { id: 'copy-css', label: 'Copy CSS', outputId: 'css' },
    ],
    errorRegistry: {},
} as unknown as PostData['plugin'];

const part = (index: number, changes: Partial<PostPart> = {}): PostPart => ({
    id: `part-${index}`,
    index,
    title: `Title ${index + 1}`,
    output: new Map([['html', '<p>Text</p>']]),
    posted: null,
    changed: false,
    copiedUnmarked: false,
    ...changes,
});

const skin = (changes: Partial<PostSkin> = {}): PostSkin => ({
    css: '.a { color: red; }',
    state: 'new',
    unusedStyles: [],
    protectedStyles: [],
    cleanupUnusedStyles: () => {},
    pruneProtectedStyles: () => {},
    ...changes,
});

function data(changes: Partial<PostData> = {}): PostData {
    const parts = changes.parts ?? [part(0), part(1)];
    return {
        plugin,
        part: parts[0],
        parts,
        skin: skin(),
        words: 1200,
        size: 8100,
        maxSize: 500_000,
        split: () => null,
        issues: [],
        failed: false,
        canCopyOthers: true,
        onCopied: () => {},
        markPosted: () => {},
        unmarkPosted: () => {},
        ...changes,
    };
}

const show = (value: PostData, props: object = {}) =>
    act(() =>
        root.render(createElement(PostPanel, { data: value, onSelectPart: () => {}, ...props }))
    );
const section = (label: string) =>
    container.querySelector<HTMLElement>(`section[aria-label="${label}"]`);
const button = (name: string, scope: ParentNode = container) =>
    [...scope.querySelectorAll('button')].find(
        (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name
    );

const posted = { at: '2026-12-01' } as PostPart['posted'];

describe('Post panel', () => {
    it('lists the Work Skin, then the chapter on screen, then the others', () => {
        show(data());
        expect(
            [...container.querySelectorAll('section')].map(
                (s) => s.ariaLabel ?? s.getAttribute('aria-label')
            )
        ).toEqual(['Work Skin', 'Chapter 1', 'Other chapters']);
        expect(section('Chapter 1')!.textContent).toContain('Chapter 1: Title 1');
        expect(button('Copy CSS', section('Work Skin')!)).toBeDefined();
        expect(button('Copy HTML', section('Chapter 1')!)).toBeDefined();
    });

    it.each([
        ['Not posted', {}],
        ['Copied, not marked as posted', { copiedUnmarked: true }],
        ['Posted 2026-12-01', { posted }],
        ['Edited since you last posted', { posted, changed: true }],
    ])('says where a chapter stands: %s', (text, changes) => {
        show(data({ parts: [part(0, changes)] }));
        expect(section('Chapter 1')!.textContent).toContain(text);
    });

    it.each([
        ['Not posted', 'new'],
        ['Same as when you last posted', 'same'],
        ['Changed since you last posted', 'changed'],
    ] as const)('says where the Work Skin stands: %s', (text, state) => {
        show(data({ skin: skin({ state }) }));
        expect(section('Work Skin')!.textContent).toContain(text);
    });

    it('has nothing to copy for a Work Skin without styles', () => {
        show(data({ skin: skin({ css: '', state: 'none' }) }));
        expect(section('Work Skin')!.textContent).toContain('Not needed');
        expect(button('Copy CSS')).toBeUndefined();
        expect(container.querySelector('.i-lead')!.textContent).toBe('Paste this into AO3.');
    });

    it('marks and unmarks chapters', () => {
        const markPosted = vi.fn();
        const unmarkPosted = vi.fn();
        show(data({ markPosted, unmarkPosted }));
        act(() => button('Mark as posted')!.click());
        expect(markPosted).toHaveBeenCalledWith('part-0');

        show(data({ markPosted, unmarkPosted, parts: [part(0, { posted })] }));
        expect(button('Mark as posted')).toBeUndefined();
        act(() => button('Unmark as posted')!.click());
        expect(unmarkPosted).toHaveBeenCalledWith('part-0');
    });

    it('opens another chapter, or marks one that was copied from here', () => {
        const onSelectPart = vi.fn();
        const markPosted = vi.fn();
        show(data({ markPosted, parts: [part(0), part(1, { copiedUnmarked: true })] }), {
            onSelectPart,
        });
        const others = section('Other chapters')!;
        act(() => others.querySelector<HTMLButtonElement>('.i-open')!.click());
        expect(onSelectPart).toHaveBeenCalledWith('part-1');
        act(() => button('Mark as posted', others)!.click());
        expect(markPosted).toHaveBeenCalledWith('part-1');
    });

    it('offers no copies when the render failed', () => {
        show(data({ failed: true }));
        expect(container.querySelector('.i-lead')!.textContent).toContain('can’t be posted');
        expect(button('Copy HTML')!.disabled).toBe(true);
        expect(button('Copy CSS')!.disabled).toBe(true);
        expect(button('Mark as posted')!.disabled).toBe(true);
    });

    it('warns when Live update is off and the copies are behind', () => {
        show(data(), { outOfDate: true });
        expect(container.querySelector('.i-lead')!.textContent).toContain('Out of date');
    });

    it('offers to split a chapter near the site’s limit, and says why it can’t', () => {
        show(data({ size: 480_000 }));
        expect(container.textContent).toContain('Chapter 1 is 96% of AO3’s size limit.');
        show(data({ size: 480_000, split: () => 'There is only one paragraph.' }));
        act(() => button('Split it in two')!.click());
        expect(container.textContent).toContain('There is only one paragraph.');
        show(data({ size: 400_000 }));
        expect(button('Split it in two')).toBeUndefined();
    });
});

describe('status bar details', () => {
    const status = (value: PostData) =>
        act(() => root.render(createElement(StatusDetails, { data: value })));

    it('shows the open chapter, its length and that the site takes all of it', () => {
        status(data());
        expect([...container.children].map((node) => node.textContent)).toEqual([
            'Chapter 1',
            '1,200 words',
            '8.1 kB of 500 kB',
            'AO3 accepts everything',
        ]);
    });

    it('claims nothing about a render that failed', () => {
        status(data({ failed: true }));
        expect(container.textContent).not.toContain('accepts');
    });
});

describe('sizes', () => {
    it('writes sizes in decimal units, with the limit where there is one', () => {
        expect(formatSize(107, 500_000)).toBe('107 bytes of 500 kB');
        expect(formatSize(8_100, null)).toBe('8.1 kB');
        expect(formatSize(123_456, 200_000)).toBe('123 kB of 200 kB');
        expect(formatSize(1_500_000, null)).toBe('1.5 MB');
    });

    it('is near the limit from 95%', () => {
        expect(isNearLimit(94, 100)).toBe(false);
        expect(isNearLimit(95, 100)).toBe(true);
    });
});
