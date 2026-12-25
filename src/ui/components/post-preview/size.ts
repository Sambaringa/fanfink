/** Close enough to a site's size limit to say so. */
const NEAR_LIMIT = 0.95;

export const isNearLimit = (size: number, max: number) => size >= max * NEAR_LIMIT;

function amount(size: number): string {
    if (size < 1000) return `${size} bytes`;
    const [value, unit] = size < 1_000_000 ? [size / 1000, 'kB'] : [size / 1_000_000, 'MB'];
    return `${+value.toFixed(value < 100 ? 1 : 0)} ${unit}`;
}

/** "8.1 kB of 500 kB", or "8.1 kB" where the site has no limit. */
export const formatSize = (size: number, max: number | null) =>
    max ? `${amount(size)} of ${amount(max)}` : amount(size);
