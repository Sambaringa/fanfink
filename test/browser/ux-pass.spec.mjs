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

async function expectActionList(dialog, section) {
    const rows = await dialog.locator('.compact-popup').evaluate((popup, selector) => {
        const list = selector ? popup.querySelector(selector) : popup;
        const outer = list.getBoundingClientRect();
        return [...list.children]
            .filter((row) => row.offsetHeight && !row.matches('header, h2'))
            .map((row) => {
                const rect = row.getBoundingClientRect();
                const option = row.matches('button') ? row : row.querySelector('select');
                return {
                    top: rect.top,
                    topInset: rect.top - outer.top,
                    bottom: rect.bottom,
                    leftInset: rect.left - outer.left,
                    rightInset: outer.right - rect.right,
                    radius: option ? getComputedStyle(option).borderRadius : null,
                };
            });
    }, section ?? null);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(rows[0].topInset)).toBeLessThan(1);
    if (!section) await expect(dialog.getByRole('heading')).toHaveCount(0);
    rows.forEach((row, index) => {
        expect(Math.abs(row.leftInset)).toBeLessThan(1);
        expect(Math.abs(row.rightInset)).toBeLessThan(1);
        if (index > 0) expect(Math.abs(row.top - rows[index - 1].bottom)).toBeLessThan(1);
        if (row.radius !== null) expect(row.radius).toBe('0px');
    });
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
        const tabs = top.getByRole('button', { name: /^Works:/ });
        const tabsDialog = page.getByRole('dialog', { name: 'Works' });
        const sidebarToggle = top.getByRole('button', {
            name: /^(Open|Close) Works and settings$/,
        });
        const sidebar = page.getByRole('complementary', { name: 'Works and settings' });
        const view = active(page).getByRole('button', { name: /^View:/ });
        const viewDialog = page.getByRole('dialog', { name: 'View', exact: true });
        const chapters = active(page).getByRole('button', { name: /^Chapter:/ });
        const chaptersDialog = page.getByRole('dialog', { name: 'Chapter', exact: true });
        const more = top.getByRole('button', { name: 'More work actions' });
        const moreDialog = page.getByRole('dialog', { name: 'More work actions' });
        const previewOptions = active(page).getByRole('button', { name: /^Preview options/ });
        const previewDialog = page.getByRole('dialog', { name: 'Preview options' });

        // Keyboard entry starts at New draft, Escape dismisses and returns focus.
        await tabs.focus();
        await page.keyboard.press('Enter');
        const newDraft = await creationInHeader(tabsDialog, 'work');
        await expect(newDraft).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(tabsDialog).toBeHidden();
        await expect(tabs).toBeFocused();
        await more.focus();
        await page.keyboard.press('Enter');
        await expectActionList(moreDialog);
        await expect(moreDialog.getByRole('button', { name: 'Import a file' })).toBeFocused();
        await expect(moreDialog.getByRole('button', { name: 'Undo' })).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await tabs.tap();
        await newDraft.tap();

        // Keep the first autosave from moving the cursor out of the inline editor.
        await editor(page).tap();
        await page.keyboard.type('Touch draft proof');
        await expect(top.getByRole('status')).toHaveText('Saved on this device');
        await expect(editor(page)).toBeFocused();
        await page.keyboard.type(' still writing');
        await expect(editor(page)).toContainText('Touch draft proof still writing');
        await sidebarToggle.focus();
        await page.keyboard.press('Enter');
        await expect(sidebarToggle).toHaveAttribute('aria-expanded', 'true');
        await expect(sidebarToggle).toBeFocused();
        await expect(
            sidebar.getByRole('heading', { name: 'fanf.ink', exact: true, level: 1 })
        ).toBeVisible();
        await expect(
            sidebar.getByRole('heading', { name: 'Works and settings', level: 2 })
        ).toHaveCount(0);
        await expect(sidebar.getByText('Work Library', { exact: true })).toBeVisible();
        expect((await sidebar.boundingBox()).width).toBe(320);
        await expect(editor(page)).toBeHidden();
        await page.keyboard.press('Enter');
        await expect(sidebarToggle).toHaveAttribute('aria-expanded', 'false');
        await expect(sidebar).toBeHidden();
        await expect(editor(page)).toContainText('Touch draft proof still writing');
        const sectionsShortcut = active(page).locator('.eo3-rail-btn[aria-label="Open Sections"]');
        await expect(sectionsShortcut).toBeVisible();
        const sectionsIcon = sectionsShortcut.locator('svg path').first();
        const libraryIcon = sidebarToggle.locator('svg path').first();
        expect(await sectionsIcon.getAttribute('d')).not.toBe(await libraryIcon.getAttribute('d'));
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
            const icon = await sidebarToggle.boundingBox();
            const picker = await tabs.boundingBox();
            expect(icon.width).toBe(38);
            expect(icon.height).toBe(38);
            expect(icon.x + icon.width).toBeLessThan(picker.x);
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
        const sections = viewDialog.getByRole('button', { name: 'Sections', exact: true });
        await expect(sections).not.toHaveCSS('border-radius', '0px');
        await sections.tap();
        await expect(view).toHaveAccessibleName('View: Sections');
        await view.tap();
        await viewDialog.getByRole('button', { name: 'Preview', exact: true }).tap();
        await expect(editor(page)).toBeVisible();

        // Preview controls are separate from draft controls, and Export hands off focus.
        await previewOptions.focus();
        await page.keyboard.press('Enter');
        await expectActionList(previewDialog);
        await expect(
            previewDialog.getByRole('button', { name: 'Export', exact: true })
        ).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(previewDialog).toBeHidden();
        await expect(previewOptions).toBeFocused();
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
        await expectActionList(moreDialog);
        await expect(moreDialog.getByRole('button', { name: /Works and settings/ })).toHaveCount(0);
        expect(
            await moreDialog
                .getByRole('button', { name: 'Download work file' })
                .evaluate((node) => node.offsetHeight)
        ).toBe(34);
        await expect(moreDialog.getByRole('button', { name: 'Download work file' })).toBeEnabled();
        await expect(moreDialog.getByRole('button', { name: 'Version history' })).toBeEnabled();
        const editorMode = moreDialog.getByRole('switch', { name: 'Editor mode: Nodes' });
        await expect(editorMode).toHaveAttribute('aria-checked', 'false');
        await expect(editorMode).toHaveAccessibleDescription('Simple');
        await editorMode.focus();
        await page.keyboard.press('Space');
        await expect(editorMode).toHaveAttribute('aria-checked', 'true');
        await expect(editorMode).toHaveAccessibleDescription('Nodes');
        await expect(editorMode).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await view.tap();
        await viewDialog.getByRole('button', { name: 'Graph', exact: true }).tap();
        await expect(view).toHaveAccessibleName('View: Graph');
        await more.tap();
        await editorMode.tap();
        await expect(editorMode).toHaveAccessibleDescription('Simple');
        await page.keyboard.press('Escape');
        await expect(view).toHaveAccessibleName('View: Sections');

        await more.tap();
        const opening = page.waitForEvent('filechooser');
        await moreDialog.getByRole('button', { name: 'Import a file' }).tap();
        const example = await readFile(
            new URL('../../assets/examples/default.toml', import.meta.url)
        );
        await (
            await opening
        ).setFiles({ name: 'test-example.toml', mimeType: 'application/toml', buffer: example });
        await expect(tabs).toHaveAccessibleName('Works: Welcome to fanf.ink');
        await tabs.tap();
        await expect(
            tabsDialog.getByRole('button', { name: 'Welcome to fanf.ink', exact: true })
        ).toHaveAttribute('aria-current', 'true');
        await tabsDialog.getByRole('button', { name: workTitle, exact: true }).tap();
        await expect(tabs).toHaveAccessibleName('Works: ' + workTitle);
        await view.tap();
        await viewDialog.getByRole('button', { name: 'Preview', exact: true }).tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        // Close both drafts without deleting the locally saved one, then open it from the library.
        await tabs.tap();
        await tabsDialog.getByRole('button', { name: 'Close work tab: Welcome to fanf.ink' }).tap();
        await expect(tabsDialog).toBeHidden();
        await tabs.tap();
        await tabsDialog.getByRole('button', { name: 'Close work tab: ' + workTitle }).tap();
        await expect(page.getByRole('heading', { name: 'No work open' })).toBeVisible();
        await page.getByRole('button', { name: 'Open saved works' }).tap();
        await page
            .getByRole('group', { name: 'Local works' })
            .getByRole('button', { name: new RegExp(workTitle) })
            .tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');
    });

    test('Sections and Modules share the slim chapter toolbar and retain chapter actions', async ({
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

        await chooseView('Sections');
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
        await expectActionList(chapters, '.i-part-action-items');
        await expect(chapters.getByRole('heading', { name: 'Chapter', exact: true })).toBeVisible();
        await expect(chapters.getByRole('button', { name: 'Move down' })).toBeDisabled();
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
        await expect(view).toHaveAccessibleName('View: Sections');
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

        await chooseView('Preview');
        await expect(work.getByRole('textbox', { name: 'Chapter title', exact: true })).toHaveValue(
            repeatedTitle
        );
        await checkRows();

        await draftRow.getByRole('button', { name: 'More work actions' }).tap();
        await page
            .getByRole('dialog', { name: 'More work actions' })
            .getByRole('switch', { name: 'Editor mode: Nodes' })
            .tap();
        await page.keyboard.press('Escape');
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

test('desktop: new, load, download and history stay directly available in that order', async ({
    page,
}) => {
    await page.goto(origin + '/?example=default.toml');

    // Dismiss the first-visit editor view welcome dialog.
    const welcome = page.locator('dialog.editor-view-welcome');
    await expect(welcome).toBeVisible();
    await welcome.locator('button.i-choice').first().click();
    await expect(welcome).toBeHidden();

    const top = toolbar(page);
    const viewSwitch = top.getByRole('radiogroup', { name: 'Editor view' });
    const simpleRadio = viewSwitch.getByRole('radio', { name: 'Simple', exact: true });

    const tool = (name) => top.getByRole('button', { name, exact: true });

    await expect(
        top.locator('.i-buttons > button').filter({ hasText: /^(new|load|download|history)$/ })
    ).toHaveText(['new', 'load', 'download', 'history']);

    for (const name of ['new', 'load', 'download', 'history', 'Undo', 'Redo']) {
        await expect(tool(name)).toBeVisible();
    }

    await expect(top.getByText('File', { exact: true })).toBeVisible();
    await expect(tool('help')).toBeVisible();
    await expect(simpleRadio).toHaveAttribute('aria-checked', 'true');
    await expect(tool('More work actions')).toBeHidden();

    const sidebar = page.locator('.i-sidebar.is-open .application-sidebar');
    await expect(sidebar.locator('h1.i-title')).toHaveText('fanf.ink');
    await expect(sidebar.locator('.application-files .i-title')).toBeVisible();
    await expect(page.locator('.application-tabs')).toBeVisible();
    await page.getByRole('button', { name: 'Panel', exact: true }).click();
    await expect(page.locator('.parts-list')).toBeVisible();

    await tool('new').focus();
    await page.keyboard.press('Enter');
    await expect(top.getByRole('tab', { name: 'Untitled' })).toHaveAttribute(
        'aria-selected',
        'true'
    );
    await editor(page).click();
    await page.keyboard.type('Desktop toolbar proof');
    await expect(top.getByRole('status')).toHaveText(/^Saved(?: on this device)?$/);
    await tool('history').click();
    const versions = page.getByRole('dialog', { name: 'Version history' });
    await expect(versions).toBeVisible();
    await versions.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(versions).toBeHidden();

    const capture = page.waitForEvent('download');
    await tool('download').click();
    const exported = await capture;
    expect(exported.suggestedFilename()).toMatch(/\.toml$/);
    const source = await readFile(await exported.path());
    expect(source.toString('utf8')).toContain('Desktop toolbar proof');

    await tool('download').click({ modifiers: ['Alt'] });
    const picker = page.getByRole('dialog').filter({ hasText: 'Pick Format' });
    await expect(picker).toBeVisible();
    const jsonCapture = page.waitForEvent('download');
    await picker.getByRole('button', { name: 'JSON' }).click();
    expect((await jsonCapture).suggestedFilename()).toMatch(/\.json$/);
    await expect(picker).toBeHidden();
    await expect(tool('download')).toHaveText('download');

    await tool('new').click();
    await expect(editor(page)).not.toContainText('Desktop toolbar proof');
    const chooseFile = page.waitForEvent('filechooser');
    await tool('load').click();
    await (
        await chooseFile
    ).setFiles({
        name: exported.suggestedFilename(),
        mimeType: 'application/toml',
        buffer: source,
    });
    await expect(editor(page)).toContainText('Desktop toolbar proof');
});

test('desktop: work-wide preview toolbar keeps its order and manual update slot', async ({
    page,
}) => {
    await page.goto(origin + '/?example=default.toml');
    await page.getByRole('button', { name: /^Simple Each chapter/ }).click();
    const bar = active(page).locator('.desktop-preview-toolbar > .preview-header');
    const sections = bar.getByRole('button', { name: 'Panel', exact: true });
    const chapters = bar.getByRole('combobox', { name: 'Chapter to preview' });
    const output = bar.getByRole('combobox', { name: 'What to preview' });
    const site = bar.getByRole('combobox', { name: 'Site to preview for' });
    const add = bar.getByRole('button', { name: '+ Chapter', exact: true });
    const live = bar.getByRole('checkbox', { name: 'Live update' });
    const updateSlot = bar.locator('.render-button');
    const update = bar.getByRole('button', { name: 'Update preview', exact: true });
    const exportButton = bar.getByRole('button', { name: 'Post', exact: true });
    const bounds = () =>
        bar.evaluate((layout) => {
            const container = layout.getBoundingClientRect();
            const controls = [...layout.querySelectorAll('button, select, .live-update')].map(
                (control) => {
                    const rect = control.getBoundingClientRect();
                    return {
                        x: rect.left,
                        right: rect.right,
                        width: rect.width,
                        center: (rect.top + rect.bottom) / 2,
                    };
                }
            );
            return {
                left: container.left,
                right: container.right,
                scroll: layout.scrollWidth,
                width: layout.clientWidth,
                controls,
            };
        });
    const checkFit = async (oneRow, controlCount = 8) => {
        const result = await bounds();
        expect(result.controls).toHaveLength(controlCount);
        expect(result.scroll).toBeLessThanOrEqual(result.width);
        for (const [index, rect] of result.controls.entries()) {
            expect(rect.x).toBeGreaterThanOrEqual(result.left - 1);
            expect(rect.right).toBeLessThanOrEqual(result.right + 1);
            if (oneRow) expect(Math.abs(rect.center - result.controls[0].center)).toBeLessThan(1);
            const previous = result.controls[index - 1];
            if (previous && Math.abs(rect.center - previous.center) < 1)
                expect(rect.x).toBeGreaterThanOrEqual(previous.right);
        }
        return result.controls;
    };

    await expect(chapters).toBeVisible();
    await expect(chapters).toBeDisabled();
    await expect(
        await bar
            .locator('button, select, input')
            .evaluateAll((nodes) =>
                nodes.map(
                    (node) =>
                        node.getAttribute('aria-label') ||
                        node.labels?.[0]?.textContent ||
                        node.textContent
                )
            )
    ).toEqual([
        'Panel',
        'Chapter to preview',
        '+ Chapter',
        'Post',
        'What to preview',
        'Site to preview for',
        'Live Update',
        'Update preview',
    ]);
    await expect(update).toHaveCount(0);
    await expect(updateSlot).toHaveCSS('visibility', 'hidden');
    const wide = await checkFit(true);
    await live.focus();
    await page.keyboard.press('Tab');
    await expect(updateSlot).not.toBeFocused();
    await live.uncheck();
    await expect(update).toBeVisible();
    expect(await checkFit(true)).toEqual(wide);
    await live.check();

    await sections.click();
    await expect(sections).toHaveAttribute('aria-pressed', 'true');
    await expect(sections).toBeFocused();
    await expect(chapters).toBeVisible();
    expect(await checkFit(true)).toEqual(wide);
    await add.click();
    const secondChapter = chapters.locator('option').nth(1);
    await expect(secondChapter).toHaveText('Chapter 2');
    await expect(chapters).toHaveValue(await secondChapter.getAttribute('value'));
    await expect(chapters).toBeEnabled();
    await expect(exportButton).toBeEnabled();
    await sections.focus();
    for (const control of [chapters, add, exportButton, output]) {
        await page.keyboard.press('Tab');
        await expect(control).toBeFocused();
    }
    await expect(page.getByRole('textbox', { name: 'Chapter title', exact: true })).toBeVisible();
    const longTitle =
        'This is a deliberately long chapter title that should not widen the toolbar or move the right group';
    await page.getByRole('textbox', { name: 'Chapter title', exact: true }).fill(longTitle);
    await expect(chapters).toHaveAttribute('title', longTitle);
    expect(await checkFit(true)).toEqual(wide);

    await page.setViewportSize({ width: 701, height: 850 });
    const sidebar = toolbar(page).getByRole('button', { name: 'Hide sidebar' });
    await sidebar.click();
    await checkFit(true);
    await toolbar(page).getByRole('button', { name: 'Show sidebar' }).click();
    await checkFit(false);
    await sidebar.click();
    await sections.click();
    await expect(sections).toHaveAttribute('aria-pressed', 'false');
    await expect(chapters).toBeVisible();

    const moduleId = await output.locator('optgroup > option').first().getAttribute('value');
    await output.selectOption(moduleId);
    await expect(exportButton).toBeDisabled();
    await expect(site).toBeVisible();
    await expect(site).toBeDisabled();
    await chapters.selectOption({ index: 0 });
    await expect(output).toHaveValue('output');
    await expect(site).toBeEnabled();
    await expect(exportButton).toBeEnabled();
    await exportButton.click();
    await expect(page.getByRole('region', { name: 'Export options' })).toBeFocused();

    await live.uncheck();
    await add.click();
    const selectedChapterNotice = page.locator('.i-preview-click-to-render .i-description');
    await expect(selectedChapterNotice).toContainText('The selected chapter has changed. Updating preview\u2026');
    await expect(exportButton).toBeDisabled();
    await update.click();
    await expect(exportButton).toBeEnabled();
    await expect(selectedChapterNotice).toBeHidden();
    await live.check();
    await expect(updateSlot).toHaveCSS('visibility', 'hidden');

    await site.selectOption('wafrn');
    await expect(bar.getByRole('combobox', { name: 'Post to preview' })).toBeVisible();
    await expect(bar.getByRole('button', { name: '+ Post' })).toBeEnabled();
    await expect(sections).toBeDisabled();
    await site.selectOption('ao3');
    await expect(chapters).toBeVisible();
    await expect(sections).toBeEnabled();

    await toolbar(page).getByRole('radio', { name: 'Nodes', exact: true }).click();
    await expect(sections).toHaveCount(0);
    await expect(bar.locator('.panel-toggle-button')).toHaveCount(0);
    await expect(chapters).toBeEnabled();
    await expect(add).toBeEnabled();
    await expect(bar.locator('.preview-actions > :first-child select')).toHaveAttribute(
        'aria-label',
        'Chapter to preview'
    );
    await checkFit(true, 7);
});

test('desktop: the label-free mode switch works with keyboard and keeps the mobile label', async ({
    page,
}) => {
    await page.goto(origin + '/?example=default.toml');
    await page.getByRole('button', { name: /^Nodes Wire modules/ }).click();
    const top = toolbar(page);
    const desktopSwitch = top.getByRole('switch', { name: 'Editor mode: Nodes' });
    const sections = page.getByRole('button', { name: 'Edit sections', exact: true });
    const previewMode = page
        .getByRole('combobox', { name: 'What to preview' })
        .locator('option:checked');
    await expect(previewMode).toHaveText('Site preview');
    await expect(sections).toHaveCount(0);
    await expect(desktopSwitch).toHaveText('Nodes');
    await expect(desktopSwitch).toBeChecked();
    await desktopSwitch.focus();
    await page.keyboard.press('Space');
    await expect(desktopSwitch).toBeFocused();
    await expect(desktopSwitch).toHaveText('Simple');
    await expect(desktopSwitch).toHaveAccessibleDescription('Simple');
    await expect(desktopSwitch).not.toBeChecked();
    await expect(previewMode).toHaveText('Preview');
    await expect(sections).toBeEnabled();
    await page.keyboard.press('Enter');
    await expect(desktopSwitch).toBeFocused();
    await expect(desktopSwitch).toHaveText('Nodes');
    await expect(previewMode).toHaveText('Site preview');
    await expect(sections).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(desktopSwitch).toHaveCount(0);
    const more = top.getByRole('button', { name: 'More work actions' });
    await more.click();
    const mobileSwitch = page.getByRole('switch', { name: 'Editor mode: Nodes' });
    await expect(mobileSwitch.getByText('Editor mode', { exact: true })).toBeVisible();
    await expect(mobileSwitch).toHaveAccessibleDescription('Nodes');
    await mobileSwitch.click();
    await expect(mobileSwitch).toHaveAccessibleDescription('Simple');
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await page.setViewportSize({ width: 1536, height: 900 });
    await expect(previewMode).toHaveText('Preview');
    await expect(desktopSwitch).toHaveText('Simple');
});

for (const width of [390, 1536]) {
    test(`AO3 preview leaves 300 px after the visible footer at ${width}px`, async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'This regression uses the browser clipboard.');
        await page.setViewportSize({ width, height: 844 });
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.goto(origin + '/?example=default.toml');
        await page.getByRole('button', { name: /^Simple Each chapter/ }).click();
        const top = toolbar(page);
        if (width <= 700) {
            await top.getByRole('button', { name: /^Works:/ }).click();
            await page.getByRole('button', { name: '+ New work', exact: true }).click();
        } else {
            await top.getByRole('button', { name: 'new', exact: true }).click();
        }

        const area = active(page).locator('.i-preview-area');
        const diagnosticCopy = area.locator('.target-ao3 > .prose-container[hidden]');
        const chapter = editor(page);
        const measureTail = () =>
            area.evaluate((viewport) => {
                viewport.scrollTop = viewport.scrollHeight;
                const lastRule = viewport.querySelector('.target-ao3 > hr');
                if (!lastRule) throw new Error('Missing the end of the AO3 mockup');
                return {
                    gap:
                        viewport.getBoundingClientRect().bottom -
                        lastRule.getBoundingClientRect().bottom,
                    total: viewport.scrollHeight,
                };
            });

        await chapter.click();
        await page.keyboard.type('A short work for the spacing check.');
        await expect(chapter).toContainText('A short work for the spacing check.');
        await expect(diagnosticCopy).toHaveCount(1);
        await expect(diagnosticCopy).toBeHidden();
        const short = await measureTail();
        expect(short.gap).toBeCloseTo(300, 0);

        const lastLine = 'The last paragraph is still here.';
        const longBody = [
            ...Array(70).fill('This is a longer chapter with room to scroll.'),
            lastLine,
        ].join('\n\n');
        await page.evaluate((body) => navigator.clipboard.writeText(body), longBody);
        await chapter.click();
        await page.keyboard.press('Control+End');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Control+v');
        await expect(chapter).toContainText(lastLine);
        await expect(diagnosticCopy).toContainText(lastLine);

        const long = await measureTail();
        expect(long.total - short.total).toBeGreaterThan(1000);
        expect(long.gap).toBeCloseTo(300, 0);
        const copy = area.getByRole('button', { name: 'Copy HTML', exact: true });
        await copy.click();
        await expect
            .poll(() => page.evaluate(() => navigator.clipboard.readText()))
            .toContain(`<p>${lastLine}</p>`);
    });
}
