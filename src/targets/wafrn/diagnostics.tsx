/** Everything wafrn will change about a post, as reported by ./index.tsx. */
import type { Translate } from '../../i18n/messages';

interface ErrProps {
    isFirstOfType: boolean;
    t: Translate;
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
        const tag = `<${tagNameOf(node)}>`;
        return (
            <div>
                {removedContents
                    ? t('wafrn.diagnostics.stripElement.removed', { tag })
                    : t('wafrn.diagnostics.stripElement.unwrapped', { tag })}
                {isFirstOfType && (
                    <div className="quick-help">{t('wafrn.diagnostics.stripElement.help')}</div>
                )}
            </div>
        );
    },
    'strip-attribute'({ node, attr, t }: { node: Element; attr: string; t: Translate }) {
        return (
            <div>
                {t('wafrn.diagnostics.stripAttribute.removed')} <code>{attr}</code>{' '}
                {t('wafrn.diagnostics.stripAttribute.on', { tag: `<${tagNameOf(node)}>` })}
            </div>
        );
    },
    'css-property-dropped'({ property, isFirstOfType, t }: { property: string } & ErrProps) {
        return (
            <div>
                {t('wafrn.diagnostics.cssPropertyDropped')} <code>{property}</code>
                {isFirstOfType && (
                    <div className="quick-help">
                        {t('wafrn.diagnostics.cssPropertyDropped.help')}
                    </div>
                )}
            </div>
        );
    },
    'invalid-css'({ message, t }: { message: string; t: Translate }) {
        return (
            <div>
                {t('wafrn.diagnostics.invalidCss')} <code>{message}</code>
            </div>
        );
    },
    'image-not-shown'({ src, isFirstOfType, t }: { src: string } & ErrProps) {
        return (
            <div>
                {t('wafrn.diagnostics.imageNotShown')}{' '}
                <code>
                    {src.slice(0, 80)}
                    {src.length > 80 ? '…' : ''}
                </code>
                {isFirstOfType && (
                    <div className="quick-help">{t('wafrn.diagnostics.imageNotShown.help')}</div>
                )}
            </div>
        );
    },
};
