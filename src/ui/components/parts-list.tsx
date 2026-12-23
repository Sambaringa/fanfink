import { Document, ModuleId } from '../../document';
import { copiedKey, targetTitle, useSiteTarget } from '../../targets/context';
import { Ao3Import } from './ao3-import';
import { ActionMenu } from './action-menu';
import { partActions } from './part-actions';
import './parts-list.css';
import { useI18n } from '../../i18n';
import { translatePlural } from '../../i18n/messages';

/**
 * The work's parts (chapters, posts) in order. Selecting a part shows it in the preview; each
 * part's menu opens its styles, created and wired on first use.
 */
export function PartsList({
    document,
    partId,
    copiedParts,
    onSelectPart,
    onSelectModule,
    removesContent = false,
}: PartsList.Props) {
    const target = useSiteTarget();
    const { t, locale } = useI18n();
    const label = target.plugin?.partLabel ?? t('partsList.partLabel');
    const displayLabel = target.plugin?.partLabelKey
        ? t(target.plugin.partLabelKey)
        : label;
    const parts = document.parts;
    const selectedId = parts.find((p) => p.id === partId)?.id ?? parts[0].id;
    // e.g. a detached part-styles module whose part was removed
    const unsentStyles = document.modules.filter(
        (mod) =>
            (mod.data as { language?: unknown } | null)?.language === 'css' &&
            !mod.sends.length &&
            !mod.namedSends.size
    );

    const addPart = async () => {
        const part = await document.addPartWithText(
            t('partsList.defaultTextTitle', { label: displayLabel })
        );
        onSelectPart(part.id);
    };

    return (
        <section className="parts-list" aria-label={t('partsList.heading')}>
            <header className="i-heading">
                <h2>{t('partsList.heading')}</h2>
                <button className="i-add" onClick={addPart}>
                    {t('partsList.add')}
                </button>
            </header>
            <ol className="i-parts">
                {parts.map((part, i) => {
                    const elsewhere = Object.keys(part.postedTo)
                        .filter((id) => id !== target.id)
                        .map(targetTitle);

                    const postedElsewhere = elsewhere.length
                        ? t('partsList.status.alsoPosted', {
                              elsewhere: elsewhere.join(', '),
                          })
                        : '';

                    return (
                        <li
                            key={part.id}
                            className={'i-part' + (part.id === selectedId ? ' is-selected' : '')}
                            onClick={() => onSelectPart(part.id)}
                        >
                            <button
                                className="i-select"
                                aria-pressed={part.id === selectedId}
                                aria-label={t('partsList.preview', { number: i + 1 })}
                                onClick={() => onSelectPart(part.id)}
                            >
                                {i + 1}
                            </button>
                            <input
                                className="i-title"
                                placeholder={t('partsList.titlePlaceholder', {
                                    number: i + 1,
                                })}
                                aria-label={t('partsList.titlePlaceholder', {
                                    number: i + 1,
                                })}
                                value={part.title}
                                onFocus={() => onSelectPart(part.id)}
                                onChange={(e) =>
                                    document.updatePart(part.id, { title: e.target.value })
                                }
                            />
                            {part.postedTo[target.id] ? (
                                <span
                                    className="i-badge"
                                    title={t('partsList.status.postedTitle', {
                                        date: part.postedTo[target.id].at,
                                        elsewhere: postedElsewhere,
                                    })}
                                >
                                    {t('partsList.status.posted')}
                                </span>
                            ) : copiedParts.includes(copiedKey(target.id, part.id)) ? (
                                <span
                                    className="i-badge is-warning"
                                    title={t('partsList.status.notMarkedTitle')}
                                >
                                    {t('partsList.status.notMarked')}
                                </span>
                            ) : elsewhere.length ? (
                                <span
                                    className="i-badge"
                                    title={t('partsList.status.onTitle', {
                                        elsewhere: elsewhere.join(', '),
                                    })}
                                >
                                    {t('partsList.status.on', {
                                        elsewhere: elsewhere.join(', '),
                                    })}
                                </span>
                            ) : null}
                            <ActionMenu
                                label={t('partsList.actions', { number: i + 1 })}
                                actions={partActions({
                                    document,
                                    part,
                                    index: i,
                                    label: displayLabel,
                                    removesContent,
                                    onSelectPart,
                                    onOpenModule: onSelectModule,
                                    t,
                                })}
                            />
                        </li>
                    );
                })}
            </ol>
            {unsentStyles.length > 0 && (
                <p className="i-unsent">
                    {translatePlural(t, 'partsList.unsentStyles', unsentStyles.length, locale)}{' '}
                    {unsentStyles.map((mod) => (
                        <button key={mod.id} onClick={() => onSelectModule(mod.id)}>
                            {mod.title || 'CSS'}
                        </button>
                    ))}
                </p>
            )}
            {target.id === 'ao3' && (
                <Ao3Import
                    document={document}
                    onSelectPart={onSelectPart}
                    onSelectModule={onSelectModule}
                />
            )}
        </section>
    );
}

namespace PartsList {
    export interface Props {
        document: Document;
        partId: string | null;
        /** Parts copied this session; unposted ones get a reminder badge. */
        copiedParts: string[];
        onSelectPart: (partId: string) => void;
        onSelectModule: (moduleId: ModuleId) => void;
        /**
         * Removing a part also removes the items only it lists: the simple view, where unwired
         * modules would have nowhere to show.
         */
        removesContent?: boolean;
    }
}
