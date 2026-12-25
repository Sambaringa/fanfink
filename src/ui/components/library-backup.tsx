import { useContext, useRef, useState } from 'react';
import { Document } from '../../document';
import { StorageContext } from '../../storage-context';
import { createBackup, importBackup, LibraryBackup, parseBackup } from '../../storage/backup';
import { Button } from '../../uikit/button';
import { downloadFile } from '../../util/download';
import { useI18n } from '../../i18n';
import { translatePlural } from '../../i18n/messages';
import { localizeVersionError } from '../../storage/versions/localize-error';

const MAX_IMPORT_BYTES = 100 * 1024 * 1024;

/**
 * Sidebar section: download everything fanf.ink keeps in this browser as one file, or bring such a
 * file back in as copies. Shown with the sidebar's other sections.
 */
export function LibraryBackupControls({
    liveWorks,
    onImported,
}: {
    liveWorks(): Map<string, Document>;
    onImported(ids: string[]): void;
}) {
    const storage = useContext(StorageContext);
    const input = useRef<HTMLInputElement>(null);
    const [pending, setPending] = useState<{ source: string; backup: LibraryBackup } | null>(null);
    const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
    const { t, locale } = useI18n();

    const plural = (n: number, word: string) =>
        `${n} ${translatePlural(t, `backup.count.${word}`, n, locale)}`;

    const localizeError = (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);

        const versionError = localizeVersionError(error, t);
        if (versionError) return versionError;

        const errorKeys: Record<string, string> = {
            'This backup is not valid JSON.': 'backup.error.invalidJson',
            'This is not a supported fanf.ink library backup.': 'backup.error.unsupported',
            'The backup contains an invalid work.': 'backup.error.invalidWork',
            'The backup contains an invalid group.': 'backup.error.invalidGroup',
            'The backup has invalid checkpoint history.': 'backup.error.invalidHistory',
            'The backup has invalid checkpoint entries.': 'backup.error.invalidEntries',
            'The backup contains duplicate custom sites.': 'backup.error.duplicateSites',
            'The backup contains an invalid custom style.': 'backup.error.invalidStyle',
            'The backup contains an invalid custom styles list.': 'backup.error.invalidStyles',
            'A profile must be a JSON object.': 'backup.error.profileObject',
            '"id" must be letters, digits, dashes or underscores.': 'backup.error.profileId',
            '"title" is required.': 'backup.error.profileTitle',
            '"elements" must be a list of element names.': 'backup.error.profileElements',
            '"attributes" must map element names to lists of attribute names.':
                'backup.error.profileAttributes',
            '"protocols" must map "element.attribute" to lists of protocols.':
                'backup.error.profileProtocols',
            '"cssProperties" must be a list of names.': 'backup.error.profileCssProperties',
            '"styleAttributeProperties" must be a list of names.':
                'backup.error.profileStyleProperties',
            '"removeContents" must be a list of names.': 'backup.error.profileRemoveContents',
            '"whitespaceElements" must be a list of names.':
                'backup.error.profileWhitespaceElements',
            '"partMaxChars" must be a positive number.': 'backup.error.profilePartMaxChars',
            'This isn’t a group file: it couldn’t be read as JSON.': 'backup.error.groupJson',
            'This isn’t a fanf.ink group file.': 'backup.error.groupFormat',
            'This group file was made by a newer version of fanf.ink.': 'backup.error.groupVersion',
            'This group file has no modules in it.': 'backup.error.groupEmpty',
        };

        if (message.startsWith('"delivery" must be one of:')) {
            return t('backup.error.profileDelivery');
        }

        const moduleError = message.match(/^Module (\d+) in this group file has no type\.$/);
        if (moduleError) {
            return t('backup.error.groupModule', { number: moduleError[1] });
        }

        const key = errorKeys[message];

        return key ? t(key) : message;
    };

    const run = async (action: () => Promise<void>) => {
        setMessage(null);
        try {
            await action();
        } catch (error) {
            setMessage({ text: localizeError(error), error: true });
        }
    };

    return (
        <div className="i-section i-backup" role="group" aria-label={t('backup.title')}>
            <h2 className="i-title">{t('backup.title')}</h2>
            <div className="i-card">
                <p>{t('backup.description')}</p>
                <div className="i-buttons">
                    <Button
                        run={() =>
                            run(async () => {
                                const backup = await createBackup(storage, liveWorks());
                                downloadFile(
                                    JSON.stringify(backup),
                                    `eo3-backup-${new Date().toISOString().slice(0, 10)}.json`
                                );
                                setMessage({ text: t('backup.downloaded') });
                            })
                        }
                    >
                        {t('backup.download')}
                    </Button>
                    <Button run={() => input.current?.click()}>{t('backup.import')}</Button>
                </div>
                <input
                    ref={input}
                    type="file"
                    accept=".json,application/json"
                    hidden
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (!file) return;
                        setPending(null);
                        void run(async () => {
                            if (file.size > MAX_IMPORT_BYTES) throw new Error(t('backup.tooLarge'));
                            const source = await file.text();
                            setPending({ source, backup: parseBackup(source) });
                        });
                    }}
                />
                {pending && (
                    <div className="i-confirm">
                        <p>
                            {t('backup.confirmation')} {plural(pending.backup.works.length, 'work')}
                            , {plural(pending.backup.groups.length, 'group')}
                            {pending.backup.styles?.length
                                ? `, ${plural(pending.backup.styles.length, 'style')}`
                                : ''}{' '}
                            {t('backup.and')} {plural(pending.backup.profiles.length, 'site')}.{' '}
                            {t('backup.importExplanation')}
                        </p>
                        <div className="i-buttons">
                            <Button
                                primary
                                run={() =>
                                    run(async () => {
                                        const ids = await importBackup(storage, pending.source);
                                        setPending(null);
                                        onImported(ids);
                                        setMessage({
                                            text:
                                                t('backup.addedPrefix') +
                                                plural(ids.length, 'work') +
                                                t('backup.addedSuffix'),
                                        });
                                    })
                                }
                            >
                                {t('backup.addCopies')}
                            </Button>
                            <Button run={() => setPending(null)}>{t('backup.cancel')}</Button>
                        </div>
                    </div>
                )}
                {navigator.storage?.persist && (
                    <details className="i-persist">
                        <summary>{t('backup.keepData')}</summary>
                        <p>{t('backup.keepDataDescription')}</p>
                        <Button
                            run={() =>
                                run(async () => {
                                    const granted = await navigator.storage.persist();
                                    setMessage({
                                        text: granted
                                            ? t('backup.persistGranted')
                                            : t('backup.persistDenied'),
                                    });
                                })
                            }
                        >
                            {t('backup.ask')}
                        </Button>
                    </details>
                )}
                {message && (
                    <p className={'i-message' + (message.error ? ' is-error' : '')} role="status">
                        {message.text}
                    </p>
                )}
            </div>
        </div>
    );
}
