import { useEffect, useState } from 'react';
import { Document } from '../document';
import { Button } from '../uikit/button';
import { getExampleDocument } from '../storage';
import './examples.css';
import { useI18n } from '../i18n';

interface ExamplesProps {
    onLoad: (doc: Document, id: string) => void;
}

interface ExampleDef {
    title: string;
    description: string;
}

export function ExamplesMenu({ onLoad }: ExamplesProps) {
    const { t, locale } = useI18n();
    const [loading, setLoading] = useState(false);
    const [loadingExample, setLoadingExample] = useState(false);
    const [error, setError] = useState<any>(null);
    const [items, setItems] = useState<Record<string, ExampleDef>>({});

    const load = () => {
        setLoading(true);
        setItems({});
        setError(null);

        (async () => {
            const res = await fetch(new URL('../../assets/examples/index.json', import.meta.url));
            if (!res.ok) throw await res.text();
            return await res.json();
        })()
            .then((items) => {
                setLoading(false);
                setItems(items);
            })
            .catch((error) => {
                setLoading(false);
                setError(error);
            });
    };
    useEffect(() => {
        load();
    }, []);

    const loadExample = (id: string) => {
        setLoadingExample(true);
        return getExampleDocument(id, locale)
            .then((doc) => {
                onLoad(doc, id);
            })
            .catch((err) => {
                throw new Error(t('examples.errorLoading', { error: err?.message || err }));
            })
            .finally(() => {
                setLoadingExample(false);
            });
    };

    let contents;
    if (loading) {
        contents = <div className="i-loading">{t('examples.loading')}</div>;
    } else if (error) {
        contents = (
            <div className="i-error">
                <div className="i-error-text">
                    {t('examples.error')}
                    <br />
                    {error.toString()}
                </div>
                <div className="i-retry-container">
                    <button onClick={() => load()}>{t('examples.retry')}</button>
                </div>
            </div>
        );
    } else {
        contents = (
            <ul className={'i-items' + (loadingExample ? ' is-loading-example' : '')}>
                {Object.entries(items).map(([id, item]) => (
                    <ExampleItem key={id} id={id} item={item} onLoad={() => loadExample(id)} />
                ))}
            </ul>
        );
    }

    return (
        <div className="examples-menu" role="group" aria-label={t('examples.title')}>
            <div className="i-header">
                <h2 className="i-title">{t('examples.title')}</h2>
                <p className="i-description">{t('examples.description')}</p>
            </div>
            {contents}
        </div>
    );
}

function ExampleItem({
    id,
    onLoad,
}: {
    id: string;
    item: ExampleDef;
    onLoad: () => Promise<void>;
}) {
    const { t } = useI18n();
    return (
        <li className="i-example-item">
            <div
                className="i-inner"
                role="group"
                aria-label={t(`examples.items.${id}.title`)}
            >
                <div className="i-details">
                    <div className="i-title">{t(`examples.items.${id}.title`)}</div>
                    <div className="i-description">{t(`examples.items.${id}.description`)}</div>
                </div>
                <div className="i-actions">
                    <Button className="i-load-button" run={onLoad}>
                        {t('examples.open')}
                    </Button>
                </div>
            </div>
        </li>
    );
}
