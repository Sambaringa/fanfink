import { useContext, useEffect, useRef, useState } from 'react';
import type { DocumentInfo } from '../../storage';
import { StorageContext } from '../../storage-context';
import { Button } from '../../uikit/button';
import { DriveAccount, DriveApi, DriveSessionExpired } from '../../drive/api';
import {
    bindWorkspace,
    rememberedDriveWorkspace,
    startAutosync,
    withManualDriveWrite,
} from '../../drive/autosync';
import { setDriveStatus } from '../../drive/status';
import { DRIVE_CLIENT_ID, prepareDriveLogin, requestDriveToken } from '../../drive/oauth';
import {
    currentVersions,
    downloadWork,
    DriveVersion,
    refreshLibrary,
    uploadWork,
} from '../../drive/sync';

interface Session {
    api: DriveApi;
    account: DriveAccount;
}

export function DriveSyncControls({ onImported }: { onImported(ids: string[]): void }) {
    if (!DRIVE_CLIENT_ID) return null;
    return <ConfiguredDriveSync onImported={onImported} />;
}

function ConfiguredDriveSync({ onImported }: { onImported(ids: string[]): void }) {
    const storage = useContext(StorageContext);
    const [ready, setReady] = useState(false);
    const [remembered, setRemembered] = useState(rememberedDriveWorkspace);
    const [session, setSession] = useState<Session | null>(null);
    const activeSession = useRef<Session | null>(null);
    const autosync = useRef<ReturnType<typeof startAutosync> | null>(null);
    const [syncMessage, setSyncMessage] = useState<{ title: string; error?: boolean } | null>(null);
    const [localWorks, setLocalWorks] = useState<DocumentInfo[]>([]);
    const [versions, setVersions] = useState<DriveVersion[]>([]);
    const [localId, setLocalId] = useState('');
    const [remoteId, setRemoteId] = useState('');
    const [busy, setBusy] = useState(false);
    const working = useRef(false);
    const manualExpanded = useRef(false);
    const [confirmed, setConfirmed] = useState(false);
    const [message, setMessage] = useState<{ title: string; error?: boolean } | null>(null);
    const chosen = versions.find(({ revision }) => revision === remoteId);
    const loadSignIn = async () => {
        await prepareDriveLogin();
        setReady(true);
    };

    const run = async (fn: () => Promise<void>) => {
        if (working.current) return;
        working.current = true;
        setBusy(true);
        setMessage(null);
        try {
            await fn();
        } catch (error) {
            if (error instanceof DriveSessionExpired) {
                disconnect();
            }
            setMessage({
                title: error instanceof Error ? error.message : 'Drive sync failed. Try again.',
                error: true,
            });
        } finally {
            working.current = false;
            setBusy(false);
        }
    };

    const disconnect = () => {
        autosync.current?.stop();
        activeSession.current?.api.close();
        activeSession.current = null;
        setSession(null);
        setVersions([]);
        setLocalId('');
        setRemoteId('');
        setConfirmed(false);
        setMessage(null);
        setSyncMessage(null);
        setDriveStatus(null);
    };

    const refreshSession = async (api: DriveApi) => {
        const library = await refreshLibrary(api);
        const heads = currentVersions(library.versions);
        setVersions(heads);
        setRemoteId((id) => (heads.some(({ revision }) => revision === id) ? id : ''));
    };

    const connect = (reconnect: boolean) =>
        run(async () => {
            disconnect();
            const prior = rememberedDriveWorkspace();
            // Request synchronously in the button handler. Awaiting a script load here can
            // consume popup activation; the panel prepares the library before enabling the button.
            const token = await requestDriveToken(
                reconnect && prior
                    ? {
                          prompt: '',
                          ...(prior.emailAddress ? { login_hint: prior.emailAddress } : {}),
                      }
                    : { prompt: 'select_account' }
            );
            const api = new DriveApi(token);
            try {
                const account = await api.account();
                await bindWorkspace(account);
                setRemembered(rememberedDriveWorkspace());
                const connection = { api, account };
                activeSession.current = connection;
                setSession(connection);
                setSyncMessage({ title: 'Starting automatic sync…' });
            } catch (error) {
                api.close();
                throw error;
            }
        });

    useEffect(() => {
        if (!session) return;
        autosync.current = startAutosync(
            session,
            storage,
            (title, error, synced) => {
                setSyncMessage({ title, error });
                setDriveStatus({
                    state: error
                        ? 'problem'
                        : synced
                        ? 'synced'
                        : navigator.onLine
                        ? 'syncing'
                        : 'offline',
                    detail: title,
                });
            },
            () => {
                disconnect();
                setDriveStatus({
                    state: 'problem',
                    detail: 'Drive sync paused. Reconnect with the same account to continue.',
                });
                setMessage({
                    title: 'Drive sync paused. Reconnect with the same account to continue.',
                    error: true,
                });
            },
            () => {
                if (manualExpanded.current) void refreshSession(session.api).catch(() => {});
            }
        );
        return () => {
            autosync.current?.stop();
            autosync.current = null;
        };
    }, [session, storage]);

    useEffect(() => {
        if (!session) return;
        let active = true;
        const load = () =>
            void storage.listDocumentsByDate(null, 1000).then(
                (works) => {
                    if (active) setLocalWorks(works);
                },
                () => {
                    if (active)
                        setMessage({ title: 'Could not read the local works list.', error: true });
                }
            );
        load();
        storage.addEventListener('update-documents', load);
        return () => {
            active = false;
            storage.removeEventListener('update-documents', load);
        };
    }, [session, storage]);

    return (
        <div
            className="i-section i-backup i-drive-sync"
            role="group"
            aria-label="Google Drive sync"
        >
            <h2 className="i-title">Google Drive sync</h2>
            <details
                className="i-card"
                onToggle={(event) => {
                    if (!event.currentTarget.open) return;
                    setRemembered(rememberedDriveWorkspace());
                    if (!ready) void run(loadSignIn);
                }}
            >
                <summary>Sync works and settings</summary>
                <p>
                    Connecting automatically syncs saved works, My groups, custom styles and
                    templates, and custom sites to this Google account. Local saves still work
                    offline. This browser stays linked to the same account.
                </p>
                {!session ? (
                    ready ? (
                        remembered ? (
                            <div className="i-buttons">
                                <Button run={() => connect(true)} disabled={busy}>
                                    Reconnect Drive
                                </Button>
                                <Button run={() => connect(false)} disabled={busy}>
                                    Choose account
                                </Button>
                            </div>
                        ) : (
                            <Button run={() => connect(false)} disabled={busy}>
                                Connect Drive
                            </Button>
                        )
                    ) : (
                        <Button run={() => run(loadSignIn)} disabled={busy}>
                            {busy ? 'Loading Google sign-in' : 'Prepare Google sign-in'}
                        </Button>
                    )
                ) : (
                    <>
                        <p>
                            Connected as <strong>{session.account.emailAddress}</strong>
                        </p>
                        <div className="i-buttons">
                            <Button run={disconnect} disabled={busy}>
                                Disconnect
                            </Button>
                            <Button run={() => autosync.current?.syncNow()} disabled={busy}>
                                Sync now
                            </Button>
                        </div>
                        {syncMessage && (
                            <p
                                className={'i-message' + (syncMessage.error ? ' is-error' : '')}
                                role="status"
                                aria-label="Automatic Drive sync"
                            >
                                {syncMessage.title}
                            </p>
                        )}
                        <details
                            className="i-confirm"
                            onToggle={(event) => {
                                manualExpanded.current = event.currentTarget.open;
                                if (manualExpanded.current)
                                    void run(() => refreshSession(session.api));
                            }}
                        >
                            <summary>Manual versions and recovery</summary>
                            <Button
                                run={() => run(() => refreshSession(session.api))}
                                disabled={busy}
                            >
                                Refresh versions
                            </Button>
                            <label>
                                Saved work to upload
                                <select
                                    value={localId}
                                    disabled={busy}
                                    onChange={(event) => {
                                        setLocalId(event.target.value);
                                        setConfirmed(false);
                                    }}
                                >
                                    <option value="">Choose a local work</option>
                                    {localWorks.map((work) => (
                                        <option value={work.id} key={work.id}>
                                            {work.title || 'Untitled'}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {localId && !confirmed && (
                                <Button
                                    disabled={busy}
                                    run={() => {
                                        setConfirmed(true);
                                        setMessage(null);
                                    }}
                                >
                                    Review manual upload
                                </Button>
                            )}
                            {localId && confirmed && (
                                <div className="i-confirm">
                                    <p>
                                        Upload the last locally saved version to the fanf.ink folder
                                        in {session.account.emailAddress}?
                                    </p>
                                    <div className="i-buttons">
                                        <Button
                                            primary
                                            disabled={busy}
                                            run={() =>
                                                run(async () => {
                                                    setConfirmed(false);
                                                    const entry = await storage.getStoredWork(
                                                        localId
                                                    );
                                                    if (!entry)
                                                        throw new Error(
                                                            'This work is not saved on this device.'
                                                        );
                                                    const result = await withManualDriveWrite(
                                                        session.account,
                                                        () =>
                                                            uploadWork(
                                                                session.api,
                                                                session.account,
                                                                entry.work
                                                            )
                                                    );
                                                    setMessage({ title: result });
                                                    // If the refresh fails after upload, report the confirmed write.
                                                    try {
                                                        await refreshSession(session.api);
                                                    } catch {
                                                        setMessage({
                                                            title:
                                                                result +
                                                                ' Refresh versions to update this list.',
                                                        });
                                                    }
                                                })
                                            }
                                        >
                                            Upload saved version
                                        </Button>
                                        <Button disabled={busy} run={() => setConfirmed(false)}>
                                            Cancel
                                        </Button>
                                    </div>
                                </div>
                            )}
                            <label>
                                Drive versions
                                <select
                                    value={remoteId}
                                    disabled={busy}
                                    onChange={(event) => setRemoteId(event.target.value)}
                                >
                                    <option value="">Choose a Drive version</option>
                                    {versions.map((version) => (
                                        <option value={version.revision} key={version.revision}>
                                            {version.file.name.replace(/\.fanfink\.json$/, '')}
                                            {version.file.createdTime
                                                ? ' · ' +
                                                  new Date(
                                                      version.file.createdTime
                                                  ).toLocaleString()
                                                : ''}
                                            {' · ' + version.revision.slice(0, 7)}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {chosen && (
                                <div className="i-buttons">
                                    <Button
                                        disabled={busy}
                                        run={() =>
                                            run(async () => {
                                                const result = await downloadWork(
                                                    session.api,
                                                    session.account,
                                                    storage,
                                                    chosen,
                                                    false
                                                );
                                                setMessage({ title: result.message });
                                                if (result.id) onImported([result.id]);
                                            })
                                        }
                                    >
                                        Get from Drive
                                    </Button>
                                    <Button
                                        disabled={busy}
                                        run={() =>
                                            run(async () => {
                                                const result = await downloadWork(
                                                    session.api,
                                                    session.account,
                                                    storage,
                                                    chosen,
                                                    true
                                                );
                                                setMessage({ title: result.message });
                                                if (result.id) onImported([result.id]);
                                            })
                                        }
                                    >
                                        Save as local copy
                                    </Button>
                                </div>
                            )}
                            {!versions.length && <p>No synced works in this account yet.</p>}
                        </details>
                    </>
                )}
                {message && (
                    <p className={'i-message' + (message.error ? ' is-error' : '')} role="status">
                        {message.title}
                    </p>
                )}
            </details>
        </div>
    );
}
