import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';

const dist = new URL('../../dist/', import.meta.url);
const get = (path) => readFile(new URL(path, dist));
const dataTypes = {
    js: 'text/javascript',
    css: 'text/css',
    html: 'text/html',
    json: 'application/json',
    svg: 'image/svg+xml',
    woff2: 'font/woff2',
    woff: 'font/woff',
};
const first = JSON.parse(await get('offline-manifest.json'));
const shell = await get('index.html');
const worker = (await get('sw.js')).toString();
const newShell = Buffer.concat([shell, Buffer.from('\n<!-- test-next-release -->')]);
const nextAsset = '/assets/only-in-next-release-test.js';
const nextAssetBytes = Buffer.from('/* new test asset */');
const next = {
    ...first,
    version: createHash('sha256').update(newShell).digest('hex'),
    files: [
        ...first.files.map((file) =>
            file.url === '/'
                ? {
                      ...file,
                      size: newShell.length,
                      integrity: 'sha256-' + createHash('sha256').update(newShell).digest('base64'),
                  }
                : file
        ),
        {
            url: nextAsset,
            size: nextAssetBytes.length,
            integrity: 'sha256-' + createHash('sha256').update(nextAssetBytes).digest('base64'),
        },
    ],
};
const nextWorker = worker.replace(JSON.stringify(first), JSON.stringify(next));

