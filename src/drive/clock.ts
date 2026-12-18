import type { DriveFile } from './api';

export type Clock = Record<string, number>;
const DEVICE = /^[a-f0-9]{16}$/;
// Drive allows at most 30 private properties; settings also reserve space for merging heads.
const MAX_DEVICES = 16;
const DEVICE_KEY = 'fanfink.drive.device.v1';
export const WRITER_LOCK = 'fanfink.drive.writer.v1';

export function deviceId() {
    let value = localStorage.getItem(DEVICE_KEY);
    if (value && DEVICE.test(value)) return value;
    value = [...crypto.getRandomValues(new Uint8Array(8))]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
    localStorage.setItem(DEVICE_KEY, value);
    return value;
}

export function readClock(file: DriveFile): Clock | undefined {
    const properties = file.appProperties ?? {};
    if (!properties.device || !DEVICE.test(properties.device)) return;
    const clock: Clock = {};
    for (const [key, value] of Object.entries(properties)) {
        if (!key.startsWith('v_')) continue;
        const generation = Number(value);
        if (!DEVICE.test(key.slice(2)) || !Number.isSafeInteger(generation) || generation < 1)
            return;
        clock[key.slice(2)] = generation;
    }
    if (!clock[properties.device] || Object.keys(clock).length > MAX_DEVICES) return;
    return clock;
}

export function clockProperties(clock: Clock) {
    return Object.fromEntries(
        Object.entries(clock).map(([device, counter]) => ['v_' + device, String(counter)])
    );
}

export function dominates(clock: Clock | undefined, other: Clock | undefined) {
    if (!clock || !other) return false;
    const entries = Object.entries(other);
    return (
        entries.length > 0 &&
        entries.every(([id, gen]) => (clock[id] ?? 0) >= gen) &&
        Object.entries(clock).some(([id, gen]) => gen > (other[id] ?? 0))
    );
}

export function nextClock(
    device: string,
    own: DriveFile | undefined,
    bases: (Clock | undefined)[]
) {
    const clock: Clock = {};
    for (const base of bases) {
        for (const [id, value] of Object.entries(base ?? {}))
            clock[id] = Math.max(clock[id] ?? 0, value);
    }
    const ownClock = own ? readClock(own) : undefined;
    if (own && !ownClock) throw new Error('This browser’s Drive sync file could not be verified.');
    clock[device] = Math.max(clock[device] ?? 0, ownClock?.[device] ?? 0) + 1;
    if (!Number.isSafeInteger(clock[device]) || Object.keys(clock).length > MAX_DEVICES)
        throw new Error(
            'Too many devices have contributed to this Drive file. Work remains saved locally.'
        );
    return clock;
}
