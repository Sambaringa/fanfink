import { getMessages, translate } from '../../i18n/messages';
import type { Translate } from '../types';

export type { Translate } from '../types';

const englishMessages = getMessages('en');

const defaultTranslate: Translate = (key, values) =>
    translate(englishMessages, key, values);

/** How a site accepts styling; see docs/design/publishing-model.md ("Delivery strategies"). */
export type DeliveryStrategyId = 'shared-stylesheet' | 'inline' | 'embedded-style' | 'plain';

export const DELIVERY_STRATEGIES: Record<DeliveryStrategyId, string> = {
    'shared-stylesheet': 'profileEditor.delivery.sharedStylesheet',
    inline: 'profileEditor.delivery.inline',
    'embedded-style': 'profileEditor.delivery.embeddedStyle',
    plain: 'profileEditor.delivery.plain',
};

/**
 * A site described by data instead of code: what HTML it keeps, how it takes CSS and how big a
 * part may be. A generic target (./target.tsx) is built from it.
 */
export interface TargetProfile {
    id: string;
    title: string;
    /** What a part is called on the site ("Chapter", "Post", "Page"). */
    partLabel: string;
    /** Approximate size limit of one part's HTML, in characters. */
    partMaxChars?: number;
    delivery: DeliveryStrategyId;
    /** Allowed element names; anything else is unwrapped (its contents kept). */
    elements: string[];
    /** Allowed attributes per element name; the key `all` applies to every element. */
    attributes: Record<string, string[]>;
    /** Allowed URL protocols per `element.attribute` (`a.href`); `relative` allows scheme-less URLs. */
    protocols: Record<string, string[]>;
    /** Allowed CSS properties; absent means any property is kept. */
    cssProperties?: string[];
    /**
     * Allowed CSS properties in `style` attributes, when the site filters those differently
     * from stylesheets (wafrn filters attributes but not `<style>` blocks); defaults to
     * `cssProperties`.
     */
    styleAttributeProperties?: string[];
    /** Advanced: elements removed together with their contents (default: script, style, svg, …). */
    removeContents?: string[];
    /** Advanced: elements that get a space either side when unwrapped (default: block elements). */
    whitespaceElements?: string[];
}

/** Checks untrusted JSON (an imported profile) and fills defaults; returns an error message instead. */
export function parseProfile(
    value: unknown,
    t: Translate = defaultTranslate
): TargetProfile | string {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return 	t('profileValidation.jsonObject');
    const v = value as Record<string, unknown>;
    const strings = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === 'string');
    const stringLists = (x: unknown) =>
        !!x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).every(strings);

    if (typeof v.id !== 'string' || !/^[\w-]+$/.test(v.id)) {
        return t('profileValidation.idFormat');
    }
    if (typeof v.title !== 'string' || !v.title.trim()) return t('profileValidation.titleRequired');
    if (
        typeof v.delivery !== 'string' ||
        !Object.prototype.hasOwnProperty.call(DELIVERY_STRATEGIES, v.delivery)
    ) {
        return t('profileValidation.deliveryInvalid', { values: Object.keys(DELIVERY_STRATEGIES).join(', ') });
    }
    if (!strings(v.elements)) return t('profileValidation.elementsInvalid');
    if (v.attributes !== undefined && !stringLists(v.attributes)) {
        return t('profileValidation.attributesInvalid');
    }
    if (v.protocols !== undefined && !stringLists(v.protocols)) {
        return t('profileValidation.protocolsInvalid');
    }
    for (const key of [
        'cssProperties',
        'styleAttributeProperties',
        'removeContents',
        'whitespaceElements',
    ]) {
        if (v[key] !== undefined && !strings(v[key])) return t('profileValidation.listInvalid', { key });
    }
    if (
        v.partMaxChars !== undefined &&
        !(
            typeof v.partMaxChars === 'number' &&
            Number.isFinite(v.partMaxChars) &&
            v.partMaxChars > 0
        )
    ) {
        return t('profileValidation.partMaxCharsInvalid');
    }
    return {
        id: v.id,
        title: v.title.trim(),
        partLabel: typeof v.partLabel === 'string' && v.partLabel.trim() ? v.partLabel : 'Post',
        ...(v.partMaxChars ? { partMaxChars: v.partMaxChars as number } : {}),
        delivery: v.delivery as DeliveryStrategyId,
        elements: (v.elements as string[]).map((s) => s.toLowerCase()),
        attributes: (v.attributes as Record<string, string[]>) ?? {},
        protocols: (v.protocols as Record<string, string[]>) ?? {},
        ...lowercased(v, 'cssProperties'),
        ...lowercased(v, 'styleAttributeProperties'),
        ...lowercased(v, 'removeContents'),
        ...lowercased(v, 'whitespaceElements'),
    };
}

/** `{ [key]: lowercased list }` when the optional list is present, else nothing. */
function lowercased(v: Record<string, unknown>, key: string) {
    return Array.isArray(v[key]) ? { [key]: (v[key] as string[]).map((s) => s.toLowerCase()) } : {};
}

/** A starting point for a new profile: common formatting tags, links and images, inline styles. */
export function newProfile(id: string): TargetProfile {
    return {
        id,
        title: 'My site',
        partLabel: 'Post',
        delivery: 'inline',
        elements: [
            'a',
            'b',
            'blockquote',
            'br',
            'code',
            'div',
            'em',
            'h1',
            'h2',
            'h3',
            'hr',
            'i',
            'img',
            'li',
            'ol',
            'p',
            'pre',
            's',
            'small',
            'span',
            'strong',
            'sub',
            'sup',
            'u',
            'ul',
        ],
        attributes: {
            all: ['style', 'title'],
            a: ['href'],
            img: ['src', 'alt', 'width', 'height'],
        },
        protocols: { 'a.href': ['http', 'https', 'relative'], 'img.src': ['http', 'https'] },
    };
}
