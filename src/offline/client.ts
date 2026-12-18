import { hasNetworkLull, observeOfflineNetwork } from './network';

type FileEntry = { url: string; integrity: string; size: number };
type Manifest = { version: string; files: FileEntry[] };
type WorkerStatus = { version: string; ready: boolean };
type Phase = 'idle' | 'preparing' | 'complete' | 'waiting' | 'error';
type State = { phase: Phase; ready: boolean; done?: number; total?: number };

const manifestUrl = '/offline-manifest.json';
const workerUrl = '/sw.js';
const cachePrefix = 'fanf-editor-v1:';
const quietFor = 1600;
const startDelay = 2500;
const listeners = new Set<() => void>();
let state: State = { phase: 'idle', ready: false };
let running = false;
let priority = false;
let started = false;
let retries = 0;
let lastCheckAt = 0;
let retryTimer: number | undefined;

export function offlineSupported() {
    return (
        import.meta.env.PROD &&
        window.isSecureContext &&
        'serviceWorker' in navigator &&
        'caches' in window
    );
}

export function getOfflineState() {
    return state;
}

export function subscribeOffline(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function update(next: Partial<State>) {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
}

function delay(ms: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function connected() {
    return navigator.onLine !== false;
}

function dataSaver() {
    return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
}

export function startOffline() {
    if (started || !offlineSupported()) return;
    started = true;
    observeOfflineNetwork();
    const afterLoad = () => {
        void refreshActiveStatus();
        retryTimer = window.setTimeout(() => void prepare(), startDelay);
    };
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
    window.addEventListener('online', () => {
        retries = 0;
        void prepare();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheckAt > 20 * 60 * 1000) {
            void prepare();
        }
    });
    navigator.serviceWorker.addEventListener('controllerchange', refreshActiveStatus);
    // No reload when control changes. Saving is entirely independent of cache setup.
}

export function downloadOfflineNow() {
    if (!connected()) {
        update({ phase: 'error' });
        return;
    }
    priority = true;
    retries = 0;
    window.clearTimeout(retryTimer);
    void prepare();
}

async function refreshActiveStatus() {
    const worker = navigator.serviceWorker.controller;
    if (!worker) return;
    const status = await workerStatus(worker);
    if (status?.ready && state.phase === 'idle') update({ phase: 'complete', ready: true });
    else if (status) update({ ready: status.ready });
}

async function workerStatus(
    worker: ServiceWorker | null | undefined
): Promise<WorkerStatus | null> {
    if (!worker) return null;
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        const finish = (status: WorkerStatus | null) => {
            clearTimeout(timeout);
            channel.port1.close();
            resolve(status);
        };
        const timeout = setTimeout(() => finish(null), 2000);
        channel.port1.onmessage = (event) => finish(event.data);
        try {
            worker.postMessage('fanf-offline-status', [channel.port2]);
        } catch {
            finish(null);
        }
    });
}

