import React, { useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { translatePlural } from '../../i18n/messages';

import { DirPopover } from '../../uikit/dir-popover';
import { RenderConfigEditor } from '../../ui/components/post-preview';
import { DarkThemeButton } from '../../ui/components/post-preview/dark-theme-button';
import { SiteTargetPreviewProps, ErrorMessage as GenericErrorMessage } from '../types';
import { RenderConfig } from './config';
import { ERRORS } from './fallback-renderer';
import type { I18nContextValue } from '../../i18n/context';

function ErrorList({ errors, t }: { errors: GenericErrorMessage[]; t: I18nContextValue['t'] }) {
    const seenTypes = new Set<string>();

    return (
        <ul className="i-errors" data-empty-label={t('errors.none')}>
            {errors.map(({ id, props }, i) => {
                const Component = (ERRORS as any)[id];
                const isFirstOfType = !seenTypes.has(id.toString());
                seenTypes.add(id.toString());
                return (
                    <li className="i-error" key={'r' + i}>
                        <Component {...props} t={t} isFirstOfType={isFirstOfType} />
                    </li>
                );
            })}
        </ul>
    );
}

export function CohostPreviewHeader({
    plugin,
    hasLiveRenderer,
    previewConfig,
    onPreviewConfigChange,
    renderErrors,
    asyncErrors,
}: SiteTargetPreviewProps<RenderConfig>) {
    const errorBtn = useRef<HTMLButtonElement>(null);
    const [errorsOpen, setErrorsOpen] = useState(false);
    const { t, locale } = useI18n();

    const errorCount = renderErrors.length + asyncErrors.length;

    return (
        <React.Fragment>
            <div className="post-header">
                <span className="i-settings-container">
                    <RenderConfigEditor
                        plugin={plugin}
                        hasLiveRenderer={hasLiveRenderer}
                        config={previewConfig}
                        onConfigChange={onPreviewConfigChange}
                    />
                    <DarkThemeButton
                        isDark={previewConfig.darkTheme}
                        onClick={() =>
                            onPreviewConfigChange({
                                ...previewConfig,
                                darkTheme: !previewConfig.darkTheme,
                            })
                        }
                    />
                </span>
                <span className="i-errors-container">
                    <button
                        ref={errorBtn}
                        className={'i-errors-button' + (errorCount ? ' has-errors' : '')}
                        disabled={!errorCount}
                        onClick={() => setErrorsOpen(true)}
                        aria-label={translatePlural(t, 'cohost.errors', errorCount, locale)}
                    >
                        <span className="i-errors-icon">!</span>
                        <span className="i-errors-count">{errorCount}</span>
                    </button>
                    <DirPopover
                        anchor={errorBtn.current}
                        open={errorsOpen}
                        onClose={() => setErrorsOpen(false)}
                    >
                        <ErrorList errors={renderErrors.concat(asyncErrors)} t={t} />
                    </DirPopover>
                </span>
            </div>
            <hr />
        </React.Fragment>
    );
}
