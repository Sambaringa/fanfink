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
import { useI18n } from '../../i18n';

interface Session {
    api: DriveApi;
    account: DriveAccount;
}

export function DriveSyncControls({ onImported }: { onImported(ids: string[]): void }) {
    if (!DRIVE_CLIENT_ID) return null;
    return <ConfiguredDriveSync onImported={onImported} />;
}

function ConfiguredDriveSync({ onImported }: { onImported(ids: string[]): void }) {
    const { t, locale } = useI18n();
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
                title: error instanceof Error ? error.message : t('driveSync.syncFailed'),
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
        const library = await refreshLibrary(api, t);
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
                setSyncMessage({ title: t('driveSync.startingSync') });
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
                    detail: t('driveSync.paused'),
                });
                setMessage({
                    title: t('driveSync.paused'),
                    error: true,
                });
            },
            () => {
                if (manualExpanded.current) void refreshSession(session.api).catch(() => {});
            },
            t
        );
        return () => {
            autosync.current?.stop();
            autosync.current = null;
        };
    }, [session, storage, t]);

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
                        setMessage({ title: t('driveSync.readLocalDraftsFailed'), error: true });
                }
            );
        load();
        storage.addEventListener('update-documents', load);
        return () => {
            active = false;
            storage.removeEventListener('update-documents', load);
        };
    }, [session, storage, t]);

    return (
        <div
            className="i-section i-backup i-drive-sync"
            role="group"
            aria-label={t('driveSync.title')}
        >
            <h2 className="i-title">{t('driveSync.title')}</h2>
            <details
                className="i-card"
                onToggle={(event) => {
                    if (!event.currentTarget.open) return;
                    setRemembered(rememberedDriveWorkspace());
                    if (!ready) void run(loadSignIn);
                }}
            >
                <summary>{t('driveSync.sectionSummary')}</summary>
                <p>{t('driveSync.intro')}</p>
                {!session ? (
                    ready ? (
                        remembered ? (
                            <div className="i-buttons">
                                <Button run={() => connect(true)} disabled={busy}>
                                    {t('driveSync.reconnect')}
                                </Button>
                                <Button run={() => connect(false)} disabled={busy}>
                                    {t('driveSync.chooseAccount')}
                                </Button>
                            </div>
                        ) : (
                            <Button run={() => connect(false)} disabled={busy}>
                                {t('driveSync.connect')}
                            </Button>
                        )
                    ) : (
                        <Button run={() => run(loadSignIn)} disabled={busy}>
                            {busy ? t('driveSync.loadingSignIn') : t('driveSync.prepareSignIn')}
                        </Button>
                    )
                ) : (
                    <>
                        <p>
                            {t('driveSync.connectedAs')}{' '}
                            <strong>{session.account.emailAddress}</strong>
                        </p>
                        <div className="i-buttons">
                            <Button run={disconnect} disabled={busy}>
                                {t('driveSync.disconnect')}
                            </Button>
                            <Button run={() => autosync.current?.syncNow()} disabled={busy}>
                                {t('driveSync.syncNow')}
                            </Button>
                        </div>
                        {syncMessage && (
                            <p
                                className={'i-message' + (syncMessage.error ? ' is-error' : '')}
                                role="status"
                                aria-label={t('driveSync.automaticSync')}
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
                            <summary>{t('driveSync.manualVersions')}</summary>
                            <Button
                                run={() => run(() => refreshSession(session.api))}
                                disabled={busy}
                            >
                                {t('driveSync.refreshVersions')}
                            </Button>
                            <label>
                                {t('driveSync.savedWorkToUpload')}
                                <select
                                    value={localId}
                                    disabled={busy}
                                    onChange={(event) => {
                                        setLocalId(event.target.value);
                                        setConfirmed(false);
                                    }}
                                >
                                    <option value="">{t('driveSync.chooseLocalWork')}</option>
                                    {localWorks.map((work) => (
                                        <option value={work.id} key={work.id}>
                                            {work.title || t('driveSync.untitled')}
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
                                    {t('driveSync.reviewManualUpload')}
                                </Button>
                            )}
                            {localId && confirmed && (
                                <div className="i-confirm">
                                    <p>
                                        {t('driveSync.uploadConfirm', {
                                            email: session.account.emailAddress,
                                        })}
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
                                                            t('driveSync.notSavedLocally')
                                                        );
                                                    const result = await withManualDriveWrite(
                                                        session.account,
                                                        () =>
                                                            uploadWork(
                                                                session.api,
                                                                session.account,
                                                                entry.work,
                                                                undefined,
                                                                async () => true,
                                                                t
                                                            )
                                                    );
                                                    setMessage({ title: result.message });
                                                    // If the refresh fails after upload, report the confirmed write.
                                                    try {
                                                        await refreshSession(session.api);
                                                    } catch {
                                                        setMessage({
                                                            title: `${result.message} ${t(
                                                                'driveSync.refreshVersionsHint'
                                                            )}`,
                                                        });
                                                    }
                                                })
                                            }
                                        >
                                            {t('driveSync.uploadSavedVersion')}
                                        </Button>
                                        <Button disabled={busy} run={() => setConfirmed(false)}>
                                            {t('driveSync.cancel')}
                                        </Button>
                                    </div>
                                </div>
                            )}
                            <label>
                                {t('driveSync.driveVersions')}
                                <select
                                    value={remoteId}
                                    disabled={busy}
                                    onChange={(event) => setRemoteId(event.target.value)}
                                >
                                    <option value="">{t('driveSync.chooseDriveVersion')}</option>
                                    {versions.map((version) => (
                                        <option value={version.revision} key={version.revision}>
                                            {version.file.name.replace(/\.fanfink\.json$/, '')}
                                            {version.file.createdTime
                                                ? ' · ' +
                                                  new Date(version.file.createdTime).toLocaleString(
                                                      locale
                                                  )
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
                                                    false,
                                                    t
                                                );
                                                setMessage({ title: result.message });
                                                if (result.id) onImported([result.id]);
                                            })
                                        }
                                    >
                                        {t('driveSync.getFromDrive')}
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
                                                    true,
                                                    t
                                                );
                                                setMessage({ title: result.message });
                                                if (result.id) onImported([result.id]);
                                            })
                                        }
                                    >
                                        {t('driveSync.saveAsLocalCopy')}
                                    </Button>
                                </div>
                            )}
                            {!versions.length && <p>{t('driveSync.noSyncedWorks')}</p>}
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
