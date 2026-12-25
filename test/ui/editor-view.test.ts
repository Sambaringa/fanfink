import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setEditorView, storedEditorView } from '../../src/ui/editor-view';

describe('stored editor view', () => {
    beforeEach(() => {
        const values = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => values.get(key) ?? null,
            setItem: (key: string, value: string) => void values.set(key, value),
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('is unset until chosen, then stays', () => {
        expect(storedEditorView()).toBeNull();
        setEditorView('split');
        expect(storedEditorView()).toBe('split');
    });

    it('opens the old simple view as Page, and ignores anything else', () => {
        localStorage.setItem('eo3-editor-view', 'simple');
        expect(storedEditorView()).toBe('page');
        localStorage.setItem('eo3-editor-view', 'nodes');
        expect(storedEditorView()).toBe('nodes');
        localStorage.setItem('eo3-editor-view', 'something');
        expect(storedEditorView()).toBeNull();
    });
});
