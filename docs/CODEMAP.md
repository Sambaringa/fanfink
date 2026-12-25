# fanf.ink codebase map

A guide to where things live and what to edit, so you can make a change after reading two or
three files instead of twenty. Paths are relative to the repo root. Read
[AGENTS.md](../AGENTS.md) for commands and conventions first.

**Keep this map current.** When you add, move or delete a file, or a feature starts touching
new files, update the matching section here in the same commit.

-   [1. The big picture](#1-the-big-picture)
-   [2. Directory guide](#2-directory-guide)
-   [3. Feature index](#3-feature-index): what each feature touches
-   [4. Recipes](#4-recipes): step-by-step for common changes
-   [5. Invariants and traps](#5-invariants-and-traps)
-   [6. Tests](#6-tests)

## Offline editor

-   `scripts/build-offline.mjs` runs last and hashes the final editor HTML, all Vite assets (not
    maps), and the app icon. `scripts/offline-worker.js` serves only the editor navigation and
    exact static asset allowlist from a complete release. About, unknown routes, Drive or other
    APIs, remote assets, and drafts are not worker cache entries. Deploy verification checks the
    current worker, cache headers, manifest and actual bytes for every expected file.
-   `src/offline/client.ts` stages verified files one at a time after page load and an app network
    lull. Download now (sidebar, Help and about) overrides the quiet delay. An interrupted tab resumes
    missing files on the next visit. In data-saving mode it waits for Download now where the
    browser exposes that setting. `src/offline/network.ts` tracks foreground requests alongside
    resource timing; wrap future user-initiated network operations with it.
-   Don't force worker activation or reload a live editor. The previous release still works if
    a new download fails or waits. IndexedDB and its draft save status remain separate from
    offline app readiness. Users still need internet for URL imports, remote modules/images/fonts,
    live mirrors, and publishing.
-   `npm run build` then `npm run test:offline` runs the production browser smoke tests with
    Playwright Chromium and Firefox (install with `npx playwright install chromium firefox`).
    For local manual testing, use `npm exec vite preview -- --host 127.0.0.1` and a separate
    browser profile; Vite development mode intentionally never registers an offline worker.
    Before rollout, verify reopening, clipboard and downloads manually on iPad Safari.

## First load

-   The entry chunk has what the page needs; the rest loads when it's first shown: CodeMirror
    (`code-editor.tsx` wraps `code-view.tsx`; give it a `language`, or `extensions` for others),
    the node graph (`eo3.tsx`), the built-in templates (`src/groups/use-examples.ts`; don't import
    `groups/examples.ts` from the UI, it holds every template's source) and `react-dom/server`.
-   `src/ui/warm-up.ts`: `startFirstPage` asks for the AO3 target, text sections and the writing
    editor as the app starts; `warmUp` fetches the pieces above once the page is ready and the
    network is quiet, except in data-saving mode.
-   Measure with a production build. `npm run dev` serves hundreds of uncompressed files, so it
    says nothing about how fast the site loads.

## Google Drive sync

-   The Help and about panel in `src/ui/sidebar.tsx` links the static policies under `site/legal/`.
    `scripts/build-about-page.mjs` copies them into `dist/privacy/` and `dist/terms/` without
    adding them to the offline editor cache. `scripts/verify-deploy.mjs` checks the served copies.

-   [Setup and manual test](GOOGLE-DRIVE-SYNC.md). The feature is absent unless the build has
    `VITE_GOOGLE_DRIVE_CLIENT_ID`. The sidebar is the only entry point and local saving does not
    depend on it.
-   `src/drive/oauth.ts` loads Google Identity Services only after opening the sync panel and keeps
    the token in page memory. `src/drive/api.ts` uses `drive.file` and owns bounded, foreground
    network calls; Google routes and metadata never enter the offline app cache.
-   `src/drive/autosync.ts` binds the browser workspace to the confirmed Google account and
    batches saves and settings. Web Locks serialize writers, vector clocks detect independent edits,
    and only each profile’s own rolling files are overwritten, never other profiles’ files.
    `src/drive/auto-works.ts` and `src/drive/settings-sync.ts` pull and publish, preserving
    independent changes and leaving local deletions local. `src/storage/index.ts` rejects
    replacement of open or changed work. Local recovery and device preferences are not synced.
-   `test/browser/drive-sync.spec.mjs` exercises the production UI with a mocked Google service.

## 1. The big picture

```
 author edits ──▶ Document (src/document.ts)
                   modules (graph) + parts (chapters) + posting state, with undo history
                        │ evalWork()
                        ▼
                  WorkOutput: per part {content HTML, css}, workCss, cssSources (reach)
                        │ SiteTargetPlugin.export()           (src/targets/<site>/)
                        ▼
                  finished artifacts: chapter HTML, Work Skin CSS …
                        │
          PostPreview (src/ui/components/post-preview/) shows them inside the target's
          page mockup (PreviewHeader/Footer), with copy buttons and posting controls.

 storage: Document ⇄ TOML/JSON text (src/storage/versions/v1.ts) ⇄ IndexedDB (src/storage/index.ts)
          SaveController (src/storage/save-controller.ts) autosaves and keeps version history.
```

-   **Modules** are nodes in a graph. Each has a plugin (`src/plugins/`), JSON `data`, `sends`
    (ordinary inputs to other modules or to a part's output) and `namedSends` (side inputs).
-   **Parts** are the work's chapters/posts. Each part has an output pseudo-module id
    (`output` for the first, `output:<partId>` for the rest). What a part publishes is
    whatever is sent to its output.
-   **Views.** Page (default) is the finished page, written on directly; Split adds the part as
    an ordered list of sections beside it. Both derive the wiring from the order
    (`src/linear.ts`); a graph they can't express just isn't listable, and the author switches
    to Nodes, which edits the graph directly.
-   **Targets** (sites) turn evaluated output into what you paste on the site, and draw the
    preview. Built-in: AO3 (exact port of its sanitizer), wafrn, cohost (legacy). Custom sites
    are data ("profiles") turned into targets at runtime.
-   **Delivery strategies** (`src/targets/delivery/`) are the shared ways a target can ship
    CSS: one shared stylesheet (AO3 Work Skin), inline styles, a `<style>` block per post, or
    none.
-   Everything is client-side; there is no server.

## 2. Directory guide

### `src/` top level

| File                  | What it is                                                                                                                                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.tsx`           | Entry point. Opens IndexedDB (falls back to memory storage), mounts `ApplicationFrame`, `DialogHost`, `UpdateNotice`.                                                                                                                                                              |
| `document.ts`         | **The model.** `Document` (state + undo history + every edit operation), `Module`, `Part`, `ModuleGroup`, `PostedSnapshot`, `Data` classes (`HtmlData`, `CssData`, …), the evaluator (`cacheEvalModule`, `evalWork`, `eval`). Almost every feature reads or edits this file.       |
| `linear.ts`           | The simple editor's rules: `linearLayout` reads each part as an ordered list of items (modules and blocks) from the graph, or says why it can't; `applyLinearLayout` rewrites the graph from a list. Nothing is saved; `Document.linear` / `Document.applyLinearLayout` wrap them. |
| `storage-context.tsx` | React context carrying the `IStorage`.                                                                                                                                                                                                                                             |
| `globals.d.ts`        | Module declarations (`*.css`, `eo3:config` build values).                                                                                                                                                                                                                          |

### `src/plugins/` — module types

| File                                        | What it is                                                                                                                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                                  | `MODULES` registry: id → title, description, picker `category`, lazy `load()`, `managed` (hidden from "add node").                                                            |
| `source/text.tsx`                           | Text module: HTML / rich text (TipTap) / CSS / JS / plain text. Also "insert chapter break".                                                                                  |
| `source/shared-styles.tsx`                  | "All chapters" CSS module (managed; wired to every part).                                                                                                                     |
| `source/settings.tsx`, `settings-values.ts` | Settings module: a form of named values (fields + values, growable `list` fields), evaluated to a JS module `export default {…}` (`SettingsModuleData`, which keeps the fields for type hints). Fields can be written as code (`fieldsCode`, run on Apply). `SettingsForm` is reused by blocks in the simple editor. |
| `source/script.tsx`                         | Script module: TypeScript/JavaScript whose default export is text of a chosen MIME type (`outputType`); named inputs import as `./<name>`.                                                     |
| `source/script-runtime.ts`                  | `stripTypes` (TypeScript → JavaScript via sucrase, lazy) and `buildScriptProgram` (a script and its inputs → one program with its own `require`). Runs no code.                                 |
| `source/script-sandbox.ts`                  | `runScript`: runs a program in a hidden opaque-origin iframe, in a worker it makes, with a timeout.                                                                                          |
| `source/sass.tsx`, `lesscss.tsx`            | Sass and Less compilers (run on the main thread; only Svelte uses a worker).                                                                                                  |
| `source/svelte*.ts(x)`                      | Svelte 3/4/5 component and context modules; `svelte-bundler.ts` + `svelte-worker.js` compile in a worker; `svelte-preprocess.ts` strips `<script lang="ts">` types (Svelte 3/4) and compiles `<style lang="scss">`/`"sass"` (Sass loads lazily).                   |
| `source/file-data*.tsx`                     | File upload as data / data URL.                                                                                                                                               |
| `source/external-url.tsx`                   | Fetches a script or stylesheet by URL.                                                                                                                                        |
| `transform/style-inliner.tsx`               | HTML + CSS → inline styles; the algorithm is `inline-styles-core.ts` (also used by `delivery/inline.ts`).                                                                     |
| `transform/svg-to-background.tsx`           | Turns `data-background` SVGs into CSS backgrounds.                                                                                                                            |
| `transform/svgo.tsx`, `to-*.tsx`            | SVG optimizer, data URL and blob URL converters.                                                                                                                              |

### `src/storage/` — persistence

| File                      | What it is                                                                                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                | `IStorage`; `Storage` (IndexedDB `eo3_data`: `documents`, `openDocuments`, `recovery`) and `MemoryStorage` fallback; `getExampleDocument`; `recordCheckpoint`. |
| `versions/index.ts`       | Current `serialize`/`deserialize` and DB migrations (`MIGRATIONS[n]` upgrades to DB version n).                                                                |
| `versions/v1.ts`          | **The document file format** (TOML default; JSON and "pchost" variants) and DB migration 1. Every persisted `DocumentState` field is written/read here.        |
| `versions/v0.ts`, `onv1/` | Older format reader; "pchost" object notation parser/printer.                                                                                                  |
| `versions/v2.ts`          | DB migration 2: adds the `recovery` store. (Document files are still version 1.)                                                                               |
| `save-controller.ts`      | One per open work: debounced ordered autosave, retry, flush-before-close, active-time clock, version history (enable, restore, clear).                         |
| `checkpoints.ts`          | Version history data: text diffs + periodic full snapshots, hashing, reconstruction (`checkpointSource`), retention limits, `ActiveWorkClock`.                 |
| `backup.ts`               | Whole-library backup: create, validate (`parseBackup`), import as copies (remaps conflicting custom-site ids).                                                 |
| `group-file.ts`           | `.eo3group.json` format: parse/stringify a group of modules.                                                                                                   |
| `group-library.ts`        | "My groups" in localStorage.                                                                                                                                   |
| `browser-list-store.ts`   | Shared localStorage list store (used by My groups and custom sites): parse, write with readable errors, cross-tab subscription.                                |
| `example-link.ts`         | `?example=` URL parameter → bundled example id.                                                                                                                |
| `origin-migration.ts`     | `?migrate=dev.vayne.garden` or `eo3.dev`: receives a verified library backup via `postMessage` from an old domain's "moved" page and imports as copies.        |

### `src/targets/` — sites

| Path          | What it is                                                                                                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`    | **The target contract**: `SiteTargetPlugin`, `WorkExportInput/Output`, `SiteTargetPreviewProps`, `PartPosting`, `PartSizing`, `PreviewConfig`.                                                                                                                                              |
| `index.ts`    | `SITE_TARGETS` registry of built-in targets (lazy).                                                                                                                                                                                                                                         |
| `context.tsx` | `SiteTargetProvider`/`useSiteTarget` (selected target, loads built-ins or builds profile targets), `targetTitle`, `copiedKey`.                                                                                                                                                              |
| `scan-css.ts` | CSS warnings shared by inline-style targets.                                                                                                                                                                                                                                                |
| `delivery/`   | How CSS reaches a site: `shared-stylesheet.ts` (lift + merge into one sheet, part scoping), `inline.ts`, `part-css.ts` (CSS for one part in cascade order), `scope-css.ts` (preview scoping), `skin-record.ts` (recorded rules, diffs), `css-conflicts.ts`.                                 |
| `ao3/`        | AO3 target: `index.tsx` (plugin), `export.ts`, `preview-chrome.tsx` (page mockup), `diagnostics.tsx` (**own `ERRORS` registry**), `styles.scss` (mirrored AO3 CSS).                                                                             |
| `ao3/render/` | **Port of otwarchive's sanitizer and Work Skin validator.** `index.ts` pipeline; `sanitize.ts`, `paragraph-maker.ts`, `transformers.ts`, `archive-config.ts`; `css-cleaner.ts`, `css-value.ts`, `css-config.ts`; `lift-styles.ts` (style attributes → `eo3-<hash>` classes). Parity-tested. |
| `profile/`    | Custom sites: `types.ts` (`TargetProfile`, `parseProfile`, `newProfile`), `store.ts` (localStorage), `target.tsx` (`createProfileTarget`), `filter-css.ts`, `diagnostics.tsx` (own `ERRORS`).                                                                                       |
| `wafrn/`      | wafrn = a profile built from `sanitizer-config.json` (extracted from wafrn's source) + own `ERRORS`.                                                                                                                                                                                        |
| `cohost/`     | Legacy target (site closed): live renderer loader, fallback markdown renderer, header. Kept for old documents.                                                                                                                                                                       |

### `src/ui/` — the application shell

| File                                               | What it is                                                                                                                                                                                                                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.tsx` | `ApplicationFrame`: the title bar, sidebar, status bar, and one `ApplicationTab` per open work (loads it, owns its `SaveController`, error banner, version history dialog). Provides `ShellContext`. |
| `shell.tsx` | How the open work reaches the frame around it: `ShellSlot` portals its Post button, chapters, status and phone controls into places `index.tsx` provides (`slotRef`). Also `useCompact` / `isCompact` (phone-sized window). |
| `title-bar.tsx`, `title-bar.css` | `TitleBar`: work tabs, Page / Split / Nodes, undo, save status, Post; on phones the chapter title, a ⋯ menu (`PhoneMenu`) and Post. The CSS also styles the status bar. |
| `status-bar.tsx` | Along the bottom on desktops: chapter, words, size, what the site changes, Drive, Live update. |
| `works-list.tsx` | The sidebar's works: open, rename, duplicate, download, delete with time to undo. The open one lists its chapters (`components/chapter-list.tsx`) underneath. |
| `load-file.tsx`, `node-reach.ts` | Pick a work file; which parts a node feeds ("to chapters 2 and 4", what the graph lights up). |
| `eo3.tsx` | `Eo3`: the editor for one work. Render scheduling, the panes of each view (sections or node list, preview, graph), which part is open, and jumping to a module; phone layout with one pane at a time and a bar at the bottom. |
| `editor-view.tsx`, `editor-canvas-context.tsx` | Page / Split / Nodes preference (`EditorViewSwitch`, `EditorViewWelcome`; the old "simple" reads as Page); `EditorCanvasContext` supplying live Work Skin CSS and CSS-piece injection to the WYSIWYG editor. |
| `sidebar.tsx` | The fanf.ink banner (tagline, revision), the works list, three panels that open in its place — Templates, Backup and sync (Drive, backups, work files, share URL), and Help and about (guides, offline editor, legal links) — and `LanguagePicker`. |
| `language-picker.tsx` | Interface language selector (`system`, `en`, `ru`, `de`, `fr`, `es`, `zh-CN`), persisted in `localStorage` (`eo3-language`) via `I18nProvider`. |
| `dialogs.tsx`                                      | `showAlert` / `showConfirm` + `DialogHost`. **Never use native `alert/confirm/prompt`.**                                                                                                                                                                                               |
| `help.tsx`, `help-content.ts`, `help.css`          | Help dialog (`HelpHost`, opened by `openHelp(topic?)` from the phone’s ⋯ menu and the sidebar’s Help and about panel): the author guides in `docs/`, loaded as text and rendered from Markdown on demand.                                                                                                                |
| `startup-error.tsx`                                | Shown when fanf.ink can't open its storage: reload, download a backup, and only then delete everything.                                                                                                                                                                                     |
| `update-notice.tsx`                                | "fanf.ink has been updated" toast and changelog (via `util/changelog.ts`).                                                                                                                                                                                                                  |
| `group-files.ts`                                   | Pick / download group files.                                                                                                                                                                                                                                                           |
| `viewport.ts`, `opt-held.tsx`, `render-context.ts` | On-screen keyboard sizing; Alt-key hook; context to schedule a re-render.                                                                                                                                                                                                              |
| `render-inputs.ts`                                 | What a render reads from the document, by reference: tells `Eo3` when the preview is out of date while Live Update is off.                                                                                                                                                             |
| `focus-when-shown.ts`                              | `useFocusWhenShown`: focus something once a `DirPopover` is really open (menus, the picker's search field); `focusEditor`: the cursor in an editor that may still be loading; `isCoarsePointer`.                                                                                                                                                         |
| `examples.tsx`, `examples.css`                     | Examples menu. **Upstream prechoster code: don't modify.**                                                                                                                                                                                                                             |

### `src/ui/components/`

On phones (up to 700px) the title bar has the sidebar button, the open chapter (a picker with
+ New, and a separate action button per chapter), a ⋯ menu with the rest (undo, view, site, Live
update, files) and Post, which opens as a sheet. A bar at the bottom has the page's tools and the
way to Sections, or the three panes of Nodes. The sidebar takes the editor's place while open
without unmounting it.

| File                                                                                                          | What it is                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chapter-list.tsx`, `part-actions.ts` | The open work's chapters in the sidebar: select, rename, ⋯ menu (styles, split at break, move, remove), where each stands with posting. The actions themselves are in `part-actions.ts`, shared with the phone's chapter picker (`compact-chapter-picker.tsx`). |
| `part-picker.tsx`, `part-picker.css` | Changing chapter without the sidebar: `PartPicker`, the button beside "Sections" / "Nodes" (and in the preview's header in Page, for sites whose page doesn't name the chapter), and `PartMenu`, the same menu opened from the chapter's heading on the page (`partMenu` in `SiteTargetPreviewProps`, `pageHasPartMenu` on the target). |
| `ao3-import.tsx`                                                                                              | "Import existing AO3 work": paste Work Skin, then chapters.                                                                                                                                                                                                                                |
| `module-list.tsx`                                                                                             | The Nodes view's list, filtered by Selected / Scoped / Full, with what each node feeds (each module's plugin UI, sends, named sends, reorder by drag; right-click or ⋯ on a row for its actions, `rowActions` adds more).                                                                                                                                                                                                     |
| `module-picker.tsx`                                                                                           | "Add node" (and Split's "Other module types…"): search, module types by category (loading and failed-load states per row), and the "Groups and templates" level (import, My groups, templates).                                                                                  |
| `simple-editor.tsx` | Split's Sections: the open part as a list (draggable items with in-place names and ⋯ menus, "Also in chapter 4" for shared ones, blocks showing their inputs with the rest under Customize, managed styles last), "+ Add section" menu (text, styles, blocks, all module types). Shows a notice for works it can't list. |
| `inline-chapter-editor.tsx` | The WYSIWYG chapter editor inside AO3's `#workskin .userstuff`: chrome-less inline TipTap editors, live preview islands with edit popovers for blocks/custom modules, and the page's tools (Styles, Format, Insert, Work Skin CSS), which are portaled to a bar over the page or the phone's bottom bar (`toolsNode`). |
| `inline-preview-island.tsx`, `inline-template-helpers.ts`                                                     | A block or custom module shown live in the chapter: control pill, Edit popover, and in-place editing through the `data-edit-*` hooks in template output, incl. the line toolbar. Guide: `docs/inline-editing.md`.                                                                          |
| `module-graph/`                                                                                               | React Flow graph. `index.tsx` (`ModuleGraph`: nodes, edges, selection, connect, drag, grouping, right-click menus, keys, the tool bar above the canvas), `interactions.ts` (geometry for dropping, pasting and panning), `examined-mark.tsx` (the eye on the node the preview shows), `auto-layout.ts`, `group-cards.ts` (collapsed group rows and edge routing), `module-node.tsx`, `output-node.tsx`, `part-styles-node.tsx`, `group-node.tsx`, `consts.ts`.                             |
| `preview.tsx` | Preview pane: its header (what to preview, Update, and a ⋯ menu with the site, Live update and Work Skin), the bar shown while examining one node, the out-of-date notice and error actions. Puts the Post button and the status bar's contents in the frame, and wires `PostPreview` and `InlineChapterEditor` to document actions. |
| `post-preview/index.tsx` | `PostPreview`: runs the target's fallback render and `export()`, injects CSS, renders the header/footer (with optional `chapterBody` override), and works out what there is to post (`PostData`, in `post-data.ts`): every part, the shared stylesheet, sizes and issues. Also `RenderConfigEditor`. |
| `post-preview/post-panel.tsx`, `issue-list.tsx`, `size.ts` | The Post panel (Work Skin, the open chapter, the others; copy, mark as posted, split when too long, clean up unused styles) and the status bar's `StatusDetails`; what the site changes; sizes in words. |
| `post-preview/copy-to-clipboard-button.tsx`, `dark-theme-button.tsx` | Controls shared by the Post panel and target chrome. |
| `profile-editor.tsx`                                                                                          | Custom sites dialog (create/edit/import/export/delete profiles; forget retired sites' history).                                                                                                                                                                                            |
| `save-recovery.tsx`                                                                                           | `SaveStatus` (title bar), `SaveCaption` (phone), `SaveErrorBanner`, `VersionHistory` dialog.                                                                                                                                                                                                                        |
| `library-backup.tsx`                                                                                          | Backups, in the sidebar's Backup and sync panel.                                                                                                                                                                                                                                                                   |
| `action-menu.tsx`, `name-popover.tsx`                                                                         | "⋯" menus and right-click menus (`ActionMenu`, `ContextMenu`; arrow-key navigation, finger-sized on touch screens); in-app naming popover (instead of `prompt()`).                                                                                                                                                                            |
| `code-editor.tsx`, `codemirror.tsx`, `rich-editor.tsx`, `tiptap-rich-editor.tsx`                              | CodeMirror and lazy-loaded TipTap WYSIWYG editor wrappers (`card` and chrome-less `inline` variants, live Work Skin canvas, CSS pieces & selection templates, floating selection menu, Format/Styles/Link/Ruby popovers).                                                                  |
| `split-panel.tsx`, `data-preview.tsx`, `icons.tsx`, `module-status.tsx`                                       | Layout and small widgets.                                                                                                                                                                                                                                                                  |

### Other source

| Path                              | What it is                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/i18n/` | Multilingual UI infrastructure: `language.ts` (locale detection, `LOCALES`, `eo3-language` preference), `messages.ts` (`translate`, `translatePlural`, example translations), `context.tsx` (`I18nProvider`, `useI18n`), and `locales/*.json` (`en`, `ru`, `de`, `fr`, `es`, `zh-CN`). Checked by `npm run check:i18n` (`scripts/check-i18n.mjs`). |
| `src/editor/` | Framework-agnostic TipTap / ProseMirror extensions (`extensions.ts`, `ruby.ts`, `chapter-break.ts`, `ao3-attributes.ts`), HTML boundary conversion (`html-sync.ts`), live canvas CSS scoping (`canvas-css.ts`), built-in styles (`css-pieces.ts`, all plain style data), the style template language and field forms (`style-template.ts`), inline templates as editor nodes (`inline-template.ts`, e.g. Translate on hover), Document style wiring (`work-styles.ts`), and line reads/writes on a text input's source for line-mapped blocks (`source-lines.ts`). |
| `src/uikit/`                      | Upstream widget kit; for the app's frame use `shell.css` (pane headers, icon buttons, `.shell-button`), `Segmented` and `Modal` (a dialog, or a sheet on phones). Also `Button` (async `run`), `DirPopover` (anchored modal popover), text field, checkbox, springs; eo3's `Select`, `ColorPicker`/`ColorPickerPanel` (react-colorful), `FileButton`, and `controls.css` (`.uikit-action` buttons, `.uikit-text-area`).                                                                                                                                                                                                         |
| `src/util/`                       | `hash.ts` (fnv1a36), `lazy.ts`, `split-html.ts` (chapter splitting), `download.ts`, `changelog.ts`, `word-count.ts` (`countWords`, `workWordCount`: version labels and the AO3 mockup's word count).                                                                                                                       |
| `src/groups/examples.ts`          | Built-in example groups (letters, chat, all 14 workskins) offered as Blocks in Split and Templates in "Add node"; `exampleGroupDescription`.                                                                                                                                                                     |
| `assets/examples/`                | Bundled example documents (`index.json` lists them; `workskins.json` is the workskin gallery catalog).                                                                                                                                                                                                                     |
| `assets/workskins/`               | Source of the 14 workskin examples: Svelte components, `writing.js` parser, `examples.mjs`, `styles/`.                                                                                                                                                                                                                     |
| `site/`                           | Static pages for `fanf.ink`: `site/about/` (About & Workskin Gallery) and `site/404.html`. `site/legacy/` is the old domain `eo3.dev`: a "moved" page that hands saved works to fanf.ink.                                                                                                                                  |
| `scripts/`                        | Build & deploy: workskin TOML documents, localized example asset copy, one dictionary per language (`copy-example-assets.mjs`), i18n dictionary validation (`check-i18n.mjs`), previews, gallery and writing lab, `dist/about/` (`build-about-page.mjs`), and live deploy checks (`verify-deploy.mjs`, `verify-legacy-deploy.mjs`). |
| `wrangler.jsonc`                  | Cloudflare Workers deploy config for `fanf.ink`; `wrangler.legacy.jsonc` deploys `site/legacy/` to `eo3.dev`. Both run by `.github/workflows/deploy.yml`.                                                                                                                                                                  |
| `vite.config.js`                  | Build: node-module string/bundle plugins, Svelte runtime trees, `eo3:config` virtual module.                                                                                                                                                                                                                               |
| `docs/design/publishing-model.md` | Design of works/parts/targets/delivery. `docs/screenshots/`: README screenshots. `PROGRESS.md`: hand-off log. `docs/style-packs.md`, `group-settings.md`, `inline-editing.md` are also shown in the app's Help.                                                                                                                                                                                                              |

## 3. Feature index

Each entry: the files that implement it (most important first), its tests, and where to start.

### Module graph and evaluation

-   **Files:** `src/document.ts` (`cacheEvalModule`, `evalModuleInputs`, `evalWork`, `eval`),
    `src/plugins/index.ts`, `src/ui/eo3.tsx` (`renderPreview`, debounce, `stale`, `openModule`),
    `src/ui/render-inputs.ts`, `src/ui/components/preview.tsx` (errors, out-of-date notice),
    `src/ui/components/module-list.tsx`, `src/ui/components/module-graph/`.
-   **Copy and remove:** `copyModules`, `insertCopies` and `removeModules` in `document.ts`. Copies
    keep the links among themselves and lose the rest, so a copy never changes the page by itself.
-   **Examine output:** `Eo3#examine` points the preview at one node (`render.target`);
    `ExamineBar` in `preview.tsx` and `ExaminedMark` show it.
-   **Tests:** `test/document/*`, `test/ui/graph-interactions.test.ts`, `test/ui/node-reach.test.ts`,
    `test/browser/graph.spec.mjs` (menus, dragging, connecting and keys in a real browser).
-   **Start:** evaluation semantics → `document.ts`; how the editor shows modules →
    `module-list.tsx`; the graph → `module-graph/index.tsx`.

### Parts (chapters/posts)

-   **Files:** `src/document.ts` (`Part`, `addPart`, `addPartWithText`, `movePart`,
    `removePart`, `partStyles`, `updatePart`, `modulesWiredToNewPart`),
    `src/ui/components/chapter-list.tsx`, `src/ui/components/module-graph/output-node.tsx` and
    `part-styles-node.tsx`, `auto-layout.ts` (one output per part), `src/storage/versions/v1.ts`
    (`parts` in files).
-   **Tests:** `test/document/parts.test.ts`.
-   **Labels** ("Chapter", "Post") come from the target's `partLabel`.

### "All chapters" shared styles

-   **Files:** `src/plugins/source/shared-styles.tsx`, `src/document.ts` (`ensureSharedStyles`,
    `sharedStylesReach`, `moduleDescription`), `v1.ts` (`sharedStyles`).
-   **Tests:** `test/document/shared-styles.test.ts`.

### Splitting long chapters and chapter breaks

-   **Files:** `src/util/split-html.ts` (`splitHtml`, `splitHtmlAtMarker`, `SPLIT_MARKER`),
    `src/document.ts` (`splittableContent`, `splitPart`), `src/ui/components/preview.tsx`
    (`splitPart` helper), `post-preview/post-panel.tsx` (size warning), `part-actions.ts`
    ("Split at chapter break"), `src/plugins/source/text.tsx` ("insert chapter break", both
    editors).
-   **Tests:** `test/util/split-html.test.ts`, split cases in
    `test/document/groups-and-splitting.test.ts`.
-   **Limit** comes from the target's `partMaxChars`.

### Page and Split, blocks and Settings

-   **Files:** `src/linear.ts` (rules, read and write), `src/document.ts` (`linear`,
    `applyLinearLayout`, `setGroupInputs`, `instantiateGroupFile`, `GroupInput`),
    `src/ui/components/simple-editor.tsx`, `src/ui/editor-view.tsx`, `src/ui/eo3.tsx`,
    `src/ui/index.tsx` (title bar, welcome), `src/plugins/source/settings*.ts(x)`,
    `v1.ts` and `group-file.ts` (group `inputs`).
-   **Tests:** `test/document/linear.test.ts` (rules, rewiring, inputs round trip, every bundled
    AO3 example has a layout).
-   **Rules:** sources send to their part; a `transform.*` module takes everything above it back
    to the previous transform; a block (group) is wired through its sinks; managed modules are
    pinned and left alone. Group `inputs` pick the members a block shows up front. An item
    listed in several parts is a mirror: one module or group sending to each of those parts.
    `applyLinearLayout` orders modules by merging the parts' lists and throws
    `LinearOrderError` when mirrors are in opposite orders. `Document.removePartAndContent`
    removes a part with the items only it lists.

### Editing blocks in the chapter (`data-edit-*` hooks)

-   **Files:** `src/ui/components/inline-preview-island.tsx` (clicks, in-place editors, line
    toolbar), `inline-template-helpers.ts` (which elements resolve to what; writing values
    back), `src/editor/source-lines.ts` (line model of a text input), `inline-chapter-editor.css`,
    `src/targets/ao3/render/sanitize.ts` (`preserveEditorMarkers`: kept in the preview,
    stripped on export).
-   **Tests:** `test/ui/inline-template-editing.test.ts`, `test/ui/inline-line-editing.test.ts`,
    `test/editor/source-lines.test.ts`.
-   **Rule:** this is a public format for template authors (`docs/inline-editing.md`). Add
    attributes rather than changing what existing ones mean.

### TypeScript, scripts and typed data

-   **Files:** `src/plugins/source/script.tsx`, `script-runtime.ts`, `script-sandbox.ts`,
    `text.tsx` (TypeScript mode), `svelte-worker.js` (`stripScriptTypes`), `src/document.ts`
    (`canonicalMime`, `textData`, `PlainTextData.into` MIME fallback, `isCssModule`),
    `file-data.tsx` (text mode typed by MIME), `settings*.ts(x)` (lists, fields as code).
-   **Tests:** `test/plugins/script.test.ts`, `test/ui/settings.test.ts`.
-   **Rules:** user code never runs in eo3's own origin: use `runScript`. Data's `typeId` is
    its MIME type; make text with `textData(mime, contents)` so it gets the right class.
-   **Guide:** `docs/group-settings.md`.

### Styles and style packs (✦ Styles)

-   **Files:** `src/editor/css-pieces.ts` (built-ins), `style-template.ts` (template language:
    fields, `{{#if}}`, `{{#lines}}`, reading values back), `inline-template.ts` (inline-template
    node, found by class), `src/storage/style-file.ts` (`.eo3styles.json` format, `fields`),
    `style-library.ts`, `src/ui/components/tiptap-rich-editor.tsx` (`StylesPopover`,
    `StyleFieldsPopover`), `style-library-modal.tsx` (create, fields editor, syntax help, copy a
    built-in), `style-swatch.tsx`.
-   **Tests:** `test/editor/style-template.test.ts` (every built-in passes the user pack checks;
    a user inline template round-trips), `test/ui/rich-editor.test.ts`.
-   **Rule:** built-ins must stay ordinary style data. If a new built-in needs something the
    format can't express, extend the format (and `docs/style-packs.md`) instead of special-casing
    it in the editor.
-   **Guide:** `docs/style-packs.md`.

### Groups and My groups

-   **Files:** `src/document.ts` (`ModuleGroup`, `canGroup`, `createGroup`, `renameGroup`,
    `ungroup`, `groupFile`, `insertGroupFile`), `src/ui/components/module-graph/group-cards.ts`,
    `group-node.tsx`, `index.tsx` (selection, drag, `groupActions`), `src/storage/group-file.ts`,
    `group-library.ts`, `src/ui/group-files.ts`, `src/ui/components/module-picker.tsx`
    (Groups level), `src/groups/examples.ts`.
-   **Tests:** `test/document/groups-and-splitting.test.ts`, `test/ui/group-cards.test.ts`,
    `test/ui/group-drag.test.ts`, `test/ui/module-picker.test.ts`,
    `test/storage/browser-libraries.test.ts`.

### AO3 output (sanitizer port, Work Skin)

-   **Files:** `src/targets/ao3/render/*` (the port), `src/targets/ao3/export.ts`,
    `src/targets/delivery/shared-stylesheet.ts`, `lift-styles.ts`, `src/targets/ao3/diagnostics.tsx`.
-   **Tests:** `test/ao3-parity/` (against real Ruby), `test/ao3/*`.
-   **Rules:** see "AO3 parity tests" in AGENTS.md. Add cases to `cases.json`, regenerate,
    never hand-edit `expected.json`.

### AO3 preview page (mockup, title/author)

-   **Files:** `src/targets/ao3/preview-chrome.tsx`, `src/targets/ao3/styles.scss`,
    `src/ui/components/post-preview/*`.
-   Copy buttons (`copy-to-clipboard-button.tsx`) report a copy, and start the posting
    reminders, only once the browser confirms it; a refused copy shows the text to copy by
    hand. Tests: `test/ui/copy-button.test.ts`.
-   The mockup has no work details box (tags, dates, stats): those could only be made-up
    examples.
-   The mockup holds the page only: copying, sizes and posting are in the Post panel. Tests:
    `test/ui/ao3-preview-chrome.test.ts`.
-   The chapter title is edited in place too (`onPartTitleChange`), like the title and byline.
    "Chapter 2" before it opens the menu of chapters (`partMenu`).
-   The work title and byline are edited in place in the AO3 mockup (`PrefaceField` in
    `preview-chrome.tsx`, via `onWorkTitleChange` / `onAuthorChange` in
    `SiteTargetPreviewProps`). They come from the document, not from the render, so they
    update even with Live Update off. The author is only editable there.

### Posting state, skin record, crossposting

-   **Files:** `src/document.ts` (`setPartPosted`, `cleanupUnusedSkinRules`,
    `pruneImportedSkinRules`, `forgetTargetPostingState`, per-target maps),
    `src/ui/components/post-preview/index.tsx` (builds `PostData`),
    `post-panel.tsx`, `src/targets/delivery/skin-record.ts`, `chapter-list.tsx` (dots),
    `v1.ts` (`LEGACY_TARGET` migration).
-   **Tests:** `test/document/parts.test.ts` ("crossposting"), `test/ao3/export.test.ts`,
    `test/ui/post-panel.test.ts`, `test/browser/ux-pass.spec.mjs` (copied, posted, edited).

### Importing an existing AO3 work

-   **Files:** `src/ui/components/ao3-import.tsx`, `src/document.ts` (`importWorkSkin`,
    `importChapter`).
-   **Tests:** `test/ao3/export.test.ts`, `test/document/parts.test.ts`.

### Custom sites (profiles) and wafrn

-   **Files:** `src/targets/profile/*`, `src/ui/components/profile-editor.tsx`,
    `src/ui/components/preview.tsx` (sites in the ⋯ menu), `src/targets/context.tsx`,
    `src/targets/wafrn/*`.
-   **Tests:** `test/targets/profile.test.ts`, `test/wafrn-parity/`.

### Saving, version history, backups

-   **Files:** `src/storage/save-controller.ts`, `checkpoints.ts`, `index.ts`, `backup.ts`,
    `versions/v2.ts`; UI in `src/ui/components/save-recovery.tsx` (title bar status, what changed per version, error
    banner, version history dialog), `library-backup.tsx`, `src/ui/index.tsx`
    (the save status opens them; `ApplicationTab` creates the controller and flushes on
    hide/blur/close), `src/ui/startup-error.tsx`.
-   A work's local revision comes from the same IndexedDB read as its contents.
    Autosave checks that revision and writes in one transaction. If a different tab
    changed or deleted the original, save a labeled conflict copy and keep editing
    in place under its new ID. Older rows need no migration. Recovery writes check
    their baseline too; database upgrades close old connections without reloading
    an open editor.
-   **Tests:** `test/storage/*`, `test/ui/save-recovery.test.ts`,
    `test/ui/save-lifecycle.test.ts`, `test/ui/library-errors.test.ts`,
    `test/ui/startup-error.test.ts`.
-   Backup validation and conflicting-site remapping use `checkpointSources` to restore history
    in one pass; `checkpointSource` restores one selected revision from its nearest snapshot.

### Examples and workskin gallery

-   `assets/workskins/examples.mjs` holds sample writing and optional per-field Settings
    metadata; `scripts/workskin-documents.mjs` carries it into generated documents and groups.
-   `assets/workskins/writing-help.mjs` holds per-example syntax help and shared appearance
    fields. `styles/appearance.css` supplies AO3-compatible size, width, and font variants.
    The generator stores help in text module data; `src/plugins/source/text.tsx` and
    `text.css` display the Writing help disclosure in both editor views.
    `scripts/export-workskin-examples.mjs` includes the syntax examples in downloaded guides.

-   **Files:** `assets/examples/*` (documents), `assets/workskins/*` (source),
    `scripts/*workskin*`, `scripts/build-writing-lab.mjs`, `src/groups/examples.ts`,
    `src/storage/example-link.ts`, `src/ui/examples.tsx` (upstream, don't modify).
-   **Tests:** `test/examples/*`.
-   **Workflow:** edit `assets/workskins`, run `node scripts/build-workskin-documents.mjs`,
    then the export script (part of `npm run build`).

### Help (in-app guides)

-   **Files:** `src/ui/help-content.ts` (`HELP_TOPICS`, Markdown rendering, link handling,
    `openHelp`), `src/ui/help.tsx` (`HelpHost`, mounted in `src/index.tsx`), `help.css`; entry
    points in `src/ui/index.tsx` (phone’s ⋯ menu, in `title-bar.tsx`) and `src/ui/sidebar.tsx` (Help and about).
-   **Tests:** `test/ui/help.test.ts` (every guide loads and renders).
-   **Rule:** the guides are the files in `docs/`, written for authors. Links between them
    open in Help; other relative links open the file on GitHub. To add a guide, add the file
    and an entry to `HELP_TOPICS`.

### Update notice

-   **Files:** `src/ui/update-notice.tsx`, `src/util/changelog.ts`.
-   **Tests:** `test/util/changelog.test.ts`.

### Phone layout

-   **Files:** `src/ui/eo3.tsx` (`compactLayout`, 700px query), `src/ui/index.css`,
    `src/ui/viewport.ts`, `src/ui/eo3.scss`.

## 4. Recipes

### Add a field to the work (saved with it)

1. `src/document.ts`: add it to `DocumentState` (optional if older files lack it), default it in
   `init()` and the initial history entry, add a getter and an edit method that calls
   `pushHistoryState` with a `ChangeType` (add one if it needs its own undo coalescing).
2. `src/storage/versions/v1.ts`: write it in `serializeV1` (omit when default) and read it in
   `deserializeV1` with a default for older files. Never change existing fields
   incompatibly; documents stay version 1.
3. If it holds target ids, also remap it in `src/storage/backup.ts` (`remapTargets`).
4. Test a round trip in `test/document/`.

### Add a module type

1. Create `src/plugins/source/<name>.tsx` (or `transform/`) exporting a `ModulePlugin`:
   `id`, `component`, `initialData`, `description`, `eval` returning a `Data` subclass.
2. Register it in `src/plugins/index.ts` (`MODULES`) with a `category` (where "add node"
   lists it; category titles and order are in `module-picker.tsx`). Its data interface is
   saved in files: keep it backwards compatible forever.
3. If it outputs CSS before rendering matters (splitting, styles detection), see
   `isCssModule` in `document.ts`.

### Add a built-in site target

1. Create `src/targets/<site>/index.tsx` exporting a `SiteTargetPlugin` (see `types.ts`).
   Prefer building it as a profile (`createProfileTarget`, like `wafrn/`) if a declarative
   sanitizer is enough.
2. Give it its own `diagnostics.tsx` with an `ERRORS` registry (don't share registries).
3. Register it in `src/targets/index.ts`.
4. Add tests under `test/targets/`.

### Change how CSS is delivered

`src/targets/delivery/` holds the strategies; targets call them from `export()`. CSS order
matters: use `partCss()` to get one part's CSS in graph order.

### Change the AO3 sanitizer port

Edit `src/targets/ao3/render/`, add inputs to `test/ao3-parity/cases.json`, run
`npm run test:ao3-update -- --force` (Ruby ≥ 3.3) and `npm test`. Keep Ruby regex semantics.

### Add a dialog, menu or confirmation

Use `showAlert`/`showConfirm` (`src/ui/dialogs.tsx`), `ActionMenu`, `NamePopover`, or `Modal`
(`src/uikit/modal.tsx`). Never `alert/confirm/prompt`. To put
focus inside a `DirPopover` when it opens, use `useFocusWhenShown` (its dialog opens a frame
or two after `open` turns true).

### Change autosave or version history

Behavior: `src/storage/save-controller.ts` (timing, ordering) and `checkpoints.ts` (format,
limits; the format is stored in IndexedDB and in backups, so keep reading old entries).
UI: `src/ui/components/save-recovery.tsx`. Update README's "Saving and recovery".

### Add a database store

Bump `newVersion` in `src/storage/index.ts`, add `versions/v<n>.ts` with a migration and
schema, append it to `MIGRATIONS` in `versions/index.ts`, and implement the store in both
`Storage` and `MemoryStorage`.

## 5. Invariants and traps

-   `DocumentState` is immutable: every edit builds a new state and pushes history. Modules
    are shared between states; clone with `shallowClone()` before changing one.
-   `Document.parts` is never empty; the first part's output id is `output` forever.
-   Look up plugin ids from files with `moduleDef()` in `document.ts`, never `MODULES[id]`
    directly (inherited keys such as `constructor`).
-   `eo3-` class prefix is reserved for generated classes; packaged CSS uses `fx-`.
-   eo3's own UI uses the uikit controls, never browser defaults: `Select` for drop-downs,
    `TextField`, `Checkbox`, `ColorPicker`, `FileButton`, and `.uikit-action` (`is-primary`,
    `is-icon`) for plain buttons. Site mockups (the AO3 page) imitate the site on purpose.
-   Keep `@property` rules top-level with literal `initial-value`s.
-   In plain `.css` files keep `@keyframes` top-level too: nested ones fail the production
    build's CSS minify (`.scss` files are fine, Sass hoists them).
-   Posting state is keyed by target id (`ao3`, `profile:<id>`, …). Custom profiles live in
    localStorage, not in documents.
-   `evalWork` snapshots the state before awaiting; keep it that way so edits during a render
    can't mislabel output.
-   `HtmlData` can carry a companion stylesheet (`css`, from Svelte components). `evalWork`
    delivers it like a CSS module's output, from the same source module. A transform that takes
    `HtmlData` must pass `css` on (or inline it, like the style inliner), or the styles are lost.
    Never put a `<style>` tag into HTML output: AO3 deletes it.
-   Don't modify `src/ui/examples*`. Upstream (cpsdqs) code elsewhere may be fixed when there's
    a real bug; keep such changes small.
-   On Windows, run Vitest directly (`node node_modules/vitest/vitest.mjs run --pool=threads --maxWorkers=2`) if `npm test` times out.

## 6. Tests

Programmable group settings extend the existing `source/settings.tsx` form and authoring
controls, `settings-values.ts` evaluation helpers, and `settings.css`. The simple editor
reuses that form. Optional field metadata stays in module data without a file-version
change. See `docs/group-settings.md`; `test/ui/settings.test.ts` covers conditional forms,
defaults, bounds, and group-file round trips.

| Folder               | Covers                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/editor/`       | Style templates, source line reads and writes.                                                                                                |
| `test/document/`     | Parts, groups, splitting, copying, shared styles, evaluation, Page and Split layout.                                                                      |
| `test/ao3/`          | AO3 export, lift-styles naming.                                                                                                               |
| `test/ao3-parity/`   | The AO3 port against otwarchive's Ruby (`expected.json` is generated).                                                                        |
| `test/wafrn-parity/` | wafrn target against the real sanitize-html with wafrn's config.                                                                              |
| `test/targets/`      | Custom site profiles.                                                                                                                         |
| `test/storage/`      | Checkpoints, save controller, recovery store, backups, browser libraries.                                                                     |
| `test/ui/`           | Save UI and lifecycle, library errors, group cards and drag, graph interactions, Post panel, works list, copy buttons, module picker, action menu keys, preview freshness, startup error, Help. |
| `test/plugins/`      | Svelte bundler worker handling; script compiling, output types and MIME-typed data.                                                           |
| `test/util/`         | Split HTML, changelog, word count.                                                                                                            |
| `test/examples/`     | Workskin examples: content, layout, writing parser.                                                                                           |

Test review (2026-10-04): retain the parity matrices (including AO3's second-pass behavior),
saved-format migrations, checkpoint corruption/retention, failed-save ordering, and UI error
recovery. These check different contracts even when they exercise the same feature. Keep all
examples' rendering and writing-parser checks; their content differs. The generated example
graph has one shared shape, so layout checks use one example plus mixed imported groups.
Group translation and immutability are covered by the drag/undo interaction test rather than
repeating the same move in a helper test. Avoid pinning examples to a compiler version or module
count when their output and wiring are the behavior that matters.
