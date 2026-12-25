import { useEffect, useState } from 'react';
import { lazy } from '../util/lazy';

type Examples = typeof import('./examples');

let loaded: Examples | null = null;

/** The built-in templates. They're large, so they load when a menu first lists them. */
export const loadExamples = lazy(() =>
    import('./examples').then((examples) => ({ default: (loaded = examples) }))
);

/** The built-in templates once something showing them is open; null until they have loaded. */
export function useExamples(open: boolean): Examples | null {
    const [examples, setExamples] = useState(loaded);
    useEffect(() => {
        if (!open || examples) return;
        let closed = false;
        loadExamples().then(
            (examples) => !closed && setExamples(examples),
            (error) => console.error('could not load the templates', error)
        );
        return () => {
            closed = true;
        };
    }, [open, examples]);
    return examples;
}
