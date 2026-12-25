import { describe, expect, it } from 'vitest';
import { formatRelativeDate } from '../../src/ui/works-list';

describe('when a work was edited', () => {
    const now = new Date(2026, 5, 15, 12);
    it.each([
        ['today', new Date(2026, 5, 15, 1)],
        ['yesterday', new Date(2026, 5, 14, 20)],
        ['3 days ago', new Date(2026, 5, 12, 10)],
        ['1 week ago', new Date(2026, 5, 7, 10)],
        ['4 months ago', new Date(2026, 1, 1)],
        ['7 months ago', new Date(2025, 10, 20)],
    ])('%s', (text, date) => {
        expect(formatRelativeDate(date, now)).toBe(text);
    });
});
