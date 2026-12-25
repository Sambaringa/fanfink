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

const nodes = (page, text) => page.locator('.react-flow__node-module', { hasText: text });
const place = (locator) => locator.evaluate((node) => node.style.transform);
/** A point on a node's header, away from its ports and buttons. */
const header = async (locator) => {
    const box = await locator.boundingBox();
    return [box.x + box.width * 0.4, box.y + 8];
};
const undo = (page) => page.getByRole('button', { name: 'Undo', exact: true });

async function openGraph(page) {
    await page.goto(origin + '/?example=default.toml');
    await page.getByRole('button', { name: /^Nodes Wire/ }).click();
    await expect(nodes(page, 'Chapter text')).toBeVisible();
}

async function drag(page, [x, y], dx, dy) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
}

test('graph: right-click acts on a node, and examining it leaves the preview on it', async ({
    page,
}) => {
    await openGraph(page);
    const text = nodes(page, 'Chapter text').first();
    await page.mouse.click(...(await header(text)), { button: 'right' });
    await page.getByRole('menuitem', { name: 'Examine output' }).click();
    const examining = page.getByRole('group', { name: 'Examining one node' });
    await expect(examining).toContainText('1. Chapter text');
    await expect(text.getByRole('button', { name: /^Stop examining/ })).toBeVisible();

    // clicking another node selects it without changing what the preview shows
    await page.mouse.click(...(await header(nodes(page, 'All chapters'))));
    await expect(nodes(page, 'All chapters')).toHaveClass(/selected/);
    await expect(examining).toContainText('1. Chapter text');
    await text.getByRole('button', { name: /^Stop examining/ }).click();
    await expect(examining).toHaveCount(0);

    // the same menu, from the node's row in the list
    await page.locator('.module-item .i-header .i-index').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(nodes(page, 'Chapter text')).toHaveCount(2);
    await expect(nodes(page, 'Chapter text').last()).toHaveClass(/selected/);
    await undo(page).click();
    await expect(nodes(page, 'Chapter text')).toHaveCount(1);
});

test('graph: several nodes move, group and duplicate together, each in one undo step', async ({
    page,
}) => {
    await openGraph(page);
    const text = nodes(page, 'Chapter text').first();
    const styles = nodes(page, 'All chapters').first();
    const before = [await place(text), await place(styles)];

    await page.mouse.click(...(await header(text)));
    await page.keyboard.down('Shift');
    await page.mouse.click(...(await header(styles)));
    await page.keyboard.up('Shift');
    await expect(page.locator('.i-bar')).toContainText('2 selected');
    await drag(page, await header(text), -40, 30);
    await expect.poll(() => place(text)).not.toBe(before[0]);
    await expect.poll(() => place(styles)).not.toBe(before[1]);
    await undo(page).click();
    await expect.poll(() => place(text)).toBe(before[0]);
    await expect.poll(() => place(styles)).toBe(before[1]);

    await page.mouse.click(...(await header(text)));
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+g');
    await page.getByRole('textbox', { name: 'Group name' }).fill('My set');
    await page.keyboard.press('Enter');
    const cards = page.locator('.react-flow__node-groupCard');
    await expect(cards).toHaveCount(1);
    await page.keyboard.press('Control+d');
    await expect(cards).toHaveCount(2);
    await page.keyboard.press('Delete');
    await expect(cards).toHaveCount(1);

    // an expanded group moves by its header
    await page.mouse.dblclick(...(await header(cards)));
    const frame = page.locator('.react-flow__node-groupFrame');
    await expect(frame).toBeVisible();
    await page.waitForTimeout(700); // the view fits itself to the expanded group
    const inside = await place(text);
    const bar = await page.locator('.i-group-header').boundingBox();
    await drag(page, [bar.x + bar.width / 2, bar.y + bar.height / 2], 50, 40);
    await expect.poll(() => place(text)).not.toBe(inside);
});

test('graph: a connection can be dropped anywhere on a node, and removed', async ({ page }) => {
    await openGraph(page);
    const edges = page.locator('.react-flow__edge');
    await expect(edges).toHaveCount(2);
    await page.mouse.click(...(await header(nodes(page, 'Chapter text'))));
    await page.keyboard.press('Control+d');
    const copy = nodes(page, 'Chapter text').last();
    await expect(nodes(page, 'Chapter text')).toHaveCount(2);
    await page.waitForTimeout(400); // the new node settles
    const port = await copy.locator('.react-flow__handle.source').boundingBox();
    const output = await page.locator('.react-flow__node-modOutput').boundingBox();
    const start = [port.x + port.width / 2, port.y + port.height / 2];
    await drag(
        page,
        start,
        output.x + output.width / 2 - start[0],
        output.y + output.height / 2 - start[1]
    );
    await expect(edges).toHaveCount(3);

    const middle = await edges
        .last()
        .locator('.react-flow__edge-interaction')
        .evaluate((path) => {
            const point = path
                .getPointAtLength(path.getTotalLength() / 2)
                .matrixTransform(path.getScreenCTM());
            return [point.x, point.y];
        });
    await page.mouse.click(...middle, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Remove connection' }).click();
    await expect(edges).toHaveCount(2);
});

test('graph: double-click opens a node’s editor; keys in an editor stay there', async ({
    page,
}) => {
    await openGraph(page);
    await page.mouse.dblclick(...(await header(nodes(page, 'All chapters'))));
    await expect(page.locator('.module-item').nth(1).locator('.cm-content')).toBeFocused();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect(nodes(page, /Chapter text|All chapters/)).toHaveCount(2);
});
