import { expect, it } from 'vitest';
import { clockProperties, dominates, nextClock, readClock } from '../../src/drive/clock';
import type { DriveFile } from '../../src/drive/api';

const a = 'a'.repeat(16),
    b = 'b'.repeat(16);
const file = (device: string, clock: Record<string, number>): DriveFile => ({
    id: device,
    name: 'test',
    appProperties: { device, ...clockProperties(clock) },
});

it('fast-forwards a rolling file even after the old Drive revision is gone', () => {
    const old = { [a]: 1 };
    const edited = nextClock(a, file(a, { [a]: 7 }), [old]);
    expect(edited).toEqual({ [a]: 8 });
    expect(dominates(edited, old)).toBe(true);
});

it('does not mistake independent device edits for a fast-forward', () => {
    const old = { [a]: 1 };
    const branchA = nextClock(a, file(a, old), [old]);
    const branchB = nextClock(b, undefined, [old]);
    expect(dominates(branchA, branchB)).toBe(false);
    expect(dominates(branchB, branchA)).toBe(false);
    const merge = nextClock(a, file(a, branchA), [branchA, branchB]);
    expect(dominates(merge, branchA)).toBe(true);
    expect(dominates(merge, branchB)).toBe(true);
    expect(readClock(file(a, merge))).toEqual(merge);
});

it('rejects unverified clocks rather than truncating causality', () => {
    const sixteen = Object.fromEntries(
        Array.from({ length: 16 }, (_, i) => [i.toString(16).padStart(16, '0'), 1])
    );
    expect(() => nextClock(a, undefined, [sixteen])).toThrow('Too many devices');
    expect(readClock(file(a, { [b]: 1 }))).toBeUndefined();
});