let app;
test.beforeEach(async () => {
    const state = { requests: [], cut: false, next: false, fail: null, resumeRemote: null };
    const server = createServer(async (request, response) => {
        const path = new URL(request.url, 'http://localhost').pathname;
        state.requests.push({ path, dest: request.headers['sec-fetch-dest'] });
        if (state.cut) return response.destroy();
        if (state.fail === path) {
            // A skewed deploy can answer 200 with bytes from the wrong version.
            response.writeHead(200, {
                'Content-Type': 'text/javascript',
                'Cache-Control': 'no-store',
            });
            return response.end('/* wrong version */');
        }
        if (state.next && path === nextAsset) {
            response.writeHead(200, {
                'Content-Type': 'text/javascript',
                'Cache-Control': 'no-store',
            });
            return response.end(nextAssetBytes);
        }
        if (path === '/slow-remote') {
            state.resumeRemote = () => {
                response.writeHead(503, { 'Access-Control-Allow-Origin': '*' });
                response.end('not available');
            };
            return;
        }
        if (
            !['/', '/sw.js', '/offline-manifest.json', '/about/brand/eo3.svg', '/about/'].includes(
                path
            ) &&
            !first.files.some((file) => file.url === path)
        ) {
            response.writeHead(404);
            return response.end('not found');
        }

        const file =
            path === '/' ? 'index.html' : path === '/about/' ? 'about/index.html' : path.slice(1);
        const body =
            state.next && path === '/'
                ? newShell
                : state.next && path === '/offline-manifest.json'
                ? JSON.stringify(next)
                : state.next && path === '/sw.js'
                ? nextWorker
                : await get(file);
        response.writeHead(200, {
            'Content-Type': dataTypes[file.split('.').at(-1)] ?? 'application/octet-stream',
            // Make tests prove CacheStorage works, rather than getting lucky with the HTTP cache.
            'Cache-Control': 'no-store',
        });
        response.end(body);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    app = { state, server, origin: `http://127.0.0.1:${server.address().port}` };
});

test.afterEach(async () => {
    app.server.closeAllConnections();
    await new Promise((resolve) => app.server.close(resolve));
});

async function openOfflineInfo(page) {
    const opener = page.getByRole('button', { name: 'Open Works and settings' });
    if (await opener.isVisible()) await opener.click();
    await page.getByRole('button', { name: 'Help and about' }).click();
}

const status = (page) => page.locator('.i-offline-download').getByRole('status');
const cacheUrls = (page, version) =>
    page.evaluate(
        async (version) =>
            (await (await caches.open('fanf-editor-v1:' + version)).keys()).map(
                (request) => new URL(request.url).pathname
            ),
        version
    );

test('waits for foreground network, resumes a partial download and reopens drafts offline', async ({
    page,
    context,
}) => {
    const { state, origin } = app;
    const neverVisitedCompiler = first.files.find((file) =>
        /svelte-worker.*\.js$/.test(file.url)
    ).url;
    state.fail = neverVisitedCompiler;
    await page.goto(`${origin}/?open-url=${encodeURIComponent(origin + '/slow-remote')}`);
    await page.getByRole('button', { name: /^Page Write on/ }).click();
    const openUrl = page.locator('.application-open-from-url');
    await openUrl.getByRole('button', { name: 'open', exact: true }).click();
    await expect.poll(() => Boolean(state.resumeRemote)).toBe(true);
    // Keep the foreground request open longer than the initial background delay.
    await new Promise((resolve) => setTimeout(resolve, 3200));
    expect(state.requests.some(({ path }) => path === '/offline-manifest.json')).toBe(false);
    state.resumeRemote();
    await openUrl.getByRole('button', { name: 'cancel', exact: true }).click();
    await openOfflineInfo(page);
    await expect(status(page)).toContainText('Could not download the offline editor');
    const partial = await cacheUrls(page, first.version);
    expect(partial).toContain('/');
    expect(partial).not.toContain(neverVisitedCompiler);
    expect(partial).not.toContain('/offline-manifest.json');
    expect(state.requests.some(({ path }) => path === '/sw.js')).toBe(false);

    state.fail = null;
    state.requests.length = 0;
    await page.getByRole('button', { name: 'Retry download' }).click();
    await expect(status(page)).toContainText('Ready offline');
    expect(state.requests.some(({ path }) => partial.includes(path))).toBe(false);
    expect(await cacheUrls(page, first.version)).toHaveLength(first.files.length + 1);
    if (process.env.FANF_OFFLINE_CAPTURE)
        await page
            .locator('.i-offline-download')
            .screenshot({ path: process.env.FANF_OFFLINE_CAPTURE });

    state.cut = true;
    await context.setOffline(true);
    const reopened = await context.newPage();
    // Prove an unvisited lazy worker/target can actually evaluate the example offline.
    await reopened.goto(origin + '/?example=svelte-chat-log.toml');
    await expect(
        reopened.locator('.post-preview').getByText('egg bug!', { exact: true }).first()
    ).toBeVisible();
    const writing = await context.newPage();
    await writing.goto(origin + '/?example=default.toml');
    const editor = writing.locator('.tiptap.ProseMirror').first();
    await editor.click();
    await editor.press('End');
    await editor.pressSequentially(' offline draft checkpoint');
    await expect(writing.getByText(/^Saved(?: on this device)?$/).first()).toBeVisible();

    const restored = await context.newPage();
    await restored.goto(origin + '/');
    await expect(restored.locator('.tiptap.ProseMirror').first()).toContainText(
        'offline draft checkpoint'
    );
    // Both tabs loaded the same revision before either made another edit.
    await editor.press('End');
    await editor.pressSequentially(' original tab continuation');
    await expect
        .poll(async () =>
            writing.evaluate(async () => {
                const db = await new Promise((resolve, reject) => {
                    const open = indexedDB.open('eo3_data');
                    open.onsuccess = () => resolve(open.result);
                    open.onerror = () => reject(open.error);
                });
                try {
                    const documents = await new Promise((resolve, reject) => {
                        const getAll = db
                            .transaction('documents')
                            .objectStore('documents')
                            .getAll();
                        getAll.onsuccess = () => resolve(getAll.result);
                        getAll.onerror = () => reject(getAll.error);
                    });
                    return documents.some(({ data }) => data.includes('original tab continuation'));
                } finally {
                    db.close();
                }
            })
        )
        .toBe(true);
    const secondEditor = restored.locator('.tiptap.ProseMirror').first();
    await secondEditor.click();
    await secondEditor.press('End');
    await secondEditor.pressSequentially(' second tab continuation');
    await expect(
        restored.getByRole('alert').filter({ hasText: 'Your edits are in a separate copy' })
    ).toBeVisible();
    await expect(restored.locator('.tiptap.ProseMirror').first()).toContainText(
        'second tab continuation'
    );
    await expect(writing.locator('.tiptap.ProseMirror').first()).toContainText(
        'original tab continuation'
    );

    const unrelated = await context.newPage();
    await expect(unrelated.goto(origin + '/missing-page')).rejects.toThrow();
    await expect(unrelated.goto(origin + '/about/')).rejects.toThrow();
});

test('a bad update cannot evict the active release; a good update waits for the editor to close', async ({
    page,
    context,
    request,
}) => {
    const { state, origin } = app;
    await page.goto(origin + '/');
    await page.getByRole('button', { name: /^Page Write on/ }).click();
    await openOfflineInfo(page);
    await page.getByRole('button', { name: 'Download now' }).click();
    await expect(status(page)).toContainText('Ready offline');
    const tab = await context.newPage();
    await tab.goto(origin + '/');
    await openOfflineInfo(tab);
    expect(await tab.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    const about = await request.get(origin + '/about/');
    expect(about.status()).toBe(200);
    const unrelated = await context.newPage();
    const missing = await unrelated.goto(origin + '/missing-page');
    expect(missing.status()).toBe(404);
    await unrelated.close();
    await page.close();

    const draft = tab.locator('.tiptap.ProseMirror').first();
    await draft.click();
    await draft.press('End');
    await draft.pressSequentially(' saved through update');
    await expect(tab.getByText(/^Saved(?: on this device)?$/).first()).toBeVisible();

    state.next = true;
    state.fail = nextAsset;
    await tab.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(status(tab)).toContainText('Ready offline. Could not download the update.');
    expect(await cacheUrls(tab, first.version)).toHaveLength(first.files.length + 1);
    expect(await cacheUrls(tab, next.version)).not.toContain('/offline-manifest.json');

    state.fail = null;
    await tab.getByRole('button', { name: 'Retry download' }).click();
    await expect(status(tab)).toContainText('Update ready');
    const old = await context.newPage();
    const oldResponse = await old.goto(origin + '/');
    expect(await oldResponse.text()).not.toContain('test-next-release');
    // Close all clients before starting a new editor visit.
    await old.close();
    await tab.close();
    // The browser needs a moment to retire the old release once its last tab is gone, and a tab
    // opened before then keeps it, so each try is a visit of its own.
    await expect
        .poll(async () => {
            const visit = await context.newPage();
            const response = await visit.goto(origin + '/');
            const text = await response.text();
            await visit.close();
            return text.includes('test-next-release');
        })
        .toBe(true);
});
