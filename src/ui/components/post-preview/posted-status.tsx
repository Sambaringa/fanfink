import { PartPosting } from '../../../targets/types';
import { useState } from 'react';
import './posted-status.css';
import Checkbox from '../../../uikit/checkbox';
import { useI18n } from '../../../i18n';

/**
 * "Mark as posted" for the part on screen. Marking is explicit; copying a part without marking
 * it, or changing a posted part, shows a reminder.
 */
export function PostedStatus({ posting, partName }: { posting: PartPosting; partName: string }) {
    const { t } = useI18n();
    const { posted, copiedUnmarked, changedSincePosted, skinDiff, unusedStyles } = posting;
    const [selectedProtected, setSelectedProtected] = useState<string[]>([]);
    const skinChanged = !!skinDiff && (skinDiff.added > 0 || skinDiff.removed > 0);
    const skinDetails = (
        <>
            {skinChanged && (
                <span className="i-note is-warning">
                    {t('postedStatus.skinChanges', { added: skinDiff.added, removed: skinDiff.removed })}
                </span>
            )}
            {!!unusedStyles?.length && (
                <details className="skin-cleanup">
                    <summary>{t('postedStatus.unusedStylesCount', { count: unusedStyles.length })}</summary>
                    <ul>
                        {unusedStyles.map(({ className, css }) => (
                            <li key={className}>
                                <code>{className}</code>
                                <pre>{css}</pre>
                            </li>
                        ))}
                    </ul>
                    <button className="button-appearance" onClick={posting.cleanupUnusedStyles}>
                        {t('postedStatus.cleanupUnusedStyles')}
                    </button>
                </details>
            )}
            {!!posting.protectedStyles?.length && (
                <details className="skin-cleanup">
                    <summary>
                        {t('postedStatus.protectedStylesCount', { count: posting.protectedStyles.length })}
                    </summary>
                    <p>
                        {t('postedStatus.protectedStylesDescription')}
                    </p>
                    <ul>
                        {posting.protectedStyles.map(({ className, css }) => (
                            <li key={className}>
                                <label>
                                    <Checkbox
                                        checked={selectedProtected.includes(className)}
                                        onChange={(checked) =>
                                            setSelectedProtected((names) =>
                                                checked
                                                    ? [...names, className]
                                                    : names.filter((name) => name !== className)
                                            )
                                        }
                                    />{' '}
                                    <code>{className}</code>
                                </label>
                                <pre>{css}</pre>
                            </li>
                        ))}
                    </ul>
                    <button
                        className="button-appearance"
                        disabled={!selectedProtected.length}
                        onClick={() => {
                            posting.pruneProtectedStyles?.(selectedProtected);
                            setSelectedProtected([]);
                        }}
                    >
                        {t('postedStatus.removeSelectedStyles')}
                    </button>
                </details>
            )}
        </>
    );

    if (posted) {
        return (
            <div className="posted-status is-posted">
                {changedSincePosted ? (
                    <span className="i-note is-warning">
                        {t('postedStatus.changedSincePosted', { partName, date: posted.at })}
                    </span>
                ) : (
                    <span className="i-note">{t('postedStatus.postedAt', { date: posted.at })}</span>
                )}
                {(changedSincePosted || skinChanged) && (
                    <button className="button-appearance" onClick={posting.markPosted}>
                        {t('postedStatus.markAgain')}
                    </button>
                )}
                {skinDetails}
                <button className="i-link" onClick={posting.unmarkPosted}>
                    {t('postedStatus.unmark')}
                </button>
            </div>
        );
    }

    return (
        <div className="posted-status">
            {copiedUnmarked && (
                <span className="i-note is-warning">
                    {t('postedStatus.copiedUnmarked', { partName })}
                </span>
            )}
            <button className="button-appearance" onClick={posting.markPosted}>
                {t('postedStatus.markPosted')}
            </button>
            {skinDetails}
        </div>
    );
}
