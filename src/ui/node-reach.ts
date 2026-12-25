import type { AnyModule, Document, ModuleId, Part } from '../document';
import { lowerLabel, type Locale } from '../i18n/language';
import type { Translate } from '../i18n/messages';

/** Which nodes the nodes view's list shows. */
export type ListScope = 'selected' | 'scoped' | 'full';

/**
 * The parts (chapters, posts) each module ends up in, through any number of other modules, as
 * indices into `document.parts` in order. Modules that reach none are in the map with [].
 */
export function partReach(document: Document): Map<ModuleId, number[]> {
    const inputs = new Map<ModuleId, ModuleId[]>();
    for (const module of document.modules) {
        for (const target of [...module.sends, ...module.namedSends.keys()]) {
            const list = inputs.get(target);
            if (list) list.push(module.id);
            else inputs.set(target, [module.id]);
        }
    }
    const reach = new Map<ModuleId, number[]>(document.modules.map((module) => [module.id, []]));
    document.parts.forEach((part, index) => {
        const queue = [part.outputId];
        const seen = new Set<ModuleId>(queue);
        for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
            for (const source of inputs.get(id) ?? []) {
                if (seen.has(source)) continue;
                seen.add(source);
                reach.get(source)?.push(index);
                queue.push(source);
            }
        }
    });
    return reach;
}

/** Everything that feeds one part: its output and the modules that reach it. */
export function feeding(
    document: Document,
    part: Part,
    reach = partReach(document)
): Set<ModuleId> {
    const index = document.parts.indexOf(part);
    return new Set([
        part.outputId,
        ...document.modules
            .filter((module) => reach.get(module.id)!.includes(index))
            .map((module) => module.id),
    ]);
}

/** How a site names its parts: the shown label, and its translation key if it has one. */
export interface PartNaming {
    label: string;
    key?: string;
}

/** Parts whose plural we can translate. A custom site's own label is used as typed. */
const TRANSLATED_PARTS: Record<string, string> = {
    'preview.part.chapter': 'chapter',
    'cohost.partLabel': 'post',
};

/** "chapter 2", "chapters 2 and 4", "every chapter"; null for no parts. */
export function partList(
    indices: readonly number[],
    total: number,
    { label, key }: PartNaming,
    t: Translate,
    locale: Locale
): string | null {
    if (!indices.length) return null;
    const base = `nodeReach.${(key && TRANSLATED_PARTS[key]) || 'other'}`;
    const values = { label: lowerLabel(label, locale) };
    if (indices.length === total && total > 1) return t(`${base}.every`, values);
    const numbers = indices.map((index) => String(index + 1));
    if (numbers.length === 1) return t(`${base}.single`, { ...values, number: numbers[0] });
    // British English leaves out the comma before "and".
    const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : locale, { type: 'conjunction' });
    return t(`${base}.several`, { ...values, numbers: list.format(numbers) });
}

export interface Destination {
    id: ModuleId;
    /** The input's name on a node that takes named inputs. */
    as: string[];
    /** Its place in the list, or null for a part. */
    index: number | null;
    title: string;
}

/** The nodes a module sends to directly, and the parts (as indices) it sends to directly. */
export function destinations(
    document: Document,
    moduleId: ModuleId,
    titleOf: (id: ModuleId) => string
): { nodes: Destination[]; parts: number[] } {
    const module = document.findModule(moduleId);
    const nodes = new Map<ModuleId, Destination>();
    const parts: number[] = [];
    const add = (id: ModuleId, names: Iterable<string>) => {
        const part = document.parts.findIndex((item) => item.outputId === id);
        if (part >= 0) {
            if (!parts.includes(part)) parts.push(part);
            return;
        }
        const index = document.modules.findIndex((item) => item.id === id);
        if (index < 0) return;
        const known = nodes.get(id) ?? { id, as: [], index, title: titleOf(id) };
        known.as.push(...names);
        nodes.set(id, known);
    };
    for (const id of module?.sends ?? []) add(id, []);
    for (const [id, names] of module?.namedSends ?? []) add(id, names);
    return { nodes: [...nodes.values()], parts: parts.sort((a, b) => a - b) };
}

/** The modules the list shows, in render order. */
export function listed(
    document: Document,
    scope: ListScope,
    part: Part,
    selected: readonly ModuleId[]
): readonly AnyModule[] {
    if (scope === 'full') return document.modules;
    const shown = scope === 'scoped' ? feeding(document, part) : new Set(selected);
    return document.modules.filter((module) => shown.has(module.id));
}

/**
 * Moves `id` to position `to` among the `shown` ids. In `all`, it lands right beside the shown id
 * it passed last, so ids that aren't shown keep their places.
 */
export function placeAmong(
    all: readonly string[],
    shown: readonly string[],
    id: string,
    to: number
): string[] {
    const from = shown.indexOf(id);
    const beside = shown[Math.max(0, Math.min(to, shown.length - 1))];
    if (from < 0 || beside === id) return [...all];
    const next = all.filter((item) => item !== id);
    next.splice(next.indexOf(beside) + (to > from ? 1 : 0), 0, id);
    return next;
}
