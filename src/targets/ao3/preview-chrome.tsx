import React, { useMemo } from 'react';
import parse from 'html-react-parser';
import { SiteTargetPreviewProps } from '../types';
import { RenderConfig } from './config';
import { useI18n } from '../../i18n';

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
    labelKey,
    placeholderKey,
    editTitleKey,
    value,
    maxLength,
    onChange,
}: {
    labelKey: string;
    placeholderKey: string;
    editTitleKey: string;
    value: string;
    maxLength?: number;
    onChange: (value: string) => void;
}) {
    const { t } = useI18n();

    const label = t(labelKey);
    const placeholder = t(placeholderKey);

    return (
        <span className="eo3-preface-field" data-value={value || placeholder}>
            {/* A textarea, so a long title wraps as it does on the page. */}
            <textarea
                aria-label={label}
                title={t(editTitleKey)}
                placeholder={placeholder}
                value={value}
                maxLength={maxLength}
                rows={1}
                cols={1}
                onChange={(e) => onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                }}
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
    partMenu,
    part,
    chapterBody,
}: SiteTargetPreviewProps<RenderConfig>) {
    const { t } = useI18n();
    const html = exportOutput.get('html') ?? '';
    const parsedHtml = useMemo(() => parse(html), [html]);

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
                                                    labelKey="ao3.preface.workTitle.label"
                                                    placeholderKey="ao3.preface.workTitle.placeholder"
                                                    editTitleKey="ao3.preface.workTitle.edit"
                                                    value={workTitle}
                                                    maxLength={140}
                                                    onChange={onWorkTitleChange}
                                                />
                                            </h2>
                                            <h3 className="byline heading">
                                                <a rel="author">
                                                    <PrefaceField
                                                        labelKey="ao3.preface.author.label"
                                                        placeholderKey="ao3.preface.author.placeholder"
                                                        editTitleKey="ao3.preface.author.edit"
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
                                                <div className="chapter preface group">
                                                    <h3 className="title">
                                                        {/* AO3 has a link here, which Work Skins can style. */}
                                                        <a
                                                            className="eo3-chapter-menu"
                                                            role="button"
                                                            tabIndex={0}
                                                            title={t('ao3.chapterMenu.title')}
                                                            aria-haspopup="menu"
                                                            aria-expanded={partMenu.open}
                                                            onClick={(e) =>
                                                                partMenu.show(e.currentTarget)
                                                            }
                                                            onKeyDown={(e) => {
                                                                if (
                                                                    e.key !== 'Enter' &&
                                                                    e.key !== ' '
                                                                )
                                                                    return;
                                                                e.preventDefault();
                                                                partMenu.show(e.currentTarget);
                                                            }}
                                                        >
                                                            {t('ao3.chapter', {
                                                                number: part.index + 1,
                                                            })}
                                                        </a>
                                                        :{' '}
                                                        <PrefaceField
                                                            labelKey="ao3.preface.chapterTitle.label"
                                                            placeholderKey="ao3.preface.chapterTitle.placeholder"
                                                            editTitleKey="ao3.preface.chapterTitle.edit"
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
