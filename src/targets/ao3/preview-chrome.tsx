import React, { useMemo, useRef, useState } from 'react';
import parse from 'html-react-parser';
import { DirPopover } from '../../uikit/dir-popover';
import { CopyToClipboardButton } from '../../ui/components/post-preview/copy-to-clipboard-button';
import { PostedStatus } from '../../ui/components/post-preview/posted-status';
import { SplitPrompt } from '../../ui/components/post-preview/split-prompt';
import { SiteTargetPreviewProps, ErrorMessage as GenericErrorMessage } from '../types';
import { RenderConfig } from './config';
import { ERRORS, AO3_APPROX_MAX_PAYLOAD_SIZE } from './diagnostics';
import { EXPORT_ACTIONS } from './export-actions';
import { countWords } from '../../util/word-count';

function ErrorList({ errors }: { errors: GenericErrorMessage[] }) {
    const seenTypes = new Set<string>();

    return (
        <ul className="i-errors">
            {errors.map(({ id, props }, i) => {
                const Component = (ERRORS as any)[id];
                const isFirstOfType = !seenTypes.has(id.toString());
                seenTypes.add(id.toString());
                return (
                    <li className="i-error" key={'r' + i}>
                        <Component {...props} isFirstOfType={isFirstOfType} />
                    </li>
                );
            })}
        </ul>
    );
}

function PostSize({ size }: { size: number }) {
    const byteSize = size;

    let sizeLabel;
    if (size < 1000) {
        sizeLabel = size + ' bytes';
    } else {
        size = +(size / 1000).toFixed(2);
        if (size < 1000) {
            sizeLabel = size + ' kB';
        } else {
            size = +(size / 1000).toFixed(2);
            sizeLabel = size + ' MB';
        }
    }

    let sizeOfMax = byteSize / AO3_APPROX_MAX_PAYLOAD_SIZE;

    return (
        <span
            className="post-size-meter"
            style={
                {
                    '--size-of-max': Math.min(1, sizeOfMax),
                } as any
            }
        >
            {sizeLabel}{' '}
            {sizeOfMax >= 1 ? (
                <span className="i-warning">probably too large</span>
            ) : sizeOfMax >= 0.95 ? (
                <span className="i-warning">close to size limit</span>
            ) : null}
        </span>
    );
}

function ChromeGlyph({
    width,
    small,
    muted,
    accent,
}: {
    width: number;
    small?: boolean;
    muted?: boolean;
    accent?: boolean;
}) {
    const className =
        'eo3-chrome-glyph' +
        (small ? ' is-small' : '') +
        (muted ? ' is-muted' : '') +
        (accent ? ' is-accent' : '');
    return <span className={className} style={{ width: `${width}em` }} />;
}

/**
 * The work's title, byline or chapter title, edited in place: it looks like the text AO3 shows
 * (Work Skin styles apply to it too), with a faint dashed underline to say it can be edited.
 */
function PrefaceField({
    label,
    placeholder,
    value,
    maxLength,
    onChange,
}: {
    label: string;
    placeholder: string;
    value: string;
    maxLength?: number;
    onChange: (value: string) => void;
}) {
    return (
        <span className="eo3-preface-field" data-value={value || placeholder}>
            <input
                aria-label={label}
                title={`Edit the ${label.toLowerCase()}`}
                placeholder={placeholder}
                value={value}
                maxLength={maxLength}
                size={1}
                onChange={(e) => onChange(e.target.value)}
            />
        </span>
    );
}

