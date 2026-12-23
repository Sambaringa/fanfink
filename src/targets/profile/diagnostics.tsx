/** Everything a custom-profile site will change about a post, as reported by ./target.tsx. */

import type { Locale } from '../../i18n/language';
import type { Translate } from '../types';
import { translatePlural } from '../../i18n/messages';

interface DiagnosticProps {
    t: Translate;
    locale: Locale;
}

interface ErrProps extends DiagnosticProps {
    isFirstOfType: boolean;
}

function tagNameOf(node: Element): string {
    return node?.tagName ? node.tagName.toLowerCase() : '???';
}

export const ERRORS = {
    'strip-element'({
        node,
        removedContents,
        isFirstOfType,
        t,
    }: { node: Element; removedContents: boolean } & ErrProps) {
        return (
            <div>
                {removedContents ? (
                    <>{t('profileDiagnostics.stripElement.removedWithContents')} &lt;{tagNameOf(node)}&gt;</>
                ) : (
                    <>{t('profileDiagnostics.stripElement.removedTagOnly')} &lt;{tagNameOf(node)}&gt;</>
                )}
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('profileDiagnostics.stripElement.help')}
                    </div>
                )}
            </div>
        );
    },
    'strip-attribute'({
        node,
        attr,
        t,
    }: { node: Element; attr: string } & DiagnosticProps) {
        return (
            <div>
                {t('profileDiagnostics.stripAttribute.removed')} <code>{attr}</code>{' '}
                {t('profileDiagnostics.stripAttribute.onElement')} &lt;{tagNameOf(node)}&gt;
            </div>
        );
    },
    'css-property-dropped'({
        property,
        isFirstOfType,
        t,
    }: { property: string } & ErrProps) {
        return (
            <div>
                {t('profileDiagnostics.cssPropertyDropped')} <code>{property}</code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('profileDiagnostics.cssPropertyDroppedHelp')}
                    </div>
                )}
            </div>
        );
    },
    'styling-dropped'({ count, t, locale }: { count: number } & DiagnosticProps) {
        const formattedCount = new Intl.NumberFormat(locale).format(count);

        return (
            <div>
                {translatePlural(t, 'profileDiagnostics.stylingDropped', count, locale, {
                    count: formattedCount,
                })}
            </div>
        );
    },
    'invalid-css'({ message, t }: { message: string } & DiagnosticProps) {
        return (
            <div>
                {t('profileDiagnostics.invalidCss')} <code>{message}</code>
            </div>
        );
    },
    'class-collision'({ className, t }: { className: string } & DiagnosticProps) {
        return (
            <div>
                {t('profileDiagnostics.classCollision.prefix')} <code>{className}</code>.
                {' '}{t('profileDiagnostics.classCollision.suffix')}
            </div>
        );
    },
    'cross-part-css-conflict'({ selector, t }: { selector: string } & DiagnosticProps) {
        return (
            <div>
                <code>{selector}</code> {t('profileDiagnostics.crossPartCssConflict.suffix')}
            </div>
        );
    },
};