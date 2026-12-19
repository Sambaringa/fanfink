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

const toolbar = (page) => page.locator('.application-frame > .i-toolbar');
const active = (page) => page.locator('.application-tab.is-foreground');
const editor = (page) => active(page).locator('.i-post-preview .tiptap.ProseMirror').first();

async function creationInHeader(dialog, kind) {
    const button = dialog.getByRole('button', { name: '+ New ' + kind, exact: true });
    await expect(button).toHaveText('+ New');
    expect(await button.evaluate((node) => node.offsetHeight)).toBe(34);
    await expect(dialog.getByText('+ New', { exact: true })).toHaveCount(1);
    expect(
        await button.evaluate((node) => {
            const header = node.closest('.i-popup-heading');
            const heading = header?.querySelector('h2');
            if (!heading) return false;
            return (
                node.offsetLeft > heading.offsetLeft &&
                Math.abs(
                    node.offsetTop +
                        node.offsetHeight / 2 -
                        heading.offsetTop -
                        heading.offsetHeight / 2
                ) <= 1
            );
        })
    ).toBe(true);
    return button;
}

test.describe('phone', () => {
    test.use({ hasTouch: true });

    test('two compact rows keep drafting, chapters and export reachable', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'This test uses Android-style touch emulation.');
        await page.setViewportSize({ width: 320, height: 800 });
        await page.goto(origin);
        await page.getByRole('button', { name: /^Simple Each chapter/ }).tap();

        const top = toolbar(page);
        const tabs = top.getByRole('button', { name: /^Draft tabs:/ });
        const tabsDialog = page.getByRole('dialog', { name: 'Draft tabs' });
        const view = active(page).getByRole('button', { name: /^View:/ });
        const viewDialog = page.getByRole('dialog', { name: 'View', exact: true });
        const chapters = active(page).getByRole('button', { name: /^Chapter:/ });
        const chaptersDialog = page.getByRole('dialog', { name: 'Chapter', exact: true });
        const more = top.getByRole('button', { name: 'More draft actions' });
        const moreDialog = page.getByRole('dialog', { name: 'More draft actions' });
        const previewOptions = active(page).getByRole('button', { name: /^Preview options/ });
        const previewDialog = page.getByRole('dialog', { name: 'Preview options' });

        // Keyboard entry starts at New draft, Escape dismisses and returns focus.
        await tabs.focus();
        await page.keyboard.press('Enter');
        const newDraft = await creationInHeader(tabsDialog, 'draft');
        await expect(newDraft).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(tabsDialog).toBeHidden();
        await expect(tabs).toBeFocused();
        await tabs.tap();
        await newDraft.tap();

        // Keep the first autosave from moving the cursor out of the inline editor.
        await editor(page).tap();
        await page.keyboard.type('Touch draft proof');
        await expect(top.getByRole('status')).toHaveText('Saved on this device');
        await expect(editor(page)).toBeFocused();
        await page.keyboard.type(' still writing');
        await expect(editor(page)).toContainText('Touch draft proof still writing');
        const workTitle = 'A title too long for the draft selector on a narrow phone';
        await active(page).getByRole('textbox', { name: 'Work title' }).fill(workTitle);
        await view.focus();

        await chapters.tap();
        await (await creationInHeader(chaptersDialog, 'chapter')).tap();
        await expect(chapters).toHaveAccessibleName('Chapter: Chapter 2');
        await expect(active(page).locator('.chapter.preface .eo3-chrome-dead-link')).toHaveText(
            'Chapter 2'
        );
        const chapterTitle = 'Another deliberately long chapter name to exercise truncation';
        await active(page).getByRole('textbox', { name: 'Chapter title' }).fill(chapterTitle);
        await view.focus();
        for (const width of [320, 360, 390]) {
            await page.setViewportSize({ width, height: 800 });
            expect(
                await view
                    .locator('.i-value')
                    .evaluate((label) => label.scrollWidth <= label.clientWidth)
            ).toBe(true);
            for (const row of [
                [tabs, more],
                [view, chapters, previewOptions],
            ]) {
                const bounds = await Promise.all(row.map((control) => control.boundingBox()));
                for (const rect of bounds) {
                    expect(rect.x).toBeGreaterThanOrEqual(0);
                    expect(rect.x + rect.width).toBeLessThanOrEqual(width);
                    expect(rect.y).toBeCloseTo(bounds[0].y);
                    expect(rect.width).toBeGreaterThanOrEqual(44);
                    expect(rect.height).toBeGreaterThanOrEqual(38);
                }
            }
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth)
            ).toBeLessThanOrEqual(width);
        }
        await chapters.tap();
        await expect(
            chaptersDialog.getByRole('button', { name: 'Chapter 2: ' + chapterTitle })
        ).toHaveAttribute('aria-current', 'true');
        await chaptersDialog.getByRole('button', { name: 'Chapter 1', exact: true }).tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        await view.tap();
        await viewDialog.getByRole('button', { name: 'Chapters', exact: true }).tap();
        await expect(view).toHaveAccessibleName('View: Chapters');
        await view.tap();
        await viewDialog.getByRole('button', { name: 'Write & preview', exact: true }).tap();
        await expect(editor(page)).toBeVisible();

        // Preview controls are separate from draft controls, and Export hands off focus.
        await previewOptions.tap();
        await expect(
            previewDialog.getByRole('combobox', { name: 'Site to preview for' })
        ).toBeVisible();
        expect(
            await previewDialog.getByRole('combobox').evaluate((node) => node.offsetHeight)
        ).toBe(34);
        await previewDialog.getByRole('button', { name: /Live update: on/i }).tap();
        await expect(previewDialog.getByRole('button', { name: 'Update preview' })).toBeVisible();
        await previewDialog.getByRole('button', { name: /Live update: off/i }).tap();
        await previewDialog.getByRole('button', { name: 'Export', exact: true }).tap();
        const actions = active(page).getByRole('region', { name: 'Export options' });
        await expect(actions).toBeFocused();
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
        const copy = actions.getByRole('button', { name: 'Copy HTML', exact: true });
        await expect(copy).toBeInViewport();
        await copy.tap();
        await expect
            .poll(() => page.evaluate(() => navigator.clipboard.readText()))
            .toContain('Touch draft proof still writing');

        await more.tap();
        await expect(moreDialog.getByRole('button', { name: 'Draft library' })).toBeVisible();
        expect(
            await moreDialog
                .getByRole('button', { name: 'Draft library' })
                .evaluate((node) => node.offsetHeight)
        ).toBe(34);
        await expect(moreDialog.getByRole('button', { name: 'Download draft file' })).toBeEnabled();
        await expect(moreDialog.getByRole('button', { name: 'Version history' })).toBeEnabled();
        await moreDialog.getByRole('radio', { name: 'nodes' }).tap();
        await view.tap();
        await viewDialog.getByRole('button', { name: 'Graph', exact: true }).tap();
        await expect(view).toHaveAccessibleName('View: Graph');
        await more.tap();
        await moreDialog.getByRole('radio', { name: 'simple' }).tap();

        await more.tap();
        const opening = page.waitForEvent('filechooser');
        await moreDialog.getByRole('button', { name: 'Import a file' }).tap();
        const example = await readFile(
            new URL('../../assets/examples/default.toml', import.meta.url)
        );
        await (
            await opening
        ).setFiles({ name: 'test-example.toml', mimeType: 'application/toml', buffer: example });
        await expect(tabs).toHaveAccessibleName('Draft tabs: Welcome to fanf.ink');
        await tabs.tap();
        await expect(
            tabsDialog.getByRole('button', { name: 'Welcome to fanf.ink', exact: true })
        ).toHaveAttribute('aria-current', 'true');
        await tabsDialog.getByRole('button', { name: workTitle, exact: true }).tap();
        await expect(tabs).toHaveAccessibleName('Draft tabs: ' + workTitle);
        await view.tap();
        await viewDialog.getByRole('button', { name: 'Write & preview', exact: true }).tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        // Close both drafts without deleting the locally saved one, then open it from the library.
        await tabs.tap();
        await tabsDialog.getByRole('button', { name: 'Close tab: Welcome to fanf.ink' }).tap();
        await expect(tabsDialog).toBeHidden();
        await tabs.tap();
        await tabsDialog.getByRole('button', { name: 'Close tab: ' + workTitle }).tap();
        await expect(page.getByRole('heading', { name: 'No draft open' })).toBeVisible();
        await page.getByRole('button', { name: 'Open saved drafts' }).tap();
        await page
            .getByRole('group', { name: 'Local Documents' })
            .getByRole('button', { name: new RegExp(workTitle) })
            .tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');
    });

    test('Chapters and Modules share the slim chapter toolbar and retain chapter actions', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'This test uses Android-style touch emulation.');
        await page.setViewportSize({ width: 320, height: 760 });
        await page.goto(origin);
        await page.getByRole('button', { name: /^Simple Each chapter/ }).tap();

        const draftRow = toolbar(page);
        const work = active(page);
        const contextRow = work.locator('.compact-preview-toolbar');
        const view = contextRow.getByRole('button', { name: /^View:/ });
        const chapter = contextRow.getByRole('button', { name: /^Chapter:/ });
        const viewMenu = page.getByRole('dialog', { name: 'View', exact: true });
        const chapters = page.getByRole('dialog', { name: 'Chapter', exact: true });
        const chooseView = async (name) => {
            await view.tap();
            await viewMenu.getByRole('button', { name, exact: true }).tap();
        };
        const checkRows = async () => {
            for (const width of [320, 360, 390]) {
                await page.setViewportSize({ width, height: 760 });
                const { height: draftHeight } = await draftRow.boundingBox();
                const { height: contextHeight } = await contextRow.boundingBox();
                expect(draftHeight + contextHeight).toBeLessThanOrEqual(80);
                for (const control of [view, chapter]) {
                    const box = await control.boundingBox();
                    expect(box.height).toBeGreaterThanOrEqual(38);
                    expect(box.width).toBeGreaterThanOrEqual(44);
                    expect(box.x + box.width).toBeLessThanOrEqual(width);
                }
            }
        };

        await chooseView('Chapters');
        await expect(work.locator('.simple-editor')).toBeVisible();
        await expect(work.locator('.parts-list .i-parts')).toHaveCount(0);
        await expect(work.getByText('Import existing AO3 work')).toBeVisible();
        await expect(contextRow.getByRole('button', { name: /^Preview options/ })).toBeHidden();
        await checkRows();

        await chapter.tap();
        await (await creationInHeader(chapters, 'chapter')).tap();
        await expect(chapter).toHaveAccessibleName('Chapter: Chapter 2');
        const repeatedTitle = 'A repeated chapter title that is deliberately long for this phone';
        const rename = (title) =>
            chapters.getByRole('textbox', { name: 'Chapter title' }).fill(title);
        const action = (number, title) =>
            chapters.getByRole('button', {
                name: 'Chapter ' + number + ' actions' + (title ? ': ' + title : ''),
                exact: true,
            });
        const back = chapters.getByRole('button', { name: 'Back to chapters' });

        await page.setViewportSize({ width: 320, height: 760 });
        await chapter.tap();
        await action(2).tap();
        await expect(
            chapters.getByRole('button', { name: '+ New chapter', exact: true })
        ).toBeHidden();
        await rename(repeatedTitle);
        await back.tap();
        await expect(action(2, repeatedTitle)).toBeFocused();
        await chapters.getByRole('button', { name: 'Chapter 1', exact: true }).tap();
        await chapter.tap();
        await action(1).tap();
        await rename(repeatedTitle);
        await back.tap();

        // Long names may wrap but selection and the separate 44px-wide action stay usable.
        const row = chapters.locator('.i-action-row').nth(1);
        await expect(row.getByRole('button')).toHaveCount(2);
        for (const button of await row.getByRole('button').all()) {
            const bounds = await button.boundingBox();
            expect(bounds.width).toBeGreaterThanOrEqual(44);
            expect(bounds.height).toBeGreaterThanOrEqual(34);
        }
        const zones = await row
            .getByRole('button')
            .evaluateAll((buttons) =>
                buttons.map((button) => button.getBoundingClientRect().toJSON())
            );
        expect(zones[1].left - zones[0].right).toBeGreaterThanOrEqual(3);
        expect(
            await chapters.locator('.compact-popup').evaluate((e) => e.scrollWidth <= e.clientWidth)
        ).toBe(true);
        await action(2, repeatedTitle).focus();
        await page.keyboard.press('Enter');
        await expect(back).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(action(2, repeatedTitle)).toBeFocused();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await expect(chapters).toBeHidden();
        await expect(chapter).toBeFocused();

        // Rename and reorder chapter 2 without switching the active chapter.
        await chapter.tap();
        await action(2, repeatedTitle).tap();
        expect(
            await chapters.locator('.compact-popup').evaluate((e) => e.scrollWidth <= e.clientWidth)
        ).toBe(true);
        await rename('Renamed without switching');
        await chapters.getByRole('button', { name: 'Move up' }).tap();
        await expect(chapter).toHaveAccessibleName('Chapter: Chapter 2: ' + repeatedTitle);
        await expect(view).toHaveAccessibleName('View: Chapters');
        await chapter.tap();
        await action(1, 'Renamed without switching').tap();
        await expect(chapters.getByRole('button', { name: 'Add styles' })).toBeEnabled();
        expect(
            await chapters
                .getByRole('button', { name: 'Add styles' })
                .evaluate((node) => node.offsetHeight)
        ).toBe(34);
        await chapters.getByRole('button', { name: 'Remove chapter' }).tap();
        const confirmation = page.getByRole('dialog', { name: /^Remove Chapter 1/ });
        await confirmation.getByRole('button', { name: 'Cancel' }).tap();
        await expect(chapter).toHaveAccessibleName('Chapter: Chapter 2: ' + repeatedTitle);

        await chooseView('Write & preview');
        await expect(work.getByRole('textbox', { name: 'Chapter title', exact: true })).toHaveValue(
            repeatedTitle
        );
        await checkRows();

        await draftRow.getByRole('button', { name: 'More draft actions' }).tap();
        await page
            .getByRole('dialog', { name: 'More draft actions' })
            .getByRole('radio', { name: 'nodes' })
            .tap();
        await chooseView('Modules');
        await expect(work.locator('.module-list-container')).toBeVisible();
        await expect(work.locator('.parts-list .i-parts')).toHaveCount(0);
        await checkRows();
        await chapter.tap();
        await (await creationInHeader(chapters, 'chapter')).tap();
        await expect(chapter).toHaveAccessibleName('Chapter: Chapter 3');
        await chapter.tap();
        await chapters
            .getByRole('button', { name: 'Chapter 1: Renamed without switching', exact: true })
            .tap();
        await expect(chapter).toHaveAccessibleName('Chapter: Chapter 1: Renamed without switching');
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
    await expect(top.getByRole('button', { name: 'More draft actions', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Panel', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Preview Chapter 1' })).toBeVisible();
});
