import { createRef, PureComponent } from 'react';
import { Data, PlainTextData, HtmlData } from '../../document';
import { useI18n } from '../../i18n';
import './data-preview.css';

/** `source` shows HTML as its source, with the CSS that belongs to it, instead of rendered. */
export function DataPreview({ data, source = false }: { data: Data; source?: boolean }) {
    if (data instanceof HtmlData && source) {
        const css = data.css.trim();
        return <TextPreview text={css ? `${data.contents}\n\n/* CSS */\n${css}` : data.contents} />;
    } else if (data instanceof HtmlData) {
        const html = data.css ? `${data.contents}<style>${data.css}</style>` : data.contents;
        return <HtmlPreview html={html} />;
    } else if (data instanceof PlainTextData) {
        return <TextPreview text={data.contents} />;
    }
    return <UnknownPreview type={data.typeDescription()} />;
}

class HtmlPreview extends PureComponent<{ html: string }> {
    node = createRef<HTMLDivElement>();

    componentDidMount() {
        this.renderHtml();
    }

    componentDidUpdate(prevProps: { html: string }) {
        if (this.props.html !== prevProps.html) {
            this.renderHtml();
        }
    }

    renderHtml() {
        if (!this.node.current!.shadowRoot) {
            this.node.current!.attachShadow({ mode: 'open' });
        }
        const doc = new DOMParser().parseFromString(this.props.html, 'text/html');
        for (const node of doc.querySelectorAll('script, iframe')) {
            node.remove();
        }
        this.node.current!.shadowRoot!.innerHTML = doc.body.innerHTML;
    }

    render() {
        return <div className="data-preview-html" ref={this.node} />;
    }
}

function TextPreview({ text }: { text: string }) {
    return <div className="data-preview-text">{text}</div>;
}

function UnknownPreview({ type }: { type: string }) {
    const { t } = useI18n();
    return <div className="data-preview-unknown">{t('dataPreview.noPreview', { type })}</div>;
}
