/**
 * Run last: the offline package must come from the bytes the deployment will serve,
 * including every Vite entry, dynamic import, worker, font and emitted example.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const template = await readFile(new URL('./offline-worker.js', import.meta.url), 'utf8');
const fromDist = (name) => new URL(name, dist);
const assets = (
    await readdir(fromDist('assets/'), { recursive: true, withFileTypes: true })
).filter((entry) => entry.isFile() && !entry.name.endsWith('.map'));
const { relative, join, sep } = await import('node:path');
const { fileURLToPath } = await import('node:url');
const output = fileURLToPath(dist);
const paths = assets
    .map((entry) => relative(output, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
if (
    !paths.some((path) => /svelte-worker.*\.js$/.test(path)) ||
    !paths.some((path) => path.endsWith('.css'))
) {
    throw new Error('Offline asset output unexpectedly lacks editor CSS or the Svelte worker.');
}

const files = [];
for (const path of ['index.html', 'about/brand/eo3.svg', ...paths]) {
    const bytes = await readFile(fromDist(path));
    files.push({
        url: path === 'index.html' ? '/' : '/' + path.split('/').map(encodeURIComponent).join('/'),
        integrity: 'sha256-' + createHash('sha256').update(bytes).digest('base64'),
        size: bytes.length,
    });
}
const total = files.reduce((sum, file) => sum + file.size, 0);
if (total > 24 * 1024 * 1024) {
    throw new Error(
        `Offline editor grew to ${total} bytes; review its download budget before increasing the limit.`
    );
}
const version = createHash('sha256').update(JSON.stringify(files)).update(template).digest('hex');
const manifest = { version, files };
await writeFile(fromDist('offline-manifest.json'), JSON.stringify(manifest));
await writeFile(
    fromDist('sw.js'),
    template.replace('/* OFFLINE_BUILD */ null', JSON.stringify(manifest))
);
await writeFile(
    fromDist('_headers'),
    '/sw.js\n  Cache-Control: no-cache\n/offline-manifest.json\n  Cache-Control: no-cache\n'
);
console.log(
    `Offline editor ${version.slice(0, 10)}: ${files.length} files / ${(
        total /
        1024 /
        1024
    ).toFixed(2)} MiB uncompressed`
);
