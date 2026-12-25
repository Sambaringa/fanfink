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
    await page.getByRole('button', { name: /^Page Write on/ }).click();
}

const sidebar = (page) => page.getByRole('complementary', { name: 'Works and settings' });
const labels = ['Templates', 'Backup and sync', 'Help and about'];
const entry = (page, title) =>
    sidebar(page).getByRole('navigation', { name: 'More' }).getByRole('button', { name: title });
/** What an entry opens in place of the works. */
const panel = (page, title) => sidebar(page).getByRole('group', { name: title, exact: true });
const works = (page) => sidebar(page).getByRole('list', { name: 'Works in this browser' });
const back = (page) => sidebar(page).getByRole('button', { name: /^Back to works/ });
const legal = (page) => panel(page, 'Help and about').getByRole('navigation', { name: 'Legal' });

async function assertDefaultSidebar(page) {
    await expect(sidebar(page).getByRole('heading', { name: 'fanf.ink', level: 1 })).toBeVisible();
    await expect(sidebar(page).getByText('preprocessor')).toBeVisible();
    await expect(sidebar(page).getByText(/^rev\. /)).toBeVisible();
    await expect(
        sidebar(page).getByRole('heading', { name: 'Works', exact: true, level: 2 })
    ).toBeVisible();
    await expect(works(page)).toBeVisible();
    await expect(
        sidebar(page).getByRole('navigation', { name: 'More' }).getByRole('button')
    ).toHaveText(labels);
    for (const label of labels) {
        await expect(entry(page, label)).toHaveAttribute('aria-expanded', 'false');
        await expect(panel(page, label)).toHaveCount(0);
    }
}

test('the sidebar lists works, with templates and backups opening in their place', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await openEditor(page);
    await assertDefaultSidebar(page);

    const editor = page.locator('.tiptap.ProseMirror').first();
    await editor.click();
    await editor.press('End');
    await editor.pressSequentially(' sidebar library check');
    const saved = works(page).getByRole('button', { name: 'Welcome to fanf.ink', exact: true });
    await expect(saved).toHaveAttribute('title', 'Edited today');
    // The work on screen folds its chapters away.
    const chapters = works(page).getByRole('list', { name: 'Chapters' });
    await expect(chapters).toBeVisible();
    await saved.click();
    await expect(chapters).toBeHidden();
    await saved.click();
    await expect(chapters).toBeVisible();
    await expect(editor).toContainText('sidebar library check');

    // A panel takes the works' place, and the keyboard goes there and back.
    await entry(page, 'Templates').focus();
    await page.keyboard.press('Enter');
    await expect(back(page)).toBeFocused();
    await expect(works(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(entry(page, 'Templates')).toBeFocused();
    await expect(works(page)).toBeVisible();
    await page.keyboard.press('Space');
    const example = panel(page, 'Templates').getByRole('group', {
        name: 'Text messages',
        exact: true,
    });
    await example.getByRole('button', { name: 'open', exact: true }).click();
    await expect(page.getByRole('tab', { name: /Text messages/ })).toBeVisible();

    const tools = panel(page, 'Backup and sync');
    await entry(page, 'Backup and sync').click();
    await expect(panel(page, 'Templates')).toHaveCount(0);
    const capture = page.waitForEvent('download');
    await tools.getByRole('button', { name: 'Download work file' }).click();
    const work = await capture;
    expect(work.suggestedFilename()).toMatch(/\.toml$/);
    const chooseWork = page.waitForEvent('filechooser');
    await tools.getByRole('button', { name: 'Import a file' }).click();
    await (await chooseWork).setFiles(await work.path());
    await expect(page.getByRole('tab', { name: /Text messages/ })).toBeVisible();

    await tools.getByRole('button', { name: 'Create shareable URL', exact: true }).click();
    const share = page.getByRole('dialog', { name: 'Create shareable URL' });
    const hosted = 'https://example.test/saved-work.toml';
    await share.getByRole('textbox', { name: 'Uploaded work URL' }).fill(hosted);
    const generated = await share
        .getByRole('textbox', { name: 'Shareable URL', exact: true })
        .inputValue();
    expect(new URL(generated).searchParams.get('open-url')).toBe(hosted);
    await page.keyboard.press('Escape');
    await expect(share).toBeHidden();

    const backups = tools.getByRole('group', { name: 'Backups' });
    const captureBackup = page.waitForEvent('download');
    await backups.getByRole('button', { name: 'Download backup', exact: true }).click();
    const backup = await captureBackup;
    expect(backup.suggestedFilename()).toMatch(/^eo3-backup-.+\.json$/);
    const chooseBackup = page.waitForEvent('filechooser');
    await backups.getByRole('button', { name: /^Import backup/ }).click();
    await (await chooseBackup).setFiles(await backup.path());
    await expect(backups.getByText(/nothing you have now is replaced or removed/)).toBeVisible();
    await backups.getByRole('button', { name: 'add copies', exact: true }).click();
    await expect(backups.getByText(/Added \d+ works? from the backup/)).toBeVisible();
});

test('Help and about keeps editor status, guides and legal links available without replacing the open work', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await openEditor(page);
    const info = panel(page, 'Help and about');
    await entry(page, 'Help and about').click();
    await expect(info.getByText('Offline editor', { exact: true })).toBeVisible();
    const help = info.getByRole('button', { name: 'Help and guides' });
    await help.click();
    const dialog = page.getByRole('dialog', { name: 'Help', exact: true });
    await expect(dialog.getByRole('navigation', { name: 'Guides' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(help).toBeFocused();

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

test('the sidebar panels, share popover and both policies fit a narrow phone', async ({
    page,
    request,
}) => {
    const width = 320;
    await page.setViewportSize({ width, height: 760 });
    await openEditor(page);
    const opener = page.getByRole('button', { name: 'Open Works and settings' });
    await opener.click();
    await assertDefaultSidebar(page);
    await expect(page.getByRole('button', { name: 'Close Works and settings' })).toHaveAttribute(
        'aria-expanded',
        'true'
    );
    for (const label of labels) {
        const bounds = await entry(page, label).boundingBox();
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        expect(bounds.height).toBeGreaterThanOrEqual(28);
    }
    await entry(page, 'Templates').click();
    await expect(
        panel(page, 'Templates').getByRole('button', { name: 'open', exact: true }).first()
    ).toBeVisible();
    await entry(page, 'Backup and sync').click();
    const tools = panel(page, 'Backup and sync');
    await expect(tools.getByRole('group', { name: 'Backups' })).toBeVisible();
    await tools.getByRole('button', { name: 'Create shareable URL', exact: true }).click();
    const share = page.getByRole('dialog', { name: 'Create shareable URL' });
    const result = share.getByRole('textbox', { name: 'Shareable URL', exact: true });
    await expect(result).toBeVisible();
    const field = await result.boundingBox();
    expect(field.x).toBeGreaterThanOrEqual(0);
    expect(field.x + field.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(share).toBeHidden();
    await entry(page, 'Help and about').click();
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
