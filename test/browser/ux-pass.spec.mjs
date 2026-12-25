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

const toolbar = (page) => page.getByRole('toolbar', { name: 'Work', exact: true });
const welcome = (page, view = 'Page') =>
    page.getByRole('dialog', { name: 'How would you like to edit?' }).getByRole('button', {
        name: new RegExp('^' + view + ' '),
    });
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

    test('writing, chapters, posting and saved works are all reachable one-handed', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'This test uses Android-style touch emulation.');
        await page.setViewportSize({ width: 320, height: 800 });
        await page.goto(origin);
        await welcome(page).tap();

        const top = toolbar(page);
        const panes = page.getByRole('navigation', { name: 'Panes' });
        const sidebarToggle = top.getByRole('button', {
            name: /^(Open|Close) Works and settings$/,
        });
        const sidebar = page.getByRole('complementary', { name: 'Works and settings' });
        const works = sidebar.getByRole('list', { name: 'Works in this browser' });
        const chapters = top.getByRole('button', { name: /^Chapter:/ });
        const chaptersDialog = page.getByRole('dialog', { name: 'Chapter', exact: true });
        const more = top.getByRole('button', { name: 'More', exact: true });
        const moreDialog = page.getByRole('dialog', { name: 'More', exact: true });
        const post = top.getByRole('button', { name: 'Post', exact: true });
        const postSheet = page.getByRole('dialog', { name: 'Post to AO3' });

        // The menu is a full-width list; Escape closes it and gives focus back.
        await more.focus();
        await page.keyboard.press('Enter');
        await expectActionList(moreDialog);
        await expect(moreDialog.getByRole('button', { name: 'Undo' })).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(moreDialog).toBeHidden();
        await expect(more).toBeFocused();
        await more.tap();
        await moreDialog.getByRole('button', { name: 'New work' }).tap();

        // Keep the first autosave from moving the cursor out of the inline editor.
        await editor(page).tap();
        await page.keyboard.type('Touch draft proof');
        await expect(top.getByRole('status')).toHaveText('saved');
        await expect(top).toContainText('Chapter 1 of 1, saved');
        await expect(editor(page)).toBeFocused();
        await page.keyboard.type(' still writing');
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        // The sidebar takes the whole screen and comes back to the same text.
        await sidebarToggle.focus();
        await page.keyboard.press('Enter');
        await expect(sidebarToggle).toHaveAttribute('aria-expanded', 'true');
        await expect(sidebarToggle).toBeFocused();
        await expect(sidebar.getByRole('heading', { name: 'Works', exact: true })).toBeVisible();
        expect((await sidebar.boundingBox()).width).toBe(320);
        await expect(editor(page)).toBeHidden();
        await page.keyboard.press('Enter');
        await expect(sidebar).toBeHidden();
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        const workTitle = 'A title too long for the works list on a narrow phone';
        await active(page).getByRole('textbox', { name: 'Work title' }).fill(workTitle);
        await more.focus();
        await chapters.tap();
        await (await creationInHeader(chaptersDialog, 'chapter')).tap();
        await expect(chapters).toHaveAccessibleName('Chapter: Chapter 2');
        await expect(active(page).locator('.chapter.preface .eo3-chapter-menu')).toHaveText(
            'Chapter 2'
        );
        const chapterTitle = 'Another deliberately long chapter name to exercise truncation';
        await active(page).getByRole('textbox', { name: 'Chapter title' }).fill(chapterTitle);
        await more.focus();
        for (const width of [320, 360, 390]) {
            await page.setViewportSize({ width, height: 800 });
            const bounds = await Promise.all(
                [sidebarToggle, chapters, more, post].map((control) => control.boundingBox())
            );
            for (const [index, rect] of bounds.entries()) {
                expect(rect.x).toBeGreaterThanOrEqual(index ? bounds[index - 1].x : 0);
                expect(rect.x + rect.width).toBeLessThanOrEqual(bounds[index + 1]?.x ?? width);
                expect(rect.width).toBeGreaterThanOrEqual(40);
            }
            for (const button of await panes.getByRole('button').all()) {
                const rect = await button.boundingBox();
                expect(rect.x).toBeGreaterThanOrEqual(0);
                expect(rect.x + rect.width).toBeLessThanOrEqual(width);
                expect(rect.width).toBeGreaterThanOrEqual(44);
                expect(rect.height).toBeGreaterThanOrEqual(44);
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

        // The tools for the page sit at the bottom, and lead to the sections and back.
        for (const name of ['Styles and CSS pieces', 'Format text', 'Edit Work Skin CSS']) {
            await expect(panes.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await panes.getByRole('button', { name: 'Sections' }).tap();
        await expect(active(page).locator('.simple-editor')).toBeVisible();
        await expect(editor(page)).toBeHidden();
        await panes.getByRole('button', { name: 'Page' }).tap();
        await expect(editor(page)).toBeVisible();

        // Preview options live in the menu.
        await more.tap();
        await expect(moreDialog.getByRole('combobox', { name: 'Target website' })).toBeVisible();
        await expect(moreDialog.getByRole('combobox', { name: 'Preview output' })).toBeVisible();
        await moreDialog.getByRole('button', { name: /Live update: on/i }).tap();
        await page.keyboard.press('Escape');
        await expect(active(page).getByRole('button', { name: 'Update' })).toBeVisible();
        await more.tap();
        await moreDialog.getByRole('button', { name: /Live update: off/i }).tap();
        await page.keyboard.press('Escape');
        await expect(active(page).getByRole('button', { name: 'Update' })).toHaveCount(0);

        // Posting: copy, then mark the chapter, which the sidebar remembers.
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
        await post.tap();
        const copy = postSheet.getByRole('button', { name: 'Copy HTML', exact: true });
        await expect(copy).toBeInViewport();
        await copy.tap();
        await expect
            .poll(() => page.evaluate(() => navigator.clipboard.readText()))
            .toContain('Touch draft proof still writing');
        await expect(postSheet).toContainText('Copied, not marked as posted');
        await postSheet.getByRole('button', { name: 'Mark chapter 1 as posted' }).tap();
        await expect(postSheet.getByRole('button', { name: 'Unmark as posted' })).toBeVisible();
        await postSheet.getByRole('button', { name: 'Close', exact: true }).tap();
        await expect(postSheet).toBeHidden();
        await expect(top.getByRole('status')).toHaveText('saved');

        await more.tap();
        const opening = page.waitForEvent('filechooser');
        await moreDialog.getByRole('button', { name: 'Import a file' }).tap();
        // A saved file has real text in it, so fill in the template's {{t:key}} markers.
        const examples = new URL('../../assets/examples/', import.meta.url);
        const text = JSON.parse(await readFile(new URL('en/default.json', examples), 'utf8'));
        const template = await readFile(new URL('default.toml', examples), 'utf8');
        const example = Buffer.from(template.replace(/\{\{t:([^}]+)\}\}/g, (_, key) => text[key]));
        await (
            await opening
        ).setFiles({ name: 'test-example.toml', mimeType: 'application/toml', buffer: example });
        await sidebarToggle.tap();
        await expect(
            works.getByRole('button', { name: 'Welcome to fanf.ink', exact: true })
        ).toBeVisible();
        await works.getByRole('button', { name: workTitle, exact: true }).tap();
        await expect(sidebar).toBeHidden();
        await expect(editor(page)).toContainText('Touch draft proof still writing');

        // Close every open work without deleting the saved ones, then open one from the list.
        const nothingOpen = page.getByRole('heading', { name: 'No work open' });
        await expect(async () => {
            if (await nothingOpen.isVisible()) return;
            await more.tap();
            await moreDialog.getByRole('button', { name: 'Close this work' }).tap();
            await expect(nothingOpen).toBeVisible({ timeout: 1000 });
        }).toPass();
        await page.getByRole('button', { name: 'Open saved works' }).tap();
        await works.getByRole('button', { name: workTitle, exact: true }).tap();
        await expect(editor(page)).toContainText('Touch draft proof still writing');
    });

    test('the formatting bars fit the screen', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'This test uses Android-style touch emulation.');
        await page.setViewportSize({ width: 390, height: 800 });
        await page.goto(origin + '/?example=default.toml');
        await welcome(page).tap();
        const text = active(page).locator('.ProseMirror').first();
        await text.tap();
        await page.keyboard.type('Some words to format');

        // Format opens as rows of buttons, not a column.
        const panes = page.getByRole('navigation', { name: 'Panes' });
        await panes.getByRole('button', { name: 'Format text' }).tap();
        const format = page.getByRole('toolbar', { name: 'Text formatting' });
        await expect(format).toBeVisible();
        const size = await format.boundingBox();
        expect(size.width).toBeGreaterThan(size.height);
        await page.keyboard.press('Escape');
        await expect(format).toHaveCount(0);

        // The bar for selected text appears underneath (away from the OS popup), stays whole,
        // and doesn't make the text scroll sideways.
        await text.press('ControlOrMeta+Shift+ArrowLeft');
        const bar = page.getByRole('toolbar', { name: 'Selection formatting' });
        await expect(bar).toBeInViewport({ ratio: 1 });
        const selectionBottom = () =>
            page.evaluate(() => window.getSelection().getRangeAt(0).getBoundingClientRect().bottom);
        expect((await bar.boundingBox()).y).toBeGreaterThanOrEqual(await selectionBottom());
        const skin = active(page).locator('#workskin');
        expect(await skin.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
        await bar.locator('.i-bubble-expand button').last().tap();
        await expect(bar.locator('.i-bubble-row')).not.toHaveCount(1);
        await expect(bar).toBeInViewport({ ratio: 1 });
        expect((await bar.boundingBox()).y).toBeGreaterThanOrEqual(await selectionBottom());
        expect(await skin.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    });

    test('Sections and Nodes keep the chapter title bar and its chapter actions', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'This test uses Android-style touch emulation.');
        await page.setViewportSize({ width: 320, height: 760 });
        await page.goto(origin);
        await welcome(page).tap();

        const top = toolbar(page);
        const work = active(page);
        const panes = page.getByRole('navigation', { name: 'Panes' });
        const chapter = top.getByRole('button', { name: /^Chapter:/ });
        const chapters = page.getByRole('dialog', { name: 'Chapter', exact: true });
        const more = top.getByRole('button', { name: 'More', exact: true });
        const moreDialog = page.getByRole('dialog', { name: 'More', exact: true });
        const checkRows = async () => {
            for (const width of [320, 360, 390]) {
                await page.setViewportSize({ width, height: 760 });
                expect((await top.boundingBox()).height).toBeLessThanOrEqual(53);
                expect((await panes.boundingBox()).height).toBeLessThanOrEqual(61);
                const box = await chapter.boundingBox();
                expect(box.width).toBeGreaterThanOrEqual(44);
                expect(box.x + box.width).toBeLessThanOrEqual(width);
            }
        };

        await panes.getByRole('button', { name: 'Sections' }).tap();
        await expect(work.locator('.simple-editor')).toBeVisible();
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
        await expect(work.locator('.simple-editor')).toBeVisible();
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

        const place = (name) => panes.getByRole('button', { name }).boundingBox();
        const before = await place('Sections');
        await panes.getByRole('button', { name: 'Page' }).tap();
        await expect(work.getByRole('textbox', { name: 'Chapter title', exact: true })).toHaveValue(
            repeatedTitle
        );
        // The bar's buttons stay put from one pane to the next.
        expect(await place('Sections')).toEqual(before);
        await checkRows();
        const lastPlace = await place('Sections');

        await more.tap();
        const views = moreDialog.getByRole('group', { name: 'Editor view' });
        await views.getByRole('button', { name: 'Nodes' }).tap();
        await expect(views.getByRole('button', { name: 'Nodes' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await panes.getByRole('button', { name: 'Nodes' }).tap();
        await expect(work.locator('.module-list-container')).toBeVisible();
        await checkRows();
        // The list fits the screen, and its switch keeps its size.
        expect(await work.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        expect(await place('Graph')).toEqual(lastPlace);
        const scopes = work.getByRole('group', { name: 'Nodes to list' });
        const full = await scopes.boundingBox();
        await scopes.getByRole('button', { name: 'Selected' }).tap();
        expect(await scopes.boundingBox()).toEqual(full);
        await scopes.getByRole('button', { name: 'Full' }).tap();
        await panes.getByRole('button', { name: 'Graph' }).tap();
        await expect(work.locator('.react-flow__node').first()).toBeVisible();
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

test('desktop: works, views, saving and work files are directly available', async ({ page }) => {
    await page.goto(origin + '/?example=default.toml');
    await welcome(page).click();
    const top = toolbar(page);
    const tool = (name) => top.getByRole('button', { name, exact: true });
    for (const name of ['New work', 'Undo', 'Redo', 'Post']) await expect(tool(name)).toBeVisible();
    await expect(tool('More')).toHaveCount(0);
    await expect(top.getByRole('tablist', { name: 'Open works' })).toBeVisible();

    const sidebar = page.getByRole('complementary', { name: 'Works and settings' });
    await expect(sidebar.getByRole('heading', { name: 'Works', exact: true })).toBeVisible();
    await expect(sidebar.getByRole('list', { name: 'Chapters' })).toBeVisible();

    await tool('New work').focus();
    await page.keyboard.press('Enter');
    await expect(top.getByRole('tab', { name: 'Untitled' })).toHaveAttribute(
        'aria-selected',
        'true'
    );
    await editor(page).click();
    await page.keyboard.type('Desktop toolbar proof');
    await expect(top.getByRole('status')).toHaveText('Saved');
    await top.getByRole('button', { name: /^Saved/ }).click();
    const versions = page.getByRole('dialog', { name: 'Version history' });
    await expect(versions).toBeVisible();
    await versions.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(versions).toBeHidden();

    // The work file comes from the Post panel, in other formats too.
    await tool('Post').click();
    const panel = page.getByRole('dialog', { name: 'Post' });
    const capture = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Download work file' }).click();
    const exported = await capture;
    expect(exported.suggestedFilename()).toMatch(/\.toml$/);
    const source = await readFile(await exported.path());
    expect(source.toString('utf8')).toContain('Desktop toolbar proof');
    await panel.getByRole('button', { name: 'Download as another format' }).click();
    const jsonCapture = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'JSON (.json)' }).click();
    expect((await jsonCapture).suggestedFilename()).toMatch(/\.json$/);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    await tool('New work').click();
    await expect(editor(page)).not.toContainText('Desktop toolbar proof');
    const chooseFile = page.waitForEvent('filechooser');
    await sidebar.getByRole('button', { name: 'More ways to add works' }).click();
    await page.getByRole('menuitem', { name: 'Import a file…' }).click();
    await (
        await chooseFile
    ).setFiles({
        name: exported.suggestedFilename(),
        mimeType: 'application/toml',
        buffer: source,
    });
    await expect(editor(page)).toContainText('Desktop toolbar proof');
});

test('desktop: the preview header keeps its place through views, sites and manual updates', async ({
    page,
}) => {
    await page.goto(origin + '/?example=default.toml');
    await welcome(page).click();
    const top = toolbar(page);
    const view = (name) =>
        top.getByRole('group', { name: 'Editor view' }).getByRole('button', { name });
    const sidebar = page.getByRole('complementary', { name: 'Works and settings' });
    const chapters = sidebar.getByRole('list', { name: 'Chapters' });
    const bar = page.getByRole('group', { name: 'Preview controls' });
    const output = bar.getByRole('combobox', { name: 'What to preview' });
    const update = bar.getByRole('button', { name: 'Update', exact: true });
    const options = bar.getByRole('button', { name: 'Preview options' });
    const status = page.getByRole('contentinfo', { name: 'Status' });
    const choose = async (name) => {
        await options.click();
        await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
    };
    const checkFit = async () => {
        const result = await bar.evaluate((layout) => {
            const box = layout.getBoundingClientRect();
            return {
                overflow: layout.scrollWidth - layout.clientWidth,
                height: box.height,
                right: box.right,
                controls: [...layout.querySelectorAll('button, select')].map((control) => {
                    const rect = control.getBoundingClientRect();
                    return { left: rect.left, right: rect.right };
                }),
            };
        });
        expect(result.overflow).toBeLessThanOrEqual(0);
        for (const [index, { left, right }] of result.controls.entries()) {
            expect(right).toBeLessThanOrEqual(result.right);
            if (index) expect(left).toBeGreaterThanOrEqual(result.controls[index - 1].right);
        }
        return result.height;
    };

    const height = await checkFit();
    await expect(bar).toContainText('AO3');
    await expect(update).toHaveCount(0);
    await choose('Live update');
    await expect(update).toBeVisible();
    await expect(status.getByRole('button', { name: 'Live update off' })).toBeVisible();
    expect(await checkFit()).toBe(height);
    await status.getByRole('button', { name: 'Live update off' }).click();
    await expect(update).toHaveCount(0);

    // Split adds the sections beside the same page.
    await view('Split').click();
    await expect(page.locator('.simple-editor')).toBeVisible();
    await expect(output.locator('option:checked')).toHaveText('Finished page');
    expect(await checkFit()).toBe(height);

    await sidebar.getByRole('button', { name: 'Add chapter', exact: true }).click();
    await expect(chapters.getByRole('button', { name: 'Chapter 2', exact: true })).toHaveAttribute(
        'aria-current',
        'true'
    );
    const longTitle =
        'This is a deliberately long chapter title that should not widen the sidebar or the toolbar';
    await page.getByRole('textbox', { name: 'Chapter title', exact: true }).fill(longTitle);
    await expect(
        chapters.getByRole('button', { name: 'Chapter 2: ' + longTitle, exact: true })
    ).toBeVisible();
    expect(await sidebar.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);

    await page.setViewportSize({ width: 701, height: 850 });
    await checkFit();
    await top.getByRole('button', { name: 'Close Works and settings' }).click();
    await checkFit();
    expect(await top.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.setViewportSize({ width: 1536, height: 900 });
    await top.getByRole('button', { name: 'Open Works and settings' }).click();

    // Examining one node, and back.
    await chapters.getByRole('button', { name: 'Chapter 1', exact: true }).click();
    const moduleId = await output.locator('optgroup > option').first().getAttribute('value');
    await output.selectOption(moduleId);
    const examining = page.getByRole('group', { name: 'Examining one node' });
    await expect(examining).toContainText('1. Chapter text');
    await examining.getByRole('button', { name: 'Source' }).click();
    await expect(page.locator('.data-preview-text')).toContainText('<p>');
    await examining.getByRole('button', { name: 'Back to the finished page' }).click();
    await expect(output).toHaveValue('output');
    await output.selectOption(moduleId);
    await chapters.getByRole('button', { name: 'Chapter 2: ' + longTitle, exact: true }).click();
    await expect(output).toHaveValue('output');
    await expect(examining).toHaveCount(0);

    // With Live update off, a chapter that hasn't been rendered says so.
    await choose('Live update');
    await sidebar.getByRole('button', { name: 'Add chapter', exact: true }).click();
    await expect(page.getByText('Update the preview to see the selected chapter.')).toBeVisible();
    await update.click();
    await expect(page.getByText('Update the preview to see the selected chapter.')).toBeHidden();
    await choose('Live update');

    await choose('wafrn');
    await expect(sidebar.getByRole('list', { name: 'Posts' })).toBeVisible();
    await expect(bar).toContainText('wafrn');
    await view('Page').click();
    await active(page).getByRole('button', { name: 'Edit in Split' }).click();
    await expect(page.locator('.simple-editor')).toBeVisible();
    await choose('Archive of Our Own');
    await expect(chapters).toBeVisible();

    await view('Nodes').click();
    await expect(page.locator('.module-list-container')).toBeVisible();
    await expect(output.locator('option:checked')).toHaveText('Finished page');
    await checkFit();
});

test('desktop: every view can change chapter with the sidebar closed', async ({ page }) => {
    await page.goto(origin + '/?example=default.toml');
    await welcome(page).click();
    const top = toolbar(page);
    const view = (name) =>
        top.getByRole('group', { name: 'Editor view' }).getByRole('button', { name });
    const heading = page.locator('.eo3-chapter-menu');
    const picker = page.getByRole('button', { name: /^Go to another chapter \(now/ });
    const choose = (name) => page.getByRole('menuitemcheckbox', { name, exact: true }).click();
    await top.getByRole('button', { name: 'Close Works and settings' }).click();

    // On the page, from the chapter's heading.
    await expect(picker).toHaveCount(0);
    await heading.click();
    await page.getByRole('menuitem', { name: 'Add chapter' }).click();
    await expect(heading).toHaveText('Chapter 2');
    await heading.focus();
    await page.keyboard.press('Enter');
    await expect(
        page.getByRole('menuitemcheckbox', { name: 'Chapter 2', exact: true })
    ).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(heading).toHaveText('Chapter 1');

    // Beside "Sections" and "Nodes".
    await view('Split').click();
    await expect(picker).toHaveText('Chapter 1');
    await picker.click();
    await choose('Chapter 2');
    await expect(picker).toHaveText('Chapter 2');
    await expect(heading).toHaveText('Chapter 2');
    await expect(page.getByRole('region', { name: 'Chapter 2 contents' })).toBeVisible();
    await view('Nodes').click();
    await expect(picker).toHaveText('Chapter 2');
    await picker.click();
    await choose('Chapter 1');
    await expect(picker).toHaveText('Chapter 1');
    await expect(heading).toHaveText('Chapter 1');

    // A site whose page has no chapter heading: in the preview's header.
    await view('Page').click();
    await page.getByRole('button', { name: 'Preview options' }).click();
    await choose('wafrn');
    const posts = page.getByRole('button', { name: /^Go to another post \(now/ });
    await expect(posts).toHaveText('Post 1');
    await posts.click();
    await choose('Post 2');
    await expect(posts).toHaveText('Post 2');
});

test('desktop: the view switch works with the keyboard and follows the window to a phone', async ({
    page,
}) => {
    await page.goto(origin + '/?example=default.toml');
    await welcome(page, 'Nodes').click();
    const top = toolbar(page);
    const views = page.getByRole('group', { name: 'Editor view' });
    const view = (name) => views.getByRole('button', { name });
    await expect(view('Nodes')).toHaveAttribute('aria-pressed', 'true');
    await view('Nodes').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(view('Split')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(view('Split')).toBeFocused();
    await expect(view('Split')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.simple-editor')).toBeVisible();
    await expect(page.locator('.react-flow')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(view('Page')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.simple-editor')).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(views).toHaveCount(0);
    const more = top.getByRole('button', { name: 'More', exact: true });
    await more.click();
    await expect(view('Page')).toHaveAttribute('aria-pressed', 'true');
    await view('Split').click();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(page.locator('.simple-editor')).toBeVisible();
    await page.setViewportSize({ width: 1536, height: 900 });
    await expect(view('Split')).toHaveAttribute('aria-pressed', 'true');
});

test('desktop: the Post panel follows a chapter from copied to posted to edited', async ({
    page,
    browserName,
}) => {
    test.skip(browserName !== 'chromium', 'This test uses the browser clipboard.');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(origin + '/?example=default.toml');
    await welcome(page).click();
    const post = toolbar(page).getByRole('button', { name: 'Post', exact: true });
    const panel = page.getByRole('dialog', { name: 'Post' });
    const chapter = panel.getByRole('region', { name: 'Chapter 1' });
    const skin = panel.getByRole('region', { name: 'Work Skin' });
    const row = page
        .getByRole('list', { name: 'Chapters' })
        .getByRole('button', { name: /^Chapter 1(:|$)/ });

    await post.click();
    await expect(skin).toContainText('Not posted');
    await skin.getByRole('button', { name: 'Copy CSS' }).click();
    await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toContain('#workskin');
    await chapter.getByRole('button', { name: 'Copy HTML' }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('<p');
    await expect(chapter).toContainText('Copied, not marked as posted');
    await chapter.getByRole('button', { name: 'Mark as posted' }).click();
    await expect(chapter).toContainText(/Posted \d{4}-\d\d-\d\d/);
    await expect(skin).toContainText('Same as when you last posted');
    await page.keyboard.press('Escape');
    await expect(row).toHaveAccessibleDescription(/^Posted/);

    await editor(page).click();
    await page.keyboard.type('Changed after posting. ');
    await expect(row).toHaveAccessibleDescription('Edited since you posted it');
    await post.click();
    await expect(chapter).toContainText('Edited since you last posted');
    await chapter.getByRole('button', { name: 'It isn’t posted' }).click();
    await expect(chapter).not.toContainText('Edited since');
    await expect(chapter.getByRole('button', { name: 'Mark as posted' })).toBeVisible();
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
        await welcome(page).click();
        const top = toolbar(page);
        if (width <= 700) {
            await top.getByRole('button', { name: 'More', exact: true }).click();
            await page.getByRole('button', { name: 'New work', exact: true }).click();
        } else {
            await top.getByRole('button', { name: 'New work', exact: true }).click();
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
        await top.getByRole('button', { name: 'Post', exact: true }).click();
        const copy = page.getByRole('button', { name: 'Copy HTML', exact: true });
        await copy.click();
        await expect
            .poll(() => page.evaluate(() => navigator.clipboard.readText()))
            .toContain(`<p>${lastLine}</p>`);
    });
}
