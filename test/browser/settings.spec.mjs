import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';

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

async function openEditor(page) {
    await page.goto(origin + '/?example=default.toml');
    await page.getByRole('button', { name: /^Simple Each chapter/ }).click();
}

const settings = (page) => page.locator('.application-sidebar details.i-settings');
const legal = (page) => page.getByRole('navigation', { name: 'Legal' });

test('Settings precedes Examples and its legal links leave the open draft untouched', async ({
    page,
}) => {
    await openEditor(page);
    const sidebar = page.locator('.application-sidebar');
    const tools = settings(page).getByRole('list', { name: 'Editor tools' });
    await expect(tools.getByText('Offline editor')).toBeVisible();
    await expect(settings(page).getByRole('group', { name: 'Backups' })).toBeVisible();

    const summary = settings(page).locator('summary').first();
    await expect(summary).toHaveText('Settings');
    await expect(summary.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(legal(page)).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(legal(page)).toBeVisible();
    expect(
        await sidebar.evaluate((element) => {
            const settings = element.querySelector('.i-settings');
            const examples = element.querySelector('.i-examples');
            const legal = settings.querySelector('nav[aria-label="Legal"]');
            return (
                (settings.compareDocumentPosition(examples) & Node.DOCUMENT_POSITION_FOLLOWING) !==
                    0 && settings.lastElementChild === legal
            );
        })
    ).toBe(true);

    const editor = page.locator('.tiptap.ProseMirror').first();
    await editor.click();
    await editor.press('End');
    await editor.pressSequentially(' policy reader draft');
    const capture = page.waitForEvent('popup');
    const privacyLink = legal(page).getByRole('link', { name: 'Privacy Policy' });
    await expect(privacyLink).toHaveAttribute('rel', 'noopener noreferrer');
    await privacyLink.click();
    const privacy = await capture;
    await expect(privacy).toHaveURL(origin + '/privacy/');
    await expect(privacy.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
    await expect(privacy.getByText(/Cloudflare traffic logs for 30 days/)).toBeVisible();
    expect(await privacy.evaluate(() => window.opener === null)).toBe(true);
    await privacy.close();
    await expect(page).toHaveURL(origin + '/?example=default.toml');
    await expect(editor).toContainText('policy reader draft');
    await expect(legal(page).getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
        'href',
        '/terms/'
    );
});

test('Settings and both static policies fit a phone and disclose the approved details', async ({
    page,
    request,
}) => {
    const width = 390;
    await page.setViewportSize({ width, height: 844 });
    await openEditor(page);
    await page.getByRole('button', { name: 'More draft actions' }).click();
    await page
        .getByRole('dialog', { name: 'More draft actions' })
        .getByRole('button', { name: 'Draft library' })
        .click();
    await expect(settings(page)).toBeVisible();
    for (const link of await legal(page).getByRole('link').all()) {
        await link.scrollIntoViewIfNeeded();
        const bounds = await link.boundingBox();
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    }

    for (const [path, title] of [
        ['privacy', 'Privacy Policy'],
        ['terms', 'Terms of Service'],
    ]) {
        const response = await request.get(origin + '/' + path + '/');
        expect(response.status()).toBe(200);
        expect(response.headers()['content-type']).toContain('text/html');
        await page.goto(origin + '/' + path + '/');
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await expect(page.getByText('December 18, 2026')).toBeVisible();
        await expect(page.getByText(/Vineyard Labs operates fanf\.ink/)).toBeVisible();
        await expect(page.getByRole('link', { name: 'support@vineyard.science' })).toHaveAttribute(
            'href',
            'mailto:support@vineyard.science'
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
            width
        );
    }
});