async function prepare() {
    if (running || !offlineSupported()) return;
    // No auto-download in data-saving mode and no error for loading an already cached editor offline.
    if (!connected() || (!priority && dataSaver())) return;
    running = true;
    window.clearTimeout(retryTimer);
    try {
        const run = async () => {
            await waitForNetworkLull();
            lastCheckAt = Date.now();
            const manifest = await readManifest();
            const registration = await navigator.serviceWorker.getRegistration('/');
            const active = await workerStatus(registration?.active);
            if (active?.ready && active.version === manifest.version) {
                update({ phase: 'complete', ready: true });
                return;
            }

            const cache = await caches.open(cachePrefix + manifest.version);
            const present = new Set(
                (await cache.keys()).map((request) => new URL(request.url).pathname)
            );
            const missing = manifest.files.filter((file) => !present.has(file.url));
            const total = manifest.files.length;
            let done = total - missing.length;
            update({ phase: 'preparing', done, total, ready: Boolean(active?.ready) });
            for (const file of missing) {
                await waitForNetworkLull();
                await cacheFile(cache, file);
                update({ done: ++done });
            }
            await cache.put(
                manifestUrl,
                new Response('', { headers: { 'x-fanf-prepared': String(Date.now()) } })
            );

            let reg: ServiceWorkerRegistration;
            if (registration) {
                reg = registration;
                // The browser may already have attempted to install this release before our
                // staged cache was complete. Explicitly retry now rather than waiting a day.
                const waiting = await workerStatus(reg.waiting);
                if (waiting?.version !== manifest.version) await reg.update();
            } else {
                reg = await navigator.serviceWorker.register(workerUrl, { updateViaCache: 'none' });
            }
            await confirmActivation(reg, manifest.version);
        };

        if (navigator.locks) {
            // The fallback is also safe: concurrent copies contain identical verified bytes.
            await navigator.locks.request(
                'fanf-offline-download-v1',
                { ifAvailable: true },
                async (lock) => {
                    if (lock) await run();
                    else retryTimer = window.setTimeout(() => void prepare(), 6000);
                }
            );
        } else {
            await run();
        }
        retries = 0;
    } catch (err) {
        if (!connected()) {
            update({ phase: 'idle' });
        } else {
            console.warn('Could not prepare fanf.ink offline:', err);
            update({ phase: 'error' });
            if (retries < 2)
                retryTimer = window.setTimeout(() => void prepare(), [5000, 30000][retries++]);
        }
    } finally {
        running = false;
        priority = false;
    }
}

async function waitForNetworkLull() {
    while (!priority && !hasNetworkLull(quietFor)) await delay(350);
}

async function readManifest(): Promise<Manifest> {
    const value = await withTimeout(async (signal) => {
        const response = await fetch(manifestUrl, {
            cache: 'no-cache',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            mode: 'same-origin',
            redirect: 'error',
            priority: priority ? 'auto' : 'low',
            signal,
        });
        if (!response.ok) throw new Error(`Offline file list returned HTTP ${response.status}.`);
        return response.json();
    });
    if (!validManifest(value)) throw new Error('Invalid editor download manifest.');
    return value;
}

function validManifest(value: unknown): value is Manifest {
    const manifest = value as Manifest | null;
    return Boolean(
        manifest &&
            /^[a-f0-9]{64}$/.test(manifest.version) &&
            Array.isArray(manifest.files) &&
            manifest.files.some((file) => file?.url === '/') &&
            new Set(manifest.files.map((file) => file?.url)).size === manifest.files.length &&
            manifest.files.every(
                (file) =>
                    file &&
                    /^(\/|\/about\/brand\/eo3\.svg|\/assets\/(?:[\w.%@+~-]+\/)*[\w.%@+~-]+)$/.test(
                        file.url
                    ) &&
                    !new URL(file.url, location.origin).pathname.startsWith('//') &&
                    new URL(file.url, location.origin).pathname === file.url &&
                    /^sha256-[A-Za-z0-9+/]{43}=$/.test(file.integrity) &&
                    Number.isSafeInteger(file.size) &&
                    file.size > 0
            )
    );
}

async function cacheFile(cache: Cache, file: FileEntry) {
    await withTimeout(async (signal) => {
        const response = await fetch(file.url, {
            cache: file.url === '/' ? 'no-cache' : 'default',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            mode: 'same-origin',
            redirect: 'error',
            integrity: file.integrity,
            priority: priority ? 'auto' : 'low',
            signal,
        });
        if (response.status !== 200) throw new Error(`Missing editor asset: ${file.url}`);
        await cache.put(file.url, response);
    });
}

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
        return await run(controller.signal);
    } finally {
        clearTimeout(timeout);
    }
}

async function confirmActivation(reg: ServiceWorkerRegistration, version: string) {
    for (let attempt = 0; attempt < 25; attempt++) {
        const worker = reg.waiting || reg.active;
        const status = await workerStatus(worker);
        if (status?.ready && status.version === version) {
            const phase = worker === reg.waiting ? 'waiting' : 'complete';
            update({ phase, ready: phase === 'complete' || state.ready });
            return;
        }
        await delay(250);
    }
    throw new Error('The offline worker did not install this version. Try again when connected.');
}
