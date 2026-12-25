import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react';
import { DirPopover } from '../uikit/dir-popover';
import './compact-popover.css';
import { useI18n } from '../i18n';

type Close = (afterClose?: () => void) => void;

/** The compact toolbar's selectors are short on the bar and full-length inside the popup. */
export function CompactPopover({
    label,
    value,
    buttonText,
    ellipsis,
    actionList,
    caption,
    notice,
    create,
    children,
}: {
    label: string;
    value?: string;
    buttonText?: string;
    ellipsis?: boolean;
    actionList?: boolean;
    caption?: ReactNode;
    notice?: string;
    create?: { name: string; run(): void };
    children(close: Close): ReactNode;
}) {
    const { t } = useI18n();
    const anchor = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const pending = useRef<(() => void) | undefined>(undefined);
    const close: Close = (afterClose) => {
        pending.current = afterClose;
        setOpen(false);
    };

    useEffect(() => {
        if (open || !pending.current) return;
        const action = pending.current;
        pending.current = undefined;
        action();
    }, [open]);

    useEffect(() => {
        const compact = window.matchMedia('(max-width: 700px)');
        const onResize = () => {
            if (!compact.matches) setOpen(false);
        };
        compact.addEventListener('change', onResize);
        return () => compact.removeEventListener('change', onResize);
    }, []);

    return (
        <div className={'compact-picker' + (caption ? ' has-caption' : '')}>
            <button
                type="button"
                ref={anchor}
                className={
                    'compact-trigger' +
                    (ellipsis ? ' is-ellipsis' : '') +
                    (notice ? ' has-notice' : '')
                }
                aria-label={value || notice ? label + ': ' + (value ?? notice) : label}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
            >
                {ellipsis ? (
                    <EllipsisIcon />
                ) : (
                    <>
                        <span className="i-value">{buttonText ?? value ?? label}</span>
                        {value && <Chevron />}
                    </>
                )}
            </button>
            {caption && <span className="i-caption">{caption}</span>}
            <DirPopover
                open={open}
                anchor={anchor.current}
                anchorBias="below"
                label={label}
                onClose={() => close()}
            >
                <div className={'compact-popup' + (actionList ? ' is-action-list' : '')}>
                    {create ? (
                        <header className="i-popup-heading">
                            <h2>{label}</h2>
                            <CompactChoice
                                className="compact-choice is-primary i-popup-new"
                                aria-label={t('compact.create') + ' ' + create.name}
                                onClick={() => close(create.run)}
                            >
                                {t('compact.create')}
                            </CompactChoice>
                        </header>
                    ) : (
                        !actionList && <h2>{label}</h2>
                    )}
                    {children(close)}
                </div>
            </DirPopover>
        </div>
    );
}

export function CompactChoice({
    children,
    current,
    className = 'compact-choice',
    ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { current?: boolean }) {
    return (
        <button type="button" className={className} {...props} aria-current={current || undefined}>
            <span>{children}</span>
            {current && (
                <svg
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                >
                    <path d="m4 10 4 4 8-8" />
                </svg>
            )}
        </button>
    );
}

export function EllipsisIcon() {
    return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="4" cy="10" r="1.35" />
            <circle cx="10" cy="10" r="1.35" />
            <circle cx="16" cy="10" r="1.35" />
        </svg>
    );
}

function Chevron() {
    return (
        <svg
            viewBox="0 0 20 20"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
        >
            <path d="m5 8 5 5 5-5" />
        </svg>
    );
}
