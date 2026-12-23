import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    copyFile,
    mkdir,
    readdir,
    rm,
    stat,
} from 'node:fs/promises';

const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..'
);

const source = path.join(root, 'assets', 'examples');
const target = path.join(root, 'dist', 'assets', 'examples');

const locales = ['en', 'ru', 'de', 'es', 'fr', 'zh-CN'];

const rootEntries = await readdir(source, { withFileTypes: true });

const rootFiles = rootEntries.filter(
    (entry) =>
        entry.isFile() &&
        (
            entry.name.endsWith('.toml') ||
            entry.name === 'index.json' ||
            entry.name === 'workskins.json'
        )
);

for (const required of ['default.toml', 'index.json', 'workskins.json']) {
    if (!rootFiles.some((entry) => entry.name === required)) {
        throw new Error(`Required example asset is missing: ${required}`);
    }
}

const copyPlan = rootFiles.map((entry) => ({
    source: path.join(source, entry.name),
    target: path.join(target, entry.name),
}));

for (const locale of locales) {
    const localeSource = path.join(source, locale);
    const entries = await readdir(localeSource, { withFileTypes: true });

    const jsonFiles = entries.filter(
        (entry) => entry.isFile() && entry.name.endsWith('.json')
    );

    if (jsonFiles.length === 0) {
        throw new Error(`No translation JSON files found for locale: ${locale}`);
    }

    for (const entry of jsonFiles) {
        copyPlan.push({
            source: path.join(localeSource, entry.name),
            target: path.join(target, locale, entry.name),
        });
    }
}

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

let totalBytes = 0;

for (const file of copyPlan) {
    await mkdir(path.dirname(file.target), { recursive: true });
    await copyFile(file.source, file.target);
    totalBytes += (await stat(file.source)).size;
}

console.log(
    `Copied ${copyPlan.length} example resources to dist/assets/examples ` +
    `(${(totalBytes / 1024 / 1024).toFixed(2)} MiB).`
);