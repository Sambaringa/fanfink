import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    copyFile,
    mkdir,
    readdir,
    readFile,
    rm,
    stat,
    writeFile,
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

// One dictionary per language: the offline editor downloads every file it ships.
const dictionaries = new Map();

for (const locale of locales) {
    const localeSource = path.join(source, locale);
    const entries = await readdir(localeSource, { withFileTypes: true });

    const jsonFiles = entries.filter(
        (entry) => entry.isFile() && entry.name.endsWith('.json')
    );

    if (jsonFiles.length === 0) {
        throw new Error(`No translation JSON files found for locale: ${locale}`);
    }

    const merged = {};
    for (const entry of jsonFiles) {
        const messages = JSON.parse(await readFile(path.join(localeSource, entry.name), 'utf8'));
        for (const [key, message] of Object.entries(messages)) {
            if (Object.hasOwn(merged, key) && merged[key] !== message) {
                throw new Error(`Two ${locale} examples translate ${key} differently.`);
            }
            merged[key] = message;
        }
    }
    dictionaries.set(locale, JSON.stringify(merged));
}

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

let totalBytes = 0;

for (const file of copyPlan) {
    await mkdir(path.dirname(file.target), { recursive: true });
    await copyFile(file.source, file.target);
    totalBytes += (await stat(file.source)).size;
}

for (const [locale, json] of dictionaries) {
    await writeFile(path.join(target, `${locale}.json`), json);
    totalBytes += Buffer.byteLength(json);
}

console.log(
    `Wrote ${copyPlan.length + dictionaries.size} example resources to dist/assets/examples ` +
    `(${(totalBytes / 1024 / 1024).toFixed(2)} MiB).`
);