/* Production template; build-offline.mjs inserts the exact asset manifest. */
const build = /* OFFLINE_BUILD */ null;
const prefix = 'fanf-editor-v1:';
const cacheName = prefix + build.version;
const marker = '/offline-manifest.json';
const assets = new Map(build.files.map((file) => [file.url, file.integrity]));

async function complete() {
    if (!(await caches.has(cacheName))) return false;
    const cache = await caches.open(cacheName);
    const keys = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
    return keys.has(marker) && build.files.every((file) => keys.has(file.url));
}

self.addEventListener('install', (event) => {
    // The page prefetches one file at a time; install must never initiate a large download.
    // If the browser independently checks for a newer worker, it can't activate a partial release.
    event.waitUntil(
        complete().then((ready) => {
            if (!ready) throw new Error('The offline editor release has not finished downloading.');
        })
    );
    // No skipWaiting or clients.claim: never change the release beneath an editor tab.
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            // Leave the previous complete generation for rollback, and keep recent partial
            // downloads resumable. Cleanup only runs after the old worker no longer has clients.
            const names = (await caches.keys()).filter((name) => name.startsWith(prefix));
            const previous = [];
            for (const name of names) {
                if (name === cacheName) continue;
                const cache = await caches.open(name);
                const done = await cache.match(marker);
                if (done) {
                    const timestamp = Number(done.headers.get('x-fanf-prepared'));
                    if (timestamp) previous.push({ name, timestamp });
                } else {
                    const shell = await cache.match('/');
                    const timestamp = Date.parse(shell?.headers.get('date') ?? '');
                    if (timestamp && Date.now() - timestamp > 7 * 24 * 60 * 60 * 1000) {
                        await caches.delete(name);
                    }
                }
            }
            previous.sort((a, b) => b.timestamp - a.timestamp);
            await Promise.all(previous.slice(1).map(({ name }) => caches.delete(name)));
        })().catch(() => {})
    );
});

self.addEventListener('message', (event) => {
    if (event.data !== 'fanf-offline-status' || !event.ports[0]) return;
    event.waitUntil(
        complete().then(
            (ready) => event.ports[0].postMessage({ version: build.version, ready }),
            () => event.ports[0].postMessage({ version: build.version, ready: false })
        )
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET' || request.headers.has('range')) return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    const root = url.pathname === '/' && request.mode === 'navigate';
    const asset = url.pathname !== '/' && !url.search && assets.has(url.pathname);
    if (!root && !asset) return;

    const key = root ? '/' : url.pathname;
    event.respondWith(
        (async () => {
            const cache = await caches.open(cacheName);
            const hit = await cache.match(key);
            if (hit) return hit;
            // Do not substitute a shell for a missing JS/CSS file, or revive a mixed version.
            // If the cache is damaged, a verified online response still works.
            return fetch(key, {
                credentials: 'omit',
                mode: 'same-origin',
                redirect: 'error',
                integrity: assets.get(key),
            });
        })()
    );
});
