import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { once } from 'node:events';

const dist = new URL('../../dist/', import.meta.url);
const assets = await readdir(new URL('assets/', dist));
const mockId = 'mock-client-id.apps.googleusercontent.com';
const js = await Promise.all(
    assets
        .filter((path) => path.endsWith('.js'))
        .map((path) => readFile(new URL('assets/' + path, dist), 'utf8'))
);
const configured = js.some((asset) => asset.includes(mockId));
const anyClient = js.some((asset) => /[a-z0-9-]+\.apps\.googleusercontent\.com/i.test(asset));
const scope = 'https://www.googleapis.com/auth/drive.file';

let server, origin;
test.beforeEach(async () => {
    server = createServer(async (request, response) => {
        const path = new URL(request.url, 'http://localhost').pathname;
        const file = path === '/' ? 'index.html' : path.slice(1);
        const type = {
            js: 'text/javascript',
            html: 'text/html',
            css: 'text/css',
            json: 'application/json',
            svg: 'image/svg+xml',
        }[file.split('.').at(-1)];
        try {
            const data = await readFile(new URL(file, dist));
            response.writeHead(200, {
                'Content-Type': type ?? 'application/octet-stream',
                'Cache-Control': 'no-store',
            });
            response.end(data);
        } catch {
            response.writeHead(404).end();
        }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
});

function fakeGoogle() {
    const records = new Map();
    let nextId = 0;
    let lostUploadResponse = false;
    const calls = [];
    return {
        records,
        calls,
        loseNextUpload() {
            lostUploadResponse = true;
        },
        async install(context, account = 'writer') {
            await context.route('https://accounts.google.com/gsi/client', async (route) => {
                calls.push('GIS');
                await route.fulfill({
                    contentType: 'text/javascript',
                    body: `window.google = { accounts: { oauth2: { initTokenClient: (config) => ({
                        requestAccessToken() {
                            if (config.scope !== "${scope}" || config.client_id !== "${mockId}" || config.include_granted_scopes !== false) throw Error("Wrong OAuth config");
                            config.callback({access_token: "${account}-fake-token", expires_in: "3600", scope: "${scope}"});
                        }
                    }) } } };`,
                });
            });
            await context.route('https://www.googleapis.com/**', async (route) => {
                const req = route.request();
                const url = new URL(req.url());
                const cors = {
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Headers': 'authorization,content-type',
                    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
                };
                const json = (body, status = 200) =>
                    route.fulfill({ json: body, status, headers: cors });
                if (req.method() === 'OPTIONS')
                    return route.fulfill({ status: 204, headers: cors });
                calls.push(req.method() + ' ' + url.pathname);
                if (req.headers().authorization !== 'Bearer ' + account + '-fake-token')
                    return json({ error: 'not authorized' }, 401);
                if (url.pathname.endsWith('/about'))
                    return json({
                        user: { permissionId: account, emailAddress: account + '@example.test' },
                    });
                if (url.pathname.endsWith('/generateIds')) return json({ ids: ['id-' + ++nextId] });
                if (req.method() === 'POST') {
                    const body = req.postData();
                    const multipart = url.pathname.startsWith('/upload');
                    const chunks = multipart ? body.split('\r\n\r\n') : [];
                    const metadata = JSON.parse(multipart ? chunks[1].split('\r\n')[0] : body);
                    const source = multipart ? chunks[2].split('\r\n')[0] : '';
                    if (records.has(metadata.id)) return json({ error: 'duplicate id' }, 409);
                    const now = new Date(Date.UTC(2026, 11, 18, 8, 0, nextId)).toISOString();
                    const file = {
                        ...metadata,
                        createdTime: now,
                        size: String(source.length),
                        owner: account,
                    };
                    records.set(metadata.id, { file, source });
                    if (multipart && lostUploadResponse) {
                        lostUploadResponse = false;
                        return route.abort('connectionreset');
                    }
                    return json(file);
                }
                if (url.pathname.endsWith('/files')) {
                    const folderQuery = url.searchParams.get('q').includes('-folder');
                    return json({
                        files: [...records.values()]
                            .map(({ file }) => file)
                            .filter(
                                (file) =>
                                    file.owner === account &&
                                    file.appProperties.fanfink.endsWith('-folder') === folderQuery
                            ),
                    });
                }
                const match = records.get(url.pathname.split('/').at(-1));
                if (!match || match.file.owner !== account) return json({}, 404);
                if (url.searchParams.get('alt') === 'media')
                    return route.fulfill({
                        body: match.source,
                        headers: cors,
                        contentType: 'application/json',
                    });
                return json(match.file);
            });
        },
    };
}

const panel = (page) => page.getByRole('group', { name: 'Google Drive sync' });
const editor = (page) => page.locator('.tiptap.ProseMirror').first();

async function openEditor(page, query = '') {
    await page.goto(origin + '/' + query);
    const simple = page.getByRole('button', { name: /^Simple Each chapter/ });
    await simple.click();
}

async function connect(page) {
    await panel(page).locator('summary').click();
    await panel(page).getByRole('button', { name: 'Connect Drive' }).click();
    await expect(panel(page)).toContainText('writer@example.test');
}

async function typeAndSave(page, value) {
    await editor(page).click();
    await editor(page).press('End');
    await editor(page).pressSequentially(' ' + value);
    await expect
        .poll(() =>
            page.evaluate(async (text) => {
                const db = await new Promise((resolve, reject) => {
                    const req = indexedDB.open('eo3_data');
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                });
                try {
                    return await new Promise((resolve) => {
                        const req = db.transaction('documents').objectStore('documents').getAll();
                        req.onsuccess = () =>
                            resolve(req.result.some((row) => row.data.includes(text)));
                    });
                } finally {
                    db.close();
                }
            }, value)
        )
        .toBe(true);
}

async function upload(page) {
    const id = await panel(page)
        .getByLabel('Saved work to upload')
        .locator('option')
        .nth(1)
        .getAttribute('value');
    await panel(page).getByLabel('Saved work to upload').selectOption(id);
    await panel(page).getByRole('button', { name: 'Sync now' }).click();
    await panel(page).getByRole('button', { name: 'Upload saved version' }).click();
}

async function pull(page, index = 1, copy = false) {
    await expect(panel(page).getByLabel('Drive versions')).toBeEnabled();
    const id = await panel(page)
        .getByLabel('Drive versions')
        .locator('option')
        .nth(index)
        .getAttribute('value');
    await panel(page).getByLabel('Drive versions').selectOption(id);
    await panel(page)
        .getByRole('button', { name: copy ? 'Save as local copy' : 'Get from Drive' })
        .click();
}

test('no Drive script/API runs just from opening the editor', async ({ browser }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const google = fakeGoogle();
    await google.install(context);
    const page = await context.newPage();
    await openEditor(page, '?example=default.toml');
    await expect(editor(page)).toBeVisible();
    expect(google.calls).toEqual([]);
    if (!anyClient) await expect(panel(page)).toHaveCount(0);
    await context.close();
});

test('selected work syncs across two browser profiles and concurrent edits survive', async ({
    browser,
}) => {
    test.skip(
        !configured,
        'Build using VITE_GOOGLE_DRIVE_CLIENT_ID=mock-client-id.apps.googleusercontent.com'
    );
    const a = await browser.newContext({ serviceWorkers: 'block' });
    const b = await browser.newContext({ serviceWorkers: 'block' });
    const google = fakeGoogle();
    await google.install(a);
    await google.install(b);

    const pageA = await a.newPage();
    await openEditor(pageA, '?example=default.toml');
    await typeAndSave(pageA, 'base draft');
    await connect(pageA);
    expect(google.records.size).toBe(0);

    google.loseNextUpload();
    await upload(pageA);
    await expect(panel(pageA).getByRole('status')).toContainText('Could not reach Google Drive');
    await upload(pageA);
    await expect(panel(pageA).getByRole('status')).toContainText('already on Drive');
    expect(google.records.size).toBe(2);

    const pageB = await b.newPage();
    await openEditor(pageB);
    await connect(pageB);
    await pull(pageB);
    await expect(editor(pageB)).toContainText('base draft');

    await typeAndSave(pageA, 'sequential update');
    await upload(pageA);
    await expect(panel(pageA).getByRole('status')).toContainText('uploaded to Drive');
    await panel(pageB).getByRole('button', { name: 'Refresh versions' }).click();
    await pull(pageB);
    await expect(panel(pageB).getByRole('status')).toContainText('Close this draft');
    await expect(editor(pageB)).not.toContainText('sequential update');
    await pageB.locator('.i-tab.is-active .i-close').click();
    await expect(pageB.locator('.tiptap.ProseMirror').filter({ hasText: 'base draft' })).toHaveCount(0);
    await pull(pageB);
    await expect(panel(pageB).getByRole('status')).toContainText('Updated the closed draft');
    await pageB
        .getByRole('group', { name: 'Local Documents' })
        .locator('.i-file .i-button')
        .first()
        .click();
    await expect(editor(pageB)).toContainText('sequential update');

    await a.setOffline(true);
    await b.setOffline(true);
    await typeAndSave(pageA, 'writing from A');
    await typeAndSave(pageB, 'writing from B');
    await a.setOffline(false);
    await b.setOffline(false);
    await upload(pageA);
    await expect(panel(pageA).getByRole('status')).toContainText('uploaded to Drive');
    await upload(pageB);
    await expect(panel(pageB).getByRole('status')).toContainText('Both edits are preserved');
    expect(google.records.size).toBe(5);
    expect(
        [...google.records.values()].some(({ source }) => source.includes('writing from A'))
    ).toBe(true);
    expect(
        [...google.records.values()].some(({ source }) => source.includes('writing from B'))
    ).toBe(true);

    // Trying to update B with A's divergent version does not overwrite B; import a copy instead.
    await pull(pageB, 2);
    await expect(panel(pageB).getByRole('status')).toContainText('Save as local copy');
    await expect(editor(pageB)).toContainText('writing from B');
    await pull(pageB, 2, true);
    await expect(panel(pageB).getByRole('status')).toContainText('separate local copy');
    await expect(
        pageB.locator('.tiptap.ProseMirror').filter({ hasText: 'writing from A' })
    ).toHaveCount(1);
    await expect(
        pageB.locator('.tiptap.ProseMirror').filter({ hasText: 'writing from B' })
    ).toHaveCount(1);

    await panel(pageB).getByRole('button', { name: 'Disconnect' }).click();
    await expect(panel(pageB)).not.toContainText('writer@example.test');
    const persisted = await pageB.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    expect(persisted).not.toContain('fake-token');
    await Promise.all([a.close(), b.close()]);
});
