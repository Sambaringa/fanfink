# Google Drive sync setup

Drive sync is optional. It uses Google Identity Services in the browser and the Drive API
directly. There is no fanf.ink backend for sign-in or drafts. A build without
`VITE_GOOGLE_DRIVE_CLIENT_ID` does not show Drive controls or load Google sign-in.

## Google Cloud

1. Select or create a [Google Cloud project](https://console.cloud.google.com/projectselector2/home/dashboard).
   [Enable the Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)
   on that project.
2. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), complete Branding
   (app name, support and contact email), then configure Audience. Choose **External** if personal
   Google accounts should be able to use it. While testing, add the accounts you’ll use under
   **Audience → Test users**.
3. Set the requested Drive scope to only `https://www.googleapis.com/auth/drive.file` in **Data Access**.
   This lets fanf.ink work with files it creates or that the user explicitly grants, not scan all of
   My Drive. [Google Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
4. Under **Clients**, create a **Web application** OAuth client. Add both `http://localhost` and
   `http://localhost:4190` under **Authorized JavaScript origins** for testing. Add
   `https://fanf.ink` before production. Origins use the exact scheme, hostname and port without
   a URL path. This browser token flow uses a popup, so no redirect URI or client secret is needed
   in fanf.ink. [Google Identity client setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
5. In this worktree, create an ignored `.env.local`:
    ```dotenv
    VITE_GOOGLE_DRIVE_CLIENT_ID=YOUR_WEB_CLIENT_ID.apps.googleusercontent.com
    ```
    Run:
    ```sh
    npm ci
    npm run build
    npm exec vite preview -- --host localhost --port 4190 --strictPort
    ```
    Open `http://localhost:4190`. Use that exact origin, not `127.0.0.1`. The client ID is public
    browser configuration; **never set a client secret or access token in any Vite variable**.
6. For a future production build, set the same name as a GitHub repository **Actions variable**
   (Settings → Secrets and variables → Actions → Variables). Ensure the production origin is on the
   OAuth client, Google OAuth Branding/Audience are ready for the intended release, and your
   privacy notice accurately describes the Drive flow. The static branding URLs are
   `https://fanf.ink/privacy/` and `https://fanf.ink/terms/` after deployment. Deploy is not
   part of local setup.

If localhost is blocked, check that the browser uses the exact registered origin and permits the
Google popup. Keep live OAuth as a pre-deploy test: the current site does not set an opener policy,
and the eo3.dev migration relies on its cross-origin opener. Don't change the editor's global
`Cross-Origin-Opener-Policy` to try to fix Drive without regression-testing that migration.

After changing `.env.local`, stop a terminal-run preview with Ctrl+C, run `npm run build`, and
restart the preview command above. A build alone won't switch an older already-open offline editor
to the new release. Close all tabs for this localhost origin and reopen when its update is ready,
or use a clean browser profile to test the new build without touching any existing local drafts.

## Test with disposable works

Use a separate browser profile or test origin with disposable local works and settings. Connecting
Drive **automatically** syncs the existing saved works and the custom styles/templates, My groups
and custom sites in this browser. Don’t connect a real writing workspace merely to test a popup
unless you want those already-saved drafts uploaded.

1. Open **Settings → Google Drive sync → Sync works and settings → Connect Drive** and choose the intended
   account. A visible **fanf.ink** folder should appear in that Drive after the first upload.
2. In a clean profile, open that same origin and connect the same account. The saved works appear
   in Local Documents and settings are restored without an import step. Edit a draft or a custom
   site and wait for the sync status to finish; check the new version on the first device.
3. Changes are batched after typing settles, at most once per 30 seconds automatically. The app
   checks Drive on focus and periodically while visible, and tries again on reconnect. Use
   **Sync now** to check sooner. If Drive throttles requests, sync waits and honors retry timing.
   If Drive has a
   newer version of an open draft, close the editor tab so it can safely update. Divergent edits
   are retained as separate copies; work conflict copies aren’t auto-uploaded as new works.
   **Manual versions and recovery** can recover a specific Drive version.

The browser data on this origin is pinned to the Google account first connected for automatic
sync. **Disconnect** clears the page’s token but does not erase local drafts, revoke your Google
grant, or reset that account binding. To use a different account, use a separate browser profile
so one account’s work can’t be uploaded to another. Refreshing or expiration also requires
reconnecting to the same account. Open the Drive panel to prepare Google sign-in, then click
**Reconnect Drive**. fanf.ink remembers the last verified Google email in this browser and uses
it only to suggest the same account to Google. Google may still ask you to sign in or confirm
access if your session or permission has expired; use **Choose account** to show the normal
account picker. The reconnect hint is not a token and never bypasses the account check.

Offline edits still save locally. Sync does not propagate deletions; removing a local work or
setting keeps it hidden here, and does not delete its copies in Drive or on other devices. This
version does not sync the editor view choice, local recovery history, browser tokens or transient
UI preferences. Use the existing file backup for recovery history.

An ordinary save updates one rolling Drive file per work per browser profile that edited it,
and one rolling settings file per writing profile. It does not create a new file for each save.
Multiple profiles can keep independent copies to preserve conflicting offline edits. A file can
track up to 16 contributing profiles (sync fails rather than discarding lineage if the limit
is reached), and content is limited to 5 MiB per file. Browsers without Web Locks can pull but
will not upload. Google may retain its own unpinned file revisions temporarily. Files created
by the older manual sync build are not deleted. A new OAuth project may not be able to read files
created by the old project.

## Automated browser tests

Build with the fake `mock-client-id.apps.googleusercontent.com` value, then run
`npm run test:offline -- test/browser/drive-sync.spec.mjs --project chromium`.
The test intercepts Google endpoints and uses disposable files only. A normal unconfigured build
tests that no Drive script or request loads when editing. A real Google popup and API round trip
requires your configured client and a consenting test account.
