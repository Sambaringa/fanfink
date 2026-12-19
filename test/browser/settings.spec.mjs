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

const sidebar = (page) => page.getByRole('complementary', { name: 'Works and settings' });
const labels = ['Work Library', 'Example Templates', 'Import & Export', 'Info'];
const disclosure = (page, title) =>
    sidebar(page)
        .locator('details.i-sidebar-section')
        .filter({
            has: page.locator('summary.i-sidebar-summary').getByText(title, { exact: true }),
        });
const summary = (page, title) => disclosure(page, title).locator(':scope > summary');
const legal = (page) => disclosure(page, 'Info').getByRole('navigation', { name: 'Legal' });

async function assertDefaultSidebar(page) {
    await expect(sidebar(page).getByRole('heading', { name: 'fanf.ink', level: 1 })).toBeVisible();
    await expect(sidebar(page).getByRole('heading', { name: 'Works and settings' })).toHaveCount(0);
    const summaries = sidebar(page).locator('details.i-sidebar-section > summary');
    await expect(summaries).toHaveText(labels);
    const icons = await summaries
        .locator('svg[aria-hidden="true"] path')
        .evaluateAll((paths) => paths.map((path) => path.getAttribute('d')));
    expect(new Set(icons).size).toBe(4);
    await expect(
        disclosure(page, 'Work Library').getByRole('group', { name: 'Local works' })
    ).toBeVisible();
    for (const label of labels.slice(1)) {
        await expect(disclosure(page, label)).not.toHaveAttribute('open');
    }
}

test('sidebar disclosures place library, examples, import/export and info in task order', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await openEditor(page);
    await assertDefaultSidebar(page);

    const library = disclosure(page, 'Work Library');
    const editor = page.locator('.tiptap.ProseMirror').first();
    await editor.click();
    await editor.press('End');
    await editor.pressSequentially(' sidebar library check');
    const saved = library.getByRole('button', { name: /^Welcome to fanf\.ink/ });
    await expect(saved).toBeVisible();
    await saved.click();
    await expect(editor).toContainText('sidebar library check');

    // Both keys operate a disclosure natively; closing it keeps focus and skips hidden controls.
    const examplesHeading = summary(page, 'Example Templates');
    await summary(page, 'Work Library').focus();
    await page.keyboard.press('Space');
    await expect(library.getByRole('group', { name: 'Local works' })).toBeHidden();
    await page.keyboard.press('Tab');
    await expect(examplesHeading).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(examplesHeading).toBeFocused();
    const example = disclosure(page, 'Example Templates').getByRole('group', {
        name: 'Text messages',
        exact: true,
    });
    await example.getByRole('button', { name: 'open', exact: true }).click();
    await expect(page.getByRole('tab', { name: /Text messages/ })).toBeVisible();
    await expect(library).not.toHaveAttribute('open');

    const tools = disclosure(page, 'Import & Export');
    await summary(page, 'Import & Export').click();
    const capture = page.waitForEvent('download');
    await tools.getByRole('button', { name: 'Download work file' }).click();
    const work = await capture;
    expect(work.suggestedFilename()).toMatch(/\.toml$/);
    const chooseWork = page.waitForEvent('filechooser');
    await tools.getByRole('button', { name: 'Import a file' }).click();
    await (await chooseWork).setFiles(await work.path());
    await expect(page.getByRole('tab', { name: /Text messages/ })).toBeVisible();

    await tools.getByRole('button', { name: 'create shareable URL', exact: true }).click();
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
    await backups.getByRole('button', { name: 'download backup', exact: true }).click();
    const backup = await captureBackup;
    expect(backup.suggestedFilename()).toMatch(/^eo3-backup-.+\.json$/);
    const chooseBackup = page.waitForEvent('filechooser');
    await backups.getByRole('button', { name: /^import backup/i }).click();
    await (await chooseBackup).setFiles(await backup.path());
    await expect(backups.getByText(/nothing you have now is replaced or removed/)).toBeVisible();
    await backups.getByRole('button', { name: 'add copies', exact: true }).click();
    await expect(backups.getByText(/Added \d+ works? from the backup/)).toBeVisible();
});

test('Info keeps editor status, guides and legal links available without replacing the open work', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await openEditor(page);
    const info = disclosure(page, 'Info');
    await expect(info.getByText('Offline editor', { exact: true })).toBeHidden();
    await summary(page, 'Info').click();
    await expect(info.getByText('Offline editor', { exact: true })).toBeVisible();
    const help = info.getByRole('button', { name: 'help & guides' });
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

test('the four disclosures, share popover and both policies fit a narrow phone', async ({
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
        const heading = summary(page, label);
        const bounds = await heading.boundingBox();
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
    await summary(page, 'Example Templates').click();
    await expect(
        disclosure(page, 'Example Templates')
            .getByRole('button', { name: 'open', exact: true })
            .first()
    ).toBeVisible();
    await summary(page, 'Example Templates').click();
    await summary(page, 'Import & Export').click();
    const tools = disclosure(page, 'Import & Export');
    await expect(tools.getByRole('group', { name: 'Backups' })).toBeVisible();
    await tools.getByRole('button', { name: 'create shareable URL', exact: true }).click();
    const share = page.getByRole('dialog', { name: 'Create shareable URL' });
    const result = share.getByRole('textbox', { name: 'Shareable URL', exact: true });
    await expect(result).toBeVisible();
    const field = await result.boundingBox();
    expect(field.x).toBeGreaterThanOrEqual(0);
    expect(field.x + field.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(share).toBeHidden();
    await summary(page, 'Import & Export').click();
    await summary(page, 'Info').click();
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
