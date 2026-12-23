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

const sidebar = (page) => page.locator('.application-sidebar');
const documents = (page) => page.getByRole('group', { name: 'Local Documents' });
const settings = (page) => sidebar(page).locator('details.i-settings');
const legal = (page) => page.getByRole('navigation', { name: 'Legal' });
const examples = (page) =>
    page.getByRole('group', { name: 'Examples and Templates' });

test('documents and examples remain available alongside the new Settings section', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1536, height: 900 });
    await page.goto(origin + '/?example=default.toml');
    await page.getByRole('button', { name: /^Simple Each chapter/ }).click();

    const sidebar = page.locator('.i-sidebar.is-open .application-sidebar');

    await expect(sidebar.locator('h1.i-title')).toHaveText('fanf.ink');
    await expect(documents(page)).toBeVisible();
    await expect(settings(page)).toBeVisible();
    await expect(examples(page)).toBeVisible();

    const editor = page.locator('.tiptap.ProseMirror').first();
    await editor.click();
    await editor.press('End');
    await editor.pressSequentially(' sidebar library check');

    const saved = documents(page).getByRole('button', {
        name: /^Welcome to fanf\.ink/,
    });
    await expect(saved).toBeVisible();
    await saved.click();
    await expect(editor).toContainText('sidebar library check');

    // Settings is a native disclosure; its legal links are hidden when it is closed.
    const summary = settings(page).locator(':scope > summary');
    await expect(summary).toHaveText('Settings');
    await expect(summary.locator('svg')).toHaveAttribute('aria-hidden', 'true');

    await summary.focus();
    await page.keyboard.press('Space');
    await expect(legal(page)).toBeHidden();

    await page.keyboard.press('Enter');
    await expect(legal(page)).toBeVisible();

    // The new section order keeps documents first, settings second and examples last.
    expect(
        await sidebar(page).evaluate((element) => {
            const files = element.querySelector('.i-files');
            const settings = element.querySelector('.i-settings');
            const examples = element.querySelector('.i-examples');

            return Boolean(
                files &&
                    settings &&
                    examples &&
                    (files.compareDocumentPosition(settings) &
                        Node.DOCUMENT_POSITION_FOLLOWING) !==
                        0 &&
                    (settings.compareDocumentPosition(examples) &
                        Node.DOCUMENT_POSITION_FOLLOWING) !==
                        0
            );
        })
    ).toBe(true);

    const textMessages = examples(page).getByRole('group', {
        name: 'Text messages',
        exact: true,
    });
    await textMessages.getByRole('button', { name: 'open', exact: true }).click();
    await expect(page.getByRole('tab', { name: /Text messages/ })).toBeVisible();
});

test('work export, library backup, share URL and help remain functional', async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await openEditor(page);

    const editor = page.locator('.tiptap.ProseMirror').first();
    await editor.click();
    await editor.press('End');
    await editor.pressSequentially(' settings workflow check');

    const saved = documents(page).getByRole('button', {
        name: /^Welcome to fanf\.ink/,
    });
    await expect(saved).toBeVisible();

    // Export a single work from its document actions.
    const fileRow = documents(page)
        .locator('.i-file')
        .filter({ hasText: 'Welcome to fanf.ink' })
        .first();

    const workDownload = page.waitForEvent('download');
    await fileRow.getByRole('button', { name: 'File options' }).click();
    await page.getByRole('button', { name: 'save', exact: true }).click();

    const work = await workDownload;
    expect(work.suggestedFilename()).toMatch(/\.toml$/);

    const backupGroup = settings(page).getByRole('group', { name: 'Backups' });
    await expect(backupGroup).toBeVisible();

    // Download and restore the library as copies.
    const backupDownload = page.waitForEvent('download');
    await backupGroup.getByRole('button', { name: 'download backup', exact: true }).click();

    const backup = await backupDownload;
    expect(backup.suggestedFilename()).toMatch(/^eo3-backup-.+\.json$/);

    const chooseBackup = page.waitForEvent('filechooser');
    await backupGroup.getByRole('button', { name: /^import backup/i }).click();
    await (await chooseBackup).setFiles(await backup.path());

    await expect(
        backupGroup.getByText(/nothing you have now is replaced or removed/)
    ).toBeVisible();

    await backupGroup.getByRole('button', { name: 'add copies', exact: true }).click();
    await expect(backupGroup.getByRole('status')).toContainText(
        /Added \d+ works? from the backup as copies/
    );

    // The share dialog and both text fields must have accessible names.
    const tools = settings(page).getByRole('list', { name: 'Editor tools' });
    await tools.getByRole('button', { name: 'create shareable URL', exact: true }).click();

    const share = page.getByRole('dialog', { name: 'Create Shareable URL' });
    const hosted = 'https://example.test/saved-work.toml';

    await share.getByRole('textbox', { name: 'Uploaded work URL' }).fill(hosted);

    const generated = await share
        .getByRole('textbox', { name: 'Shareable URL', exact: true })
        .inputValue();

    expect(new URL(generated).searchParams.get('open-url')).toBe(hosted);

    await page.keyboard.press('Escape');
    await expect(share).toBeHidden();

    // Help remains available from the Settings tools.
    const help = tools.getByRole('button', { name: 'help & guides' });
    await help.click();

    const dialog = page.getByRole('dialog', { name: 'Help', exact: true });
    await expect(dialog.getByRole('navigation', { name: 'Guides' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
});

test('Settings and both static policies fit a phone without replacing the open work', async ({
    page,
    request,
}) => {
    const width = 390;
    await page.setViewportSize({ width, height: 844 });
    await openEditor(page);

    await page.getByRole('toolbar').getByRole('button', { name: 'Show sidebar', exact: true }).click();
    await expect(settings(page)).toBeVisible();

    for (const link of await legal(page).getByRole('link').all()) {
        await link.scrollIntoViewIfNeeded();
        const bounds = await link.boundingBox();
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    }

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
