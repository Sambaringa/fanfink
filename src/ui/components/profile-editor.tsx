import { useEffect, useRef, useState } from 'react';
import {
    DELIVERY_STRATEGIES,
    DeliveryStrategyId,
    newProfile,
    parseProfile,
    TargetProfile,
    Translate,
} from '../../targets/profile/types';
import {
    deleteProfile,
    listProfiles,
    saveProfile,
    subscribeProfiles,
} from '../../targets/profile/store';
import { Document } from '../../document';
import './profile-editor.css';
import { showConfirm } from '../dialogs';
import { useI18n } from '../../i18n';
import { Select } from '../../uikit/select';
import Checkbox from '../../uikit/checkbox';

/** Form state: lists are edited as text ("a: href title" lines, space-separated names). */
interface Draft {
    id: string;
    title: string;
    partLabel: string;
    partMaxChars: string;
    delivery: DeliveryStrategyId;
    elements: string;
    attributes: string;
    protocols: string;
    cssProperties: string;
    cssPropertiesEnabled: boolean;
    styleAttributeProperties: string;
    styleAttributePropertiesEnabled: boolean;
    removeContents: string;
    removeContentsEnabled: boolean;
    whitespaceElements: string;
    whitespaceElementsEnabled: boolean;
}

type TextField = {
    [K in keyof Draft]: Draft[K] extends string ? K : never;
}[keyof Draft];

const names = (text: string) => text.split(/[\s,]+/).filter(Boolean);
const lines = (map: Record<string, string[]>) =>
    Object.entries(map)
        .map(([key, list]) => `${key}: ${list.join(' ')}`)
        .join('\n');
const unlines = (text: string) =>
    Object.fromEntries(
        text
            .split('\n')
            .map((line) => line.split(':'))
            .filter(([key, list]) => key.trim() && list !== undefined)
            .map(([key, list]) => [key.trim(), names(list)])
    );

export const toDraft = (p: TargetProfile): Draft => ({
    id: p.id,
    title: p.title,
    partLabel: p.partLabel,
    partMaxChars: p.partMaxChars ? String(p.partMaxChars) : '',
    delivery: p.delivery,
    elements: p.elements.join(' '),
    attributes: lines(p.attributes),
    protocols: lines(p.protocols),
    cssProperties: p.cssProperties?.join(' ') ?? '',
    cssPropertiesEnabled: p.cssProperties !== undefined,
    styleAttributeProperties: p.styleAttributeProperties?.join(' ') ?? '',
    styleAttributePropertiesEnabled: p.styleAttributeProperties !== undefined,
    removeContents: p.removeContents?.join(' ') ?? '',
    removeContentsEnabled: p.removeContents !== undefined,
    whitespaceElements: p.whitespaceElements?.join(' ') ?? '',
    whitespaceElementsEnabled: p.whitespaceElements !== undefined,
});

export const fromDraft = (d: Draft, t: Translate) =>
    parseProfile({
        id: d.id,
        title: d.title,
        partLabel: d.partLabel,
        ...(d.partMaxChars.trim() ? { partMaxChars: Number(d.partMaxChars) } : {}),
        delivery: d.delivery,
        elements: names(d.elements),
        attributes: unlines(d.attributes),
        protocols: unlines(d.protocols),
        ...(d.cssPropertiesEnabled ? { cssProperties: names(d.cssProperties) } : {}),
        ...(d.styleAttributePropertiesEnabled
            ? { styleAttributeProperties: names(d.styleAttributeProperties) }
            : {}),
        ...(d.removeContentsEnabled ? { removeContents: names(d.removeContents) } : {}),
               ...(d.whitespaceElementsEnabled ? { whitespaceElements: names(d.whitespaceElements) } : {}),
    }, t);

