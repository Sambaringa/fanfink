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
   privacy notice accurately describes the Drive flow. Deploy is not part of local setup.

If localhost is blocked, check that the browser uses the exact registered origin and permits the
Google popup. Keep live OAuth as a pre-deploy test: the current site does not set an opener policy,
and the eo3.dev migration relies on its cross-origin opener. Don't change the editor's global
`Cross-Origin-Opener-Policy` to try to fix Drive without regression-testing that migration.

After changing `.env.local`, stop a terminal-run preview with Ctrl+C, run `npm run build`, and
restart the preview command above. A build alone won't switch an older already-open offline editor
to the new release. Close all tabs for this localhost origin and reopen when its update is ready,
or use a clean browser profile to test the new build without touching any existing local drafts.

## Test with disposable works

Open the sidebar **Google Drive sync → Sync saved works**, connect a listed tester, choose a saved
local work, select **Sync now**, confirm the account and upload. A visible folder named **fanf.ink**
should appear in that account’s Drive. In a separate browser profile, connect the same Google account
with the same app build and use **Refresh versions → Get from Drive**. The second browser now has a
local editable draft and can upload its changes. If updating a clean existing local draft from Drive,
close its editor tab first. A conflict prompts you to save a separate local copy rather than replace
a draft. If both browsers edit the same base, both Drive versions are retained; there is no merge or
deletion sync. Refresh can reveal edits uploaded concurrently by another device.

The manual sync covers a work’s saved document only, not its local recovery history or library-wide
styles, groups, and site profiles. Use the existing library backup for those. A Drive snapshot is
limited to 5 MiB. Older Drive snapshots remain visible in the Drive folder, and this version does not
remove them. Don’t rename/replace an OAuth project assuming it will retain app-owned file access.
Disconnect clears the token from fanf.ink’s current page; it does not delete Drive files or revoke
Google’s grant. Browser refresh or token expiry requires reconnecting. Nothing is auto-uploaded.

## Automated browser tests

Build with the fake `mock-client-id.apps.googleusercontent.com` value, then run
`npm run test:offline -- test/browser/drive-sync.spec.mjs --project chromium`.
The test intercepts Google endpoints and uses disposable files only. A normal unconfigured build
tests that no Drive script or request loads when editing. A real Google popup and API round trip
requires your configured client and a consenting test account.
