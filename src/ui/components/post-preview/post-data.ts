import type { PostedSnapshot } from '../../../document';
import type {
    ErrorMessage,
    SiteTargetExportOutput,
    SiteTargetPlugin,
} from '../../../targets/types';

/** One part (chapter, post) as it would be posted. */
export interface PostPart {
    id: string;
    /** 0-based. */
    index: number;
    title: string;
    output: SiteTargetExportOutput;
    posted: PostedSnapshot | null;
    /** Marked as posted, and different since. */
    changed: boolean;
    /** Copied this session but not marked as posted. */
    copiedUnmarked: boolean;
}

/** The site-wide stylesheet the parts share: AO3's Work Skin. */
export interface PostSkin {
    css: string;
    /**
     * `none`: the work has no styles to post. `new`: never posted. `same` and `changed`: compared
     * with the last time a part was marked as posted.
     */
    state: 'none' | 'new' | 'same' | 'changed';
    /** Rules added and removed since. */
    diff?: { added: number; removed: number };
    /** Recorded lifted rules no posted part needs. */
    unusedStyles: { className: string; css: string }[];
    /** Rules kept for chapters that were posted but never imported. */
    protectedStyles: { className: string; css: string }[];
    cleanupUnusedStyles(): void;
    pruneProtectedStyles(names: string[]): void;
}

/**
 * What the render on screen would post, worked out by `PostPreview` and shown by the Post panel
 * and the status bar.
 */
export interface PostData {
    plugin: SiteTargetPlugin<any>;
    /** The part on screen. */
    part: PostPart;
    /** All of them, in order. */
    parts: PostPart[];
    /** Null when the site has no shared stylesheet. */
    skin: PostSkin | null;
    /** Words and characters in the part on screen. */
    words: number;
    size: number;
    /** The site's approximate limit for one part, or null if it has none. */
    maxSize: number | null;
    /**
     * Splits the part on screen so its first piece fits comfortably under the limit, moving the
     * rest into a new part after it. Returns why it couldn't, or null once it has.
     */
    split(): string | null;
    /** What the site changes or drops, for the part on screen. */
    issues: ErrorMessage[];
    /** Rendering failed: there is nothing fit to copy. */
    failed: boolean;
    /**
     * False when only the part on screen is rendered exactly as the site does (cohost's real
     * renderer); the others can't be copied until they are opened.
     */
    canCopyOthers: boolean;
    /** Call after copying one of a part's outputs. */
    onCopied(partId: string, outputId: string): void;
    markPosted(partId: string): void;
    unmarkPosted(partId: string): void;
}
