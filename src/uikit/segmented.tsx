import { ReactNode } from 'react';
import './shell.css';

/** A row of buttons of which one is on. */
export function Segmented<T extends string>({
    label,
    value,
    options,
    onChange,
    small,
}: {
    /** Accessible name for the group. */
    label: string;
    value: T;
    options: readonly { value: T; label: string; icon?: ReactNode; title?: string }[];
    onChange: (value: T) => void;
    small?: boolean;
}) {
    return (
        <div className={'segmented' + (small ? ' is-small' : '')} role="group" aria-label={label}>
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    aria-pressed={option.value === value}
                    title={option.title}
                    onClick={() => onChange(option.value)}
                >
                    {option.icon}
                    <span data-label={option.label}>{option.label}</span>
                </button>
            ))}
        </div>
    );
}
