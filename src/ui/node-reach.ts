import type { AnyModule, Document, ModuleId, Part } from '../document';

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

/** "chapter 2", "chapters 2 and 4", "every chapter"; null for no parts. */
export function partList(indices: readonly number[], total: number, label: string): string | null {
    const lower = label.toLowerCase();
    if (!indices.length) return null;
    if (indices.length === total && total > 1) return 'every ' + lower;
    const numbers = indices.map((index) => String(index + 1));
    if (numbers.length === 1) return `${lower} ${numbers[0]}`;
    return `${lower}s ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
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
