import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const dist = new URL('../../dist/', import.meta.url);
const types = {
    html: 'text/html',
    js: 'text/javascript',
    css: 'text/css',
    json: 'application/json',
    svg: 'image/svg+xml',
    woff2: 'font/woff2',
};
let server, origin;

test.beforeAll(async () => {
    server = createServer(async (request, response) => {
        const path = new URL(request.url, 'http://localhost').pathname.slice(1);
        const file = path === '' || path.endsWith('/') ? path + 'index.html' : path;
        try {
            const bytes = await readFile(new URL(file, dist));
            response.writeHead(200, {
                'Content-Type': types[file.split('.').at(-1)] ?? 'application/octet-stream',
            });
            response.end(bytes);
        } catch {
            response.writeHead(404);
            response.end();
        }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
});

test.afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
});

const toolbar = (page) => page.getByRole('toolbar');
const active = (page) => page.locator('.application-tab.is-foreground');
const editor = (page) => active(page).locator('.tiptap.ProseMirror').first();

test.describe('phone', () => {
    test.use({ hasTouch: true });

    test('primary draft actions fit, and the saved draft can be exported and reopened', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'This test uses Android-style touch emulation.');
        await page.setViewportSize({ width: 360, height: 800 });
        await page.goto(origin);
        await page.getByRole('button', { name: /^Simple Each chapter/ }).tap();

        const top = toolbar(page);
        const rowTop = (await top.boundingBox()).y;
        for (const name of [/^Drafts: show sidebar$/, /^New draft$/, /^Import$/, /^More$/]) {
            const action = top.getByRole('button', { name });
            await expect(action).toBeVisible();
            const { x, y, width, height } = await action.boundingBox();
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x + width).toBeLessThanOrEqual(360);
            expect(width).toBeGreaterThanOrEqual(44);
            expect(height).toBeGreaterThanOrEqual(44);
            expect(y - rowTop).toBeLessThan(8);
        }

        await top.getByRole('button', { name: 'New draft' }).tap();
        const panes = active(page).getByRole('tablist', { name: 'Editor panels' });
        await expect(panes.getByRole('tab', { name: 'Write & preview' })).toHaveAttribute(
            'aria-selected',
            'true'
        );
        await panes.getByRole('tab', { name: 'Chapters' }).tap();
        await expect(panes.getByRole('tab', { name: 'Chapters' })).toHaveAttribute(
            'aria-selected',
            'true'
        );
        await panes.getByRole('tab', { name: 'Write & preview' }).tap();

        await editor(page).tap();
        await page.keyboard.type('Touch draft proof');
        await expect(top.getByRole('status')).toHaveText('Saved on this device');
        // Intentionally do not retap. First autosave must not blur the live editor.
        await expect(editor(page)).toBeFocused();
        await page.keyboard.type(' still writing');
        await expect(editor(page)).toContainText('Touch draft proof still writing');
        await expect(top.getByRole('status')).toHaveText('Saved on this device');

        await active(page).getByRole('button', { name: 'Export', exact: true }).tap();
        const actions = active(page).getByRole('region', { name: 'Export options' });
        await expect(actions).toBeFocused();
        for (const name of ['Copy HTML', 'Copy Workskin CSS']) {
            const copy = actions.getByRole('button', { name, exact: true });
            await expect(copy).toBeInViewport();
            const bounds = await copy.boundingBox();
            const nav = await panes.boundingBox();
            expect(bounds.height).toBeGreaterThanOrEqual(44);
            expect(bounds.y + bounds.height).toBeLessThanOrEqual(nav.y + 1);
        }

        await top.getByRole('button', { name: 'More' }).tap();
        const tools = page.getByRole('region', { name: 'More draft actions' });
        await expect(tools.getByRole('button', { name: 'Download draft file' })).toBeEnabled();
        await expect(tools.getByRole('button', { name: 'Version history' })).toBeEnabled();
        await tools.getByRole('radio', { name: 'nodes' }).tap();
        await expect(panes.getByRole('tab', { name: 'Graph' })).toBeVisible();
        await top.getByRole('button', { name: 'More' }).tap();
        await tools.getByRole('radio', { name: 'simple' }).tap();

        // Close the remaining example and the saved test draft, then reopen from the local library.
        const openDrafts = top.getByRole('tablist', { name: 'Open drafts' });
        await openDrafts.getByRole('button', { name: /^close tab "Welcome/ }).tap();
        await openDrafts.getByRole('button', { name: 'close tab "Untitled"' }).tap();
        await expect(page.getByRole('heading', { name: 'No draft open' })).toBeVisible();
        await page.getByRole('button', { name: 'Open saved drafts' }).tap();
        const library = page.getByRole('group', { name: 'Local Documents' });
        await library.getByRole('button', { name: /Untitled/ }).tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        const opening = page.waitForEvent('filechooser');
        await top.getByRole('button', { name: 'Import', exact: true }).tap();
        const example = await readFile(
            new URL('../../assets/examples/default.toml', import.meta.url)
        );
        await (
            await opening
        ).setFiles({
            name: 'test-example.toml',
            mimeType: 'application/toml',
            buffer: example,
        });
        await expect(openDrafts.getByRole('tab', { name: 'Welcome to fanf.ink' })).toHaveAttribute(
            'aria-selected',
            'true'
        );
    });
});

test('desktop: editing, import and recovery controls remain in the toolbar', async ({ page }) => {
    await page.goto(origin);
    await page.getByRole('button', { name: /^Simple Each chapter/ }).click();
    const top = toolbar(page);
    for (const name of ['new', 'load', 'download', 'history', 'help', 'undo', 'redo']) {
        await expect(top.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(top.getByRole('radiogroup', { name: 'Editor view' })).toBeVisible();
    await expect(top.getByRole('button', { name: 'More', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
});
