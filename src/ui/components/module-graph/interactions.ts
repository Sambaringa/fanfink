import type { ModuleId } from '../../../document';

export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * How far to move copies of `boxes` so they sit below the originals without covering any node:
 * straight down, a grid step at a time.
 */
export function clearOffset(boxes: readonly Box[], occupied: readonly Box[], grid: number) {
    if (!boxes.length) return { x: 0, y: 0 };
    const top = Math.min(...boxes.map((box) => box.y));
    const bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const overlaps = (dy: number) =>
        boxes.some((box) =>
            occupied.some(
                (other) =>
                    box.x < other.x + other.width &&
                    other.x < box.x + box.width &&
                    box.y + dy < other.y + other.height + grid / 2 &&
                    other.y < box.y + dy + box.height + grid / 2
            )
        );
    let y = Math.ceil((bottom - top + grid) / grid) * grid;
    // every step clears at least part of a node, so this ends below the lowest one
    const lowest = Math.max(...occupied.map((box) => box.y + box.height), bottom);
    while (overlaps(y) && top + y < lowest + grid) y += grid;
    return { x: 0, y };
}

/** The graph node under a dropped connection, by id. */
export function dropTarget(element: Element | null): string | null {
    return element?.closest?.<HTMLElement>('.react-flow__node')?.dataset.id ?? null;
}

/**
 * The connection meant by dragging from a port and letting go anywhere on another node: the
 * plain input when there is one, or a new named input. Null when neither end can take it.
 */
export function connectionBetween(
    from: { nodeId: string | null; handleId: string | null },
    over: string,
    accepts: (id: ModuleId) => { inputs: boolean; namedInputs: boolean }
): { source: ModuleId; target: ModuleId; named: boolean } | null {
    const { nodeId, handleId } = from;
    if (!nodeId || nodeId === over) return null;
    if (handleId === 'out') {
        const { inputs, namedInputs } = accepts(over);
        if (!inputs && !namedInputs) return null;
        return { source: nodeId, target: over, named: !inputs };
    }
    if (handleId === 'in' || handleId === 'css') {
        return { source: over, target: nodeId, named: false };
    }
    if (handleId === 'named-new') return { source: over, target: nodeId, named: true };
    return null;
}

/**
 * The pan along one axis that shows `start`–`end` in a view of `size`, moving as little as
 * possible from `pan`; what doesn't fit shows from its start.
 */
export function panToShow(start: number, end: number, pan: number, size: number, margin = 16) {
    const showsStart = margin - start;
    const showsEnd = size - margin - end;
    if (showsEnd < showsStart) return showsStart;
    return Math.min(showsEnd, Math.max(showsStart, pan));
}