export function Ao3PreviewHeader({
    exportOutput,
    workTitle,
    author,
    onWorkTitleChange,
    onAuthorChange,
    onPartTitleChange,
    part,
    posting,
    sizing,
    error,
    renderErrors,
    asyncErrors,
    chapterBody,
    editPanel,
}: SiteTargetPreviewProps<RenderConfig>) {
    const errorBtn = useRef<HTMLButtonElement>(null);
    const [errorsOpen, setErrorsOpen] = useState(false);

    const errorCount = renderErrors.length + asyncErrors.length;
    const html = exportOutput.get('html') ?? '';
    const words = useMemo(() => countWords(html), [html]);
    const parsedHtml = useMemo(() => parse(html), [html]);
    const wordsLabel = `${words.toLocaleString('en-US')} word${words === 1 ? '' : 's'}`;

    return (
        <React.Fragment>
            <div className="prose-container ao3-main">
                <div id="outer" className="wrapper inner-prose prose p-prose co-prose ao3-renderer">
                    <header id="header" className="region eo3-chrome-inert" aria-hidden="true">
                        <h1 className="heading">
                            <span className="eo3-chrome-brand">fanf.ink</span>
                        </h1>

                        <div id="greeting">
                            <ul className="user navigation actions">
                                <li>
                                    <span className="eo3-chrome-user-item">
                                        <ChromeGlyph width={1.4} />
                                        <ChromeGlyph width={2.8} />
                                    </span>
                                </li>
                                <li>
                                    <span className="eo3-chrome-user-item">
                                        <ChromeGlyph width={2.3} />
                                    </span>
                                </li>
                                <li>
                                    <span className="eo3-chrome-user-item">
                                        <ChromeGlyph width={1.8} />
                                        <ChromeGlyph width={1.8} />
                                    </span>
                                </li>
                            </ul>

                            <span className="eo3-chrome-avatar">
                                <svg viewBox="0 0 24 24" width="16" height="16">
                                    <circle cx="12" cy="9" r="3.6" fill="currentColor" />
                                    <path
                                        d="M5.5 19.2c1.2-3.1 3.7-4.7 6.5-4.7s5.3 1.6 6.5 4.7"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2.1"
                                        strokeLinecap="round"
                                    />
                                </svg>
                            </span>
                        </div>

                        <div className="eo3-chrome-primary-wrap">
                            <ul className="primary navigation actions">
                                <li>
                                    <span className="eo3-chrome-primary-item">
                                        <ChromeGlyph width={4.4} />
                                    </span>
                                </li>
                                <li>
                                    <span className="eo3-chrome-primary-item">
                                        <ChromeGlyph width={3.6} />
                                    </span>
                                </li>
                                <li>
                                    <span className="eo3-chrome-primary-item">
                                        <ChromeGlyph width={3.4} />
                                    </span>
                                </li>
                                <li>
                                    <span className="eo3-chrome-primary-item">
                                        <ChromeGlyph width={3.0} />
                                    </span>
                                </li>
                                <li className="search">
                                    <div className="eo3-chrome-search">
                                        <span className="eo3-chrome-search-input">
                                            <ChromeGlyph width={4.8} muted />
                                        </span>
                                        <span className="eo3-chrome-btn eo3-chrome-search-btn">
                                            <ChromeGlyph width={2.8} />
                                        </span>
                                    </div>
                                </li>
                            </ul>
                        </div>

                        <div className="clear"></div>
                    </header>

                    <div id="inner" className="wrapper">
                        <div id="main" className="chapters-show region" role="main">
                            <div className="flash"></div>
                            <div className="work">
                                <h3 className="landmark heading">Work Header</h3>

                                <div id="work-skin" className="wrapper">
                                    <div id="workskin">
                                        <div className="preface group">
                                            <h2 className="title heading">
                                                <PrefaceField
                                                    label="Work title"
                                                    placeholder="Fic Title"
                                                    value={workTitle}
                                                    maxLength={140}
                                                    onChange={onWorkTitleChange}
                                                />
                                            </h2>
                                            <h3 className="byline heading">
                                                <a rel="author">
                                                    <PrefaceField
                                                        label="Author"
                                                        placeholder="Author Name"
                                                        value={author}
                                                        onChange={onAuthorChange}
                                                    />
                                                </a>
                                            </h3>
                                        </div>

                                        <div id="chapters">
                                            <div className="chapter" id="chapter-2">
                                                <h3 className="landmark heading">
                                                    Chapter Management
                                                </h3>
                                                <div
                                                    className="post-header"
                                                    style={{ float: 'right', clear: 'left' }}
                                                >
                                                    <span className="i-errors-container">
                                                        <button
                                                            ref={errorBtn}
                                                            className={
                                                                'i-errors-button action' +
                                                                (errorCount ? ' has-errors' : '')
                                                            }
                                                            disabled={!errorCount}
                                                            onClick={() => setErrorsOpen(true)}
                                                            aria-label={
                                                                errorCount === 1
                                                                    ? '1 error'
                                                                    : `${errorCount} errors`
                                                            }
                                                        >
                                                            <span className="i-errors-icon">!</span>
                                                            <span className="i-errors-count">
                                                                {errorCount}
                                                            </span>
                                                        </button>
                                                        <DirPopover
                                                            anchor={errorBtn.current}
                                                            open={errorsOpen}
                                                            onClose={() => setErrorsOpen(false)}
                                                        >
                                                            <ErrorList
                                                                errors={renderErrors.concat(
                                                                    asyncErrors
                                                                )}
                                                            />
                                                        </DirPopover>
                                                    </span>
                                                </div>
                                                <div className="chapter-edit-tools">
                                                    <span className="chapter-word-count">
                                                        {wordsLabel}
                                                    </span>
                                                    {editPanel && (
                                                        <button
                                                            className="action"
                                                            disabled={editPanel.open}
                                                            title={
                                                                editPanel.open
                                                                    ? 'The edit panel is open'
                                                                    : undefined
                                                            }
                                                            onClick={editPanel.onOpen}
                                                        >
                                                            Open edit panel
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="chapter preface group">
                                                    <h3 className="title">
                                                        <a className="eo3-chrome-dead-link">
                                                            Chapter {part.index + 1}
                                                        </a>
                                                        :{' '}
                                                        <PrefaceField
                                                            label="Chapter title"
                                                            placeholder="Chapter Title"
                                                            value={part.title}
                                                            onChange={onPartTitleChange}
                                                        />
                                                    </h3>
                                                </div>

                                                <div className="userstuff module" role="article">
                                                    <h3 className="landmark heading" id="work">
                                                        Chapter Text
                                                    </h3>
                                                    {chapterBody ?? parsedHtml}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div id="feedback" className="feedback">
                                <h3 className="landmark heading">Actions</h3>
                                <div
                                    className="post-footer-simulate"
                                    data-export-actions
                                    role="region"
                                    aria-label="Export options"
                                    tabIndex={-1}
                                >
                                    <span
                                        className="post-word-count"
                                        title="Counted here; AO3's count can differ slightly"
                                    >
                                        ≈ {wordsLabel}
                                    </span>
                                    <PostSize size={html.length} />
                                    <SplitPrompt
                                        sizing={sizing}
                                        partName={`Chapter ${part.index + 1}`}
                                        siteName="AO3"
                                    />
                                    <PostedStatus
                                        posting={posting}
                                        partName={`Chapter ${part.index + 1}`}
                                    />
                                    {EXPORT_ACTIONS.map((action) => (
                                        <CopyToClipboardButton
                                            key={action.id}
                                            action={action}
                                            exportOutput={exportOutput}
                                            disabled={!!error}
                                            onCopied={posting.onCopied}
                                        />
                                    ))}
                                </div>

                                <div id="kudos_message"></div>

                                <div id="kudos" className="eo3-chrome-inert" aria-hidden="true">
                                    <div className="kudos eo3-chrome-kudos">
                                        <span className="eo3-chrome-kudos-mark">
                                            <svg viewBox="0 0 24 24" width="20" height="20">
                                                <path
                                                    d="M12 3.5 14.6 9.4 20.5 12 14.6 14.6 12 20.5 9.4 14.6 3.5 12 9.4 9.4Z"
                                                    fill="currentColor"
                                                />
                                            </svg>
                                        </span>
                                        <span className="eo3-chrome-glyph-row">
                                            <ChromeGlyph width={5.2} accent />
                                            <ChromeGlyph width={1.8} />
                                            <ChromeGlyph width={1.4} />
                                            <ChromeGlyph width={3.2} />
                                            <ChromeGlyph width={2.1} />
                                            <ChromeGlyph width={2.8} />
                                            <ChromeGlyph width={1.4} />
                                            <ChromeGlyph width={2.0} />
                                            <ChromeGlyph width={2.6} />
                                        </span>
                                    </div>
                                </div>

                                <div
                                    id="add_comment_placeholder"
                                    className="eo3-chrome-inert"
                                    aria-hidden="true"
                                >
                                    <div id="add_comment">
                                        <div className="post comment">
                                            <div className="eo3-chrome-comment-box">
                                                <div className="eo3-chrome-comment-header">
                                                    <span className="eo3-chrome-glyph-row">
                                                        <ChromeGlyph width={4.2} />
                                                        <ChromeGlyph width={1.4} />
                                                    </span>
                                                    <span className="eo3-chrome-select">
                                                        <ChromeGlyph width={3.6} />
                                                        <svg
                                                            className="eo3-chrome-caret"
                                                            viewBox="0 0 10 6"
                                                            width="9"
                                                            height="6"
                                                        >
                                                            <path
                                                                d="M1 1.25 5 5 9 1.25"
                                                                fill="none"
                                                                stroke="currentColor"
                                                                strokeWidth="1.4"
                                                                strokeLinecap="round"
                                                                strokeLinejoin="round"
                                                            />
                                                        </svg>
                                                    </span>
                                                </div>

                                                <div className="eo3-chrome-footnote">
                                                    <span className="eo3-chrome-glyph-row">
                                                        <ChromeGlyph width={2.4} small />
                                                        <ChromeGlyph width={1.9} small />
                                                        <ChromeGlyph width={1.8} small />
                                                        <ChromeGlyph width={3.0} small />
                                                        <ChromeGlyph width={2.3} small />
                                                    </span>
                                                    <span className="eo3-chrome-help-badge">
                                                        <span className="eo3-chrome-help-dot" />
                                                    </span>
                                                </div>

                                                <div className="eo3-chrome-textarea" />

                                                <div className="eo3-chrome-comment-footer">
                                                    <span className="eo3-chrome-glyph-row">
                                                        <ChromeGlyph width={2.0} small />
                                                        <ChromeGlyph width={4.4} small />
                                                        <ChromeGlyph width={1.7} small />
                                                    </span>
                                                    <span className="eo3-chrome-btn">
                                                        <ChromeGlyph width={3.8} />
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="clear"></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <hr />
        </React.Fragment>
    );
}
