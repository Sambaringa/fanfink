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
    let retryAfter = 0;
    const calls = [];
    return {
        records,
        calls,
        throttleNextWrite(seconds) {
            retryAfter = seconds;
        },
        async install(context, account = 'writer') {
            await context.route('https://accounts.google.com/gsi/client', async (route) => {
                calls.push('GIS');
                await route.fulfill({
                    contentType: 'text/javascript',
                    body: `window.google = { accounts: { oauth2: { initTokenClient: (config) => ({
                        requestAccessToken(options) {
                            if (config.scope !== "${scope}" || config.client_id !== "${mockId}" || config.include_granted_scopes !== false) throw Error("Wrong OAuth config");
                            (window.fanfMockLoginRequests ??= []).push({...options, activation: navigator.userActivation?.isActive ?? null});
                            if (window.fanfMockPopupError) return config.error_callback({type: window.fanfMockPopupError});
                            config.callback({access_token: (window.fanfMockAccount || "${account}") + "-fake-token", expires_in: "3600", scope: "${scope}"});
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
                    'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
                    'Access-Control-Expose-Headers': 'Retry-After',
                };
                const json = (body, status = 200) =>
                    route.fulfill({ json: body, status, headers: cors });
                if (req.method() === 'OPTIONS')
                    return route.fulfill({ status: 204, headers: cors });
                const who = /^Bearer ([a-z]+)-fake-token$/.exec(
                    req.headers().authorization ?? ''
                )?.[1];
                calls.push(req.method() + ' ' + url.pathname + ' ' + who);
                if (!who) return json({ error: 'not authorized' }, 401);
                if (url.pathname.endsWith('/about'))
                    return json({
                        user: { permissionId: who, emailAddress: who + '@example.test' },
                    });
                if (url.pathname.endsWith('/generateIds')) return json({ ids: ['id-' + ++nextId] });
                if (req.method() === 'POST' || req.method() === 'PATCH') {
                    if (retryAfter && url.pathname.startsWith('/upload/')) {
                        const retry = retryAfter;
                        retryAfter = 0;
                        return route.fulfill({
                            status: 429,
                            json: { error: 'throttle' },
                            headers: { ...cors, 'Retry-After': String(retry) },
                        });
                    }
                    const body = req.postData();
                    const multipart = url.pathname.startsWith('/upload');
                    const chunks = multipart ? body.split('\r\n\r\n') : [];
                    const metadata = JSON.parse(multipart ? chunks[1].split('\r\n')[0] : body);
                    const source = multipart ? chunks[2].split('\r\n')[0] : '';
                    const updating = req.method() === 'PATCH';
                    const id = updating ? url.pathname.split('/').at(-1) : metadata.id;
                    const previous = records.get(id)?.file;
                    if (!updating && previous) return json({ error: 'duplicate id' }, 409);
                    if (
                        updating &&
                        (!previous ||
                            previous.owner !== who ||
                            previous.appProperties.device !== metadata.appProperties.device)
                    )
                        return json({ error: 'wrong device slot' }, 403);
                    const now = new Date(Date.UTC(2026, 11, 18, 8, 0, calls.length)).toISOString();
                    const file = {
                        ...previous,
                        ...metadata,
                        id,
                        appProperties: Object.fromEntries(
                            Object.entries({
                                ...previous?.appProperties,
                                ...metadata.appProperties,
                            }).filter(([, value]) => value !== null)
                        ),
                        createdTime: previous?.createdTime ?? now,
                        modifiedTime: now,
                        size: String(source.length),
                        owner: who,
                    };
                    records.set(id, { file, source });
                    return json(file);
                }
                if (url.pathname.endsWith('/files')) {
                    const filter = url.searchParams.get('q');
                    const tag = /key='fanfink' and value='([^']+)'/.exec(filter)?.[1];
                    return json({
                        files: [...records.values()]
                            .map(({ file }) => file)
                            .filter(
                                (file) => file.owner === who && file.appProperties.fanfink === tag
                            ),
                    });
                }
                const match = records.get(url.pathname.split('/').at(-1));
                if (!match || match.file.owner !== who) return json({}, 404);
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
    const simple = page.getByRole('button', { name: /^Page Write on/ });
    await simple.click();
}

/** Drive's controls are in the sidebar's Backup and sync panel, which takes the works' place. */
async function openDrive(page) {
    const entry = page.getByRole('button', { name: 'Backup and sync' });
    if ((await entry.getAttribute('aria-expanded')) === 'false') await entry.click();
}

async function connect(page) {
    await openDrive(page);
    await panel(page).locator('summary').click();
    await panel(page)
        .getByRole('button', { name: /^(Connect|Reconnect) Drive$/ })
        .click();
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

function setGroup(page, id, title) {
    return page.evaluate(
        ({ id, title }) => {
            const key = 'eo3:group-library';
            const items = JSON.parse(localStorage.getItem(key) || '[]').filter(
                (row) => row.id !== id
            );
            items.push({
                id,
                file: {
                    eo3: 'group',
                    version: 1,
                    title,
                    modules: [
                        {
                            plugin: 'source.text',
                            data: { language: 'html', contents: '<p>Group</p>' },
                        },
                    ],
                },
            });
            localStorage.setItem(key, JSON.stringify(items));
            window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }));
        },
        { id, title }
    );
}

const groupNames = (page) =>
    page.evaluate(() =>
        JSON.parse(localStorage.getItem('eo3:group-library') || '[]').map((row) => row.file.title)
    );
const autoStatus = (page) => panel(page).getByRole('status', { name: 'Automatic Drive sync' });
const cloudHas = (google, fragment) =>
    [...google.records.values()].some(({ source }) => source.includes(fragment));
/** Works saved in this browser, whether or not the sidebar is showing them. */
const localFile = (page) => page.locator('.works-list .work-row .i-open[title^="Edited"]');
async function openLocalFile(page) {
    await page.getByRole('button', { name: /^Back to works/ }).click();
    await localFile(page).first().click();
    await openDrive(page);
}

test('no Drive script/API runs just from opening the editor', async ({ browser }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const google = fakeGoogle();
    await google.install(context);
    const page = await context.newPage();
    await openEditor(page, '?example=default.toml');
    await expect(editor(page)).toBeVisible();
    expect(google.calls).toEqual([]);
    await openDrive(page);
    if (anyClient) {
        await expect(panel(page)).toBeVisible();
    } else {
        await expect(panel(page)).toHaveCount(0);
    }
    await context.close();
});

test('a reload offers one-click reconnect without persisting a token or pausing local saves', async ({
    browser,
}) => {
    test.skip(!configured, 'Requires the mock Google build.');
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const google = fakeGoogle();
    await google.install(context);
    const page = await context.newPage();
    await openEditor(page, '?example=default.toml');
    await typeAndSave(page, 'before reloading Drive');
    expect(google.calls).toEqual([]);
    await connect(page);
    await expect(autoStatus(page)).toContainText('Drive checked');
    const settings = () => page.evaluate(() => window.fanfMockLoginRequests ?? []);
    expect(await settings()).toEqual([{ prompt: 'select_account', activation: true }]);

    const beforeReload = google.calls.length;
    await page.evaluate(() => history.replaceState(null, '', '/'));
    await page.reload();
    const resumePreview = page.getByRole('button', { name: 'Show preview' });
    await expect(resumePreview.or(editor(page)).first()).toBeVisible();
    if (await resumePreview.isVisible()) await resumePreview.click();
    await expect(editor(page)).toContainText('before reloading Drive');
    await context.setOffline(true);
    await typeAndSave(page, 'saved offline without reconnecting');
    expect(google.calls).toHaveLength(beforeReload);
    expect(await settings()).toEqual([]);
    await openDrive(page);
    await expect(panel(page)).not.toContainText('Connected as');
    await context.setOffline(false);
    await panel(page).locator('summary').click();
    const reconnect = panel(page).getByRole('button', { name: 'Reconnect Drive' });
    await expect(reconnect).toBeEnabled();
    expect(google.calls.slice(beforeReload)).toEqual(['GIS']);
    await reconnect.click();
    await expect(panel(page)).toContainText('writer@example.test');
    expect(await settings()).toEqual([
        { prompt: '', login_hint: 'writer@example.test', activation: true },
    ]);
    await expect(editor(page)).toContainText('saved offline without reconnecting');
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
        'fake-token'
    );

    await panel(page).getByRole('button', { name: 'Disconnect' }).click();
    await page.evaluate(() => {
        window.fanfMockPopupError = 'popup_failed_to_open';
    });
    const callsBeforePopup = google.calls.length;
    await reconnect.click();
    await expect(panel(page).getByRole('status')).toContainText('blocked the Google sign-in popup');
    expect(google.calls).toHaveLength(callsBeforePopup);
    await page.evaluate(() => {
        delete window.fanfMockPopupError;
    });
    await panel(page).getByRole('button', { name: 'Choose account' }).click();
    await expect(panel(page)).toContainText('writer@example.test');
    expect((await settings()).at(-1)).toEqual({ prompt: 'select_account', activation: true });
    await context.close();
});

test('connecting automatically syncs saved work and settings across profiles; offline edits are preserved', async ({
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
    await pageA.clock.install();
    await openEditor(pageA, '?example=default.toml');
    await setGroup(pageA, 'shared', 'Shared settings base');
    await typeAndSave(pageA, 'initial saved draft');
    expect(google.records.size).toBe(0);
    await connect(pageA);
    await expect.poll(() => cloudHas(google, 'initial saved draft')).toBe(true);
    await expect.poll(() => cloudHas(google, 'Shared settings base')).toBe(true);
    await expect(autoStatus(pageA)).toContainText('Drive checked saved works and settings');
    expect(google.records.size).toBe(3);

    const writeCount = () =>
        google.calls.filter((call) => call.startsWith('PATCH /upload/')).length;
    const beforeBurst = writeCount();
    await typeAndSave(pageA, 'burst edit one');
    await typeAndSave(pageA, 'burst edit two');
    expect(writeCount()).toBe(beforeBurst);
    await pageA.clock.fastForward(31000);
    await expect.poll(() => cloudHas(google, 'burst edit two')).toBe(true);
    expect(writeCount()).toBe(beforeBurst + 1);
    expect(google.records.size).toBe(3);

    const pageB = await b.newPage();
    await pageB.clock.install();
    await openEditor(pageB);
    await setGroup(pageB, 'local', 'B preexisting group');
    await connect(pageB);
    await expect
        .poll(() => groupNames(pageB))
        .toEqual(expect.arrayContaining(['Shared settings base', 'B preexisting group']));
    await expect(localFile(pageB)).toHaveCount(1);
    await openLocalFile(pageB);
    await expect(editor(pageB)).toContainText('burst edit two');
    await expect.poll(() => cloudHas(google, 'B preexisting group')).toBe(true);
    await panel(pageA).getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect.poll(() => groupNames(pageA)).toContain('B preexisting group');

    await a.setOffline(true);
    await b.setOffline(true);
    await typeAndSave(pageA, 'writing from A');
    await typeAndSave(pageB, 'writing from B');
    await setGroup(pageA, 'shared', 'Settings edited offline on A');
    await setGroup(pageB, 'shared', 'Settings edited offline on B');
    await expect(autoStatus(pageB)).toContainText('Drive is offline');
    await a.setOffline(false);
    await pageA.clock.fastForward(31000);
    await expect.poll(() => cloudHas(google, 'writing from A')).toBe(true);
    await expect.poll(() => cloudHas(google, 'Settings edited offline on A')).toBe(true);
    await b.setOffline(false);
    await pageB.clock.fastForward(31000);
    await expect.poll(() => cloudHas(google, 'writing from B')).toBe(true);
    await expect
        .poll(() => groupNames(pageB))
        .toEqual(
            expect.arrayContaining([
                expect.stringContaining('Settings edited offline on A'),
                expect.stringContaining('Settings edited offline on B'),
                'B preexisting group',
            ])
        );
    await expect(autoStatus(pageB)).toContainText('Conflicting versions were kept separately');
    await expect(editor(pageB)).toContainText('writing from B');
    await expect(localFile(pageB)).toHaveCount(2);

    // Disconnect, then try to send this workspace to a different Google account.
    await panel(pageB).getByRole('button', { name: 'Disconnect' }).click();
    await pageB.evaluate(() => (window.fanfMockAccount = 'other'));
    await panel(pageB).getByRole('button', { name: 'Reconnect Drive' }).click();
    await expect(panel(pageB).getByRole('status')).toContainText('another Google account');
    expect(google.calls.filter((call) => call.endsWith(' other'))).toEqual([
        'GET /drive/v3/about other',
    ]);
    expect(
        await pageB.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
    ).not.toContain('fake-token');

    const fresh = await browser.newContext({ serviceWorkers: 'block' });
    await google.install(fresh);
    const pageC = await fresh.newPage();
    await openEditor(pageC);
    await connect(pageC);
    await expect(localFile(pageC)).toHaveCount(2);
    await expect
        .poll(() => groupNames(pageC))
        .toEqual(
            expect.arrayContaining([
                expect.stringContaining('Settings edited offline on A'),
                expect.stringContaining('Settings edited offline on B'),
            ])
        );
    await Promise.all([a.close(), b.close(), fresh.close()]);
});

test('same-browser tabs share one writer and honor Google Retry-After', async ({ browser }) => {
    test.skip(!configured, 'Requires the mock Google build.');
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const google = fakeGoogle();
    await google.install(context);
    const one = await context.newPage();
    await one.clock.install();
    await openEditor(one, '?example=default.toml');
    await typeAndSave(one, 'single writer base');
    await connect(one);
    await expect.poll(() => cloudHas(google, 'single writer base')).toBe(true);

    const two = await context.newPage();
    await two.clock.install();
    await two.goto(origin + '/');
    await connect(two);
    await expect(autoStatus(two)).toContainText('Drive checked');
    await typeAndSave(one, 'one cloud update for both tabs');
    await Promise.all(
        [one, two].map((page) =>
            panel(page).getByRole('button', { name: 'Sync now', exact: true }).click()
        )
    );
    const patchCount = () =>
        google.calls.filter((call) => call.startsWith('PATCH /upload/')).length;
    await expect.poll(() => cloudHas(google, 'one cloud update for both tabs')).toBe(true);
    await expect(autoStatus(two)).toContainText('Drive checked');
    expect(patchCount()).toBe(1);
    expect(google.records.size).toBe(2);
    await two.close();

    google.throttleNextWrite(70);
    await typeAndSave(one, 'retry after the requested time');
    await panel(one).getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect(autoStatus(one)).toContainText('sync will retry');
    expect(patchCount()).toBe(2);
    await one.clock.fastForward(35000);
    await expect(autoStatus(one)).toContainText('sync will retry');
    expect(patchCount()).toBe(2);
    expect(cloudHas(google, 'retry after the requested time')).toBe(false);
    await one.clock.fastForward(40000);
    await expect.poll(() => cloudHas(google, 'retry after the requested time')).toBe(true);
    expect(patchCount()).toBe(3);
    expect(google.records.size).toBe(2);
    await context.close();
});