/** Create, edit, import, export and delete custom site profiles. */
export function ProfileEditor({
    open,
    document,
    onClose,
    onUse,
}: {
    open: boolean;
    document: Document;
    onClose: () => void;
    /** Switch the preview to the given profile's target. */
    onUse: (profileId: string) => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [profiles, setProfiles] = useState(listProfiles);
    const [draft, setDraft] = useState<Draft | null>(null);
    /** The draft as last loaded or saved, to tell whether switching would lose edits. */
    const [savedDraft, setSavedDraft] = useState<Draft | null>(null);
    const [isNew, setIsNew] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [importText, setImportText] = useState('');
    useEffect(() => subscribeProfiles(() => setProfiles(listProfiles())), []);
    const activeTargetIds = new Set(profiles.map((profile) => `profile:${profile.id}`));
    const retiredTargetIds = [
        ...new Set([
            ...document.parts.flatMap((part) => Object.keys(part.postedTo)),
            ...Object.keys(document.state.skinRecords),
            ...Object.keys(document.state.skinBaselines),
            ...Object.keys(document.state.protectedSkinClasses),
        ]),
    ].filter((id) => id.startsWith('profile:') && !activeTargetIds.has(id));
    const { t } = useI18n();

    useEffect(() => {
        if (open && !dialog.current?.open) {
            setProfiles(listProfiles());
            dialog.current?.showModal();
        } else if (!open && dialog.current?.open) dialog.current.close();
    }, [open]);

    const dirty = !!draft && (isNew || JSON.stringify(draft) !== JSON.stringify(savedDraft));
    const edit = async (profile: TargetProfile, fresh = false) => {
        if (
            dirty &&
            !(await showConfirm(t('profileEditor.discardConfirm'), {
                confirmLabel: t('profileEditor.discard'),
                danger: true,
            }))
        )
            return;
        const next = toDraft(profile);
        setDraft(next);
        setSavedDraft(next);
        setIsNew(fresh);
        setMessage(null);
    };
    const field = (key: TextField) => ({
        value: draft![key],
        onChange: (e: { target: { value: string } }) =>
            setDraft({ ...draft!, [key]: e.target.value }),
    });

    const save = () => {
        const result = fromDraft(draft!, t);
        if (typeof result === 'string') {
            setMessage(result);
            return null;
        }
        if (isNew && profiles.some((p) => p.id === result.id)) {
            setMessage(t('profileEditor.duplicateId', { id: result.id }));
            return null;
        }
        try {
            saveProfile(result);
        } catch (error) {
            setMessage((error as Error).message);
            return null;
        }
        setProfiles(listProfiles());
        setIsNew(false);
        setSavedDraft(draft);
        setMessage(t('profileEditor.saved'));
        return result;
    };

    const importProfile = () => {
        let parsed: unknown;
        try {
            parsed = JSON.parse(importText);
        } catch {
            return setMessage(t('profileEditor.invalidJson'));
        }
        const result = parseProfile(parsed, t);
        if (typeof result === 'string') return setMessage(result);
        try {
            saveProfile(result);
        } catch (error) {
            return setMessage((error as Error).message);
        }
        setProfiles(listProfiles());
        setImportText('');
        const next = toDraft(result);
        setDraft(next);
        setSavedDraft(next);
        setIsNew(false);
        setMessage(t('profileEditor.imported', { title: result.title }));
    };

    return (
        <dialog ref={dialog} className="profile-editor" onClose={onClose}>
            <header>
                <h2>{t('profileEditor.title')}</h2>
                <button onClick={onClose} aria-label={t('profileEditor.close')}>
                    ×
                </button>
            </header>
            <p className="i-intro">
                {t('profileEditor.intro')}
            </p>
            <div className="i-columns">
                <nav>
                    <ul>
                        {profiles.map((p) => (
                            <li key={p.id}>
                                <button
                                    className={draft?.id === p.id && !isNew ? 'is-current' : ''}
                                    onClick={() => edit(p)}
                                >
                                    {p.title}
                                </button>
                            </li>
                        ))}
                    </ul>
                    <button
                        onClick={() =>
                            edit(
                                {
                                    ...newProfile(`site-${Date.now().toString(36)}`),
                                    title: t('profileEditor.defaultSiteName'),
                                    partLabel: t('profileEditor.defaultPartLabel'),
                                },
                                true
                            )
                        }
                    >
                        {t('profileEditor.newSite')}
                    </button>
                    <details>
                        <summary>{t('profileEditor.importJson')}</summary>
                        <textarea
                            rows={5}
                            value={importText}
                            onChange={(e) => setImportText(e.target.value)}
                            placeholder='{"id": "…", "title": "…", …}'
                        />
                        <button onClick={importProfile} disabled={!importText.trim()}>
                            {t('profileEditor.import')}
                        </button>
                    </details>
                    {retiredTargetIds.length > 0 && (
                        <details className="i-retired">
                            <summary>{t('profileEditor.historyRemoved', { count: retiredTargetIds.length })}</summary>
                            <p>{t('profileEditor.removedDescription')}</p>
                            {retiredTargetIds.map((id) => (
                                <div key={id}>
                                    <code>{id.slice('profile:'.length)}</code>{' '}
                                    <button
                                        onClick={async () => {
                                            if (
                                                await showConfirm(
                                                    t('profileEditor.forgetConfirm', { id }),
                                                    { confirmLabel: t('profileEditor.forget'), danger: true }
                                                )
                                            ) {
                                                document.forgetTargetPostingState(id);
                                            }
                                        }}
                                    >
                                        {t('profileEditor.forgetInWork')}
                                    </button>
                                </div>
                            ))}
                        </details>
                    )}
                </nav>
                {draft ? (
                    <form className="i-form" onSubmit={(e) => e.preventDefault()}>
                        <label>
                            {t('profileEditor.name')} <input {...field('title')} />
                        </label>
                        <label>
                            {t('profileEditor.id')} <input {...field('id')} disabled={!isNew} />
                        </label>
                        <label>
                            {t('profileEditor.partLabel')} <input {...field('partLabel')} />
                        </label>
                        <label>
                            {t('profileEditor.sizeLimit')}{' '}
                            <input {...field('partMaxChars')} inputMode="numeric" />
                        </label>
                        <label>
                            {t('profileEditor.cssDelivery')}
                            <Select {...field('delivery')}>
                                {Object.entries(DELIVERY_STRATEGIES).map(([id, label]) => (
                                    <option key={id} value={id}>
                                        {t(label)}
                                    </option>
                                ))}
                            </Select>
                        </label>
                        <label>
                            {t('profileEditor.allowedElements')}
                            <textarea rows={3} {...field('elements')} />
                        </label>
                        <label>
                            {t('profileEditor.allowedAttributes')}
                            <textarea rows={4} {...field('attributes')} />
                        </label>
                        <label>
                            {t('profileEditor.allowedProtocols')}
                            <textarea rows={3} {...field('protocols')} />
                        </label>
                        <label className="i-check">
                            <Checkbox
                                checked={draft.cssPropertiesEnabled}
                                onChange={(checked) =>
                                    setDraft({ ...draft, cssPropertiesEnabled: checked })
                                }
                            />
                            {t('profileEditor.restrictCss')}
                        </label>
                        {draft.cssPropertiesEnabled && (
                            <label>
                                {t('profileEditor.allowedCss')}
                                <textarea rows={2} {...field('cssProperties')} />
                            </label>
                        )}
                        <details className="i-advanced">
                            <summary>{t('profileEditor.advanced')}</summary>
                            <p className="i-help">
                                {t('profileEditor.defaultSettings')}
                            </p>
                            <label className="i-check">
                                <Checkbox
                                    checked={draft.styleAttributePropertiesEnabled}
                                    onChange={(checked) =>
                                        setDraft({
                                            ...draft,
                                            styleAttributePropertiesEnabled: checked,
                                        })
                                    }
                                />
                                {t('profileEditor.separateStyleProperties')}
                            </label>
                            {draft.styleAttributePropertiesEnabled && (
                                <label>
                                    {t('profileEditor.allowedStyleProperties')}
                                    <textarea rows={2} {...field('styleAttributeProperties')} />
                                </label>
                            )}
                            <label className="i-check">
                                <Checkbox
                                    checked={draft.removeContentsEnabled}
                                    onChange={(checked) =>
                                        setDraft({
                                            ...draft,
                                            removeContentsEnabled: checked,
                                        })
                                    }
                                />
                                {t('profileEditor.removeContents')}
                            </label>
                            {draft.removeContentsEnabled && (
                                <label>
                                    {t('profileEditor.tagsRemovedContents')}
                                    <textarea rows={2} {...field('removeContents')} />
                                </label>
                            )}
                            <label className="i-check">
                                <Checkbox
                                    checked={draft.whitespaceElementsEnabled}
                                    onChange={(checked) =>
                                        setDraft({
                                            ...draft,
                                            whitespaceElementsEnabled: checked,
                                        })
                                    }
                                />
                                {t('profileEditor.whitespaceElements')}
                            </label>
                            {draft.whitespaceElementsEnabled && (
                                <label>
                                    {t('profileEditor.tagsAddSpaces')}
                                    <textarea rows={2} {...field('whitespaceElements')} />
                                </label>
                            )}
                        </details>
                        <div className="i-buttons">
                            <button onClick={save}>{t('profileEditor.save')}</button>
                            <button
                                onClick={() => {
                                    const saved = save();
                                    if (saved) onUse(saved.id);
                                }}
                            >
                                {t('profileEditor.saveAndPreview')}
                            </button>
                            {!isNew && (
                                <>
                                    <button
                                        onClick={() => {
                                            const result = fromDraft(draft, t);
                                            if (typeof result === 'string')
                                                return setMessage(result);
                                            navigator.clipboard
                                                .writeText(JSON.stringify(result, null, 2))
                                                .then(() => setMessage(t('profileEditor.copied')))
                                                .catch(() => setMessage(t('profileEditor.copyFailed')));
                                        }}
                                    >
                                        {t('profileEditor.copyJson')}
                                    </button>
                                    <button
                                        onClick={async () => {
                                            const yes = await showConfirm(
                                                t('profileEditor.deleteConfirm', { title: draft!.title }),
                                                { confirmLabel: t('profileEditor.delete'), danger: true }
                                            );
                                            if (!yes) return;
                                            try {
                                                deleteProfile(draft.id);
                                            } catch (error) {
                                                return setMessage((error as Error).message);
                                            }
                                            setProfiles(listProfiles());
                                            setDraft(null);
                                            setSavedDraft(null);
                                        }}
                                    >
                                        {t('profileEditor.delete')}
                                    </button>
                                </>
                            )}
                        </div>
                    </form>
                ) : (
                    <p className="i-empty">{t('profileEditor.pickSite')}</p>
                )}
            </div>
            {message && (
                <p className="i-message" role="status">
                    {message}
                </p>
            )}
        </dialog>
    );
}
