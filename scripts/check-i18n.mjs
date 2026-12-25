import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = path.join(ROOT, 'src', 'i18n', 'locales');
const EXAMPLES_DIR = path.join(ROOT, 'assets', 'examples');
const LOCALES = ['en', 'ru', 'de', 'fr', 'es', 'zh-CN'];
const PLACEHOLDER_PATTERN = /\{\{.*?\}\}|\{[a-zA-Z_][a-zA-Z0-9_]*\}|\$\{.*?\}|%[sdif]/g;

/** Parses a flat JSON object while rejecting duplicate keys. */
function parseFlatJson(text, fileName) {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error(`${fileName} must contain a JSON object`);
    }
    const seen = new Set();
    for (const match of text.matchAll(/^\s*"((?:\\.|[^"\\])*)"\s*:/gm)) {
        const key = JSON.parse(`"${match[1]}"`);
        if (seen.has(key)) throw new Error(`${fileName}: Duplicate key: ${key}`);
        seen.add(key);
    }
    return data;
}

function loadJsonFile(filePath, displayName) {
    if (!fs.existsSync(filePath)) {
        console.log(`[ERROR] Missing file: ${displayName}`);
        return null;
    }
    try {
        const text = fs.readFileSync(filePath, 'utf8');
        return parseFlatJson(text, displayName);
    } catch (error) {
        console.log(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}

function getPlaceholders(value) {
    return (value.match(PLACEHOLDER_PATTERN) ?? []).sort();
}

function checkDictionaryPair(locale, label, english, translated, allowRussianPlurals) {
    let errors = 0;
    const englishKeys = new Set(Object.keys(english));
    const localeKeys = new Set(Object.keys(translated));

    const missing = [...englishKeys].filter((k) => !localeKeys.has(k)).sort();
    let extra = [...localeKeys].filter((k) => !englishKeys.has(k));

    if (allowRussianPlurals && locale === 'ru') {
        extra = extra.filter((key) => {
            if (!key.endsWith('.few') && !key.endsWith('.many')) return true;
            const base = key.slice(0, key.lastIndexOf('.'));
            return !(englishKeys.has(`${base}.one`) || englishKeys.has(`${base}.other`));
        });
    }
    extra.sort();

    if (missing.length) {
        console.log(`\n[ERROR] ${label}: missing ${missing.length} keys`);
        for (const key of missing) console.log(`  Missing: ${key}`);
        errors += missing.length;
    }
    if (extra.length) {
        console.log(`\n[ERROR] ${label}: ${extra.length} unknown keys`);
        for (const key of extra) console.log(`  Extra: ${key}`);
        errors += extra.length;
    }

    for (const key of [...englishKeys].filter((k) => Object.hasOwn(translated, k)).sort()) {
        const englishValue = english[key];
        const translatedValue = translated[key];
        if (typeof englishValue !== 'string') continue;
        if (typeof translatedValue !== 'string') {
            console.log(`[ERROR] ${label}: non-string value for key '${key}'`);
            errors += 1;
            continue;
        }
        if (englishValue.trim() && !translatedValue.trim()) {
            console.log(`[ERROR] ${label}: empty translation for '${key}'`);
            errors += 1;
            continue;
        }
        const enPlaceholders = getPlaceholders(englishValue);
        const trPlaceholders = getPlaceholders(translatedValue);
        if (JSON.stringify(enPlaceholders) !== JSON.stringify(trPlaceholders)) {
            console.log(`\n[ERROR] ${label}: placeholder mismatch in '${key}'`);
            console.log(`  English:     ${JSON.stringify(enPlaceholders)}`);
            console.log(`  Translation: ${JSON.stringify(trPlaceholders)}`);
            errors += 1;
        }
    }

    return errors;
}

console.log('='.repeat(60));
console.log('EO3 LOCALIZATION CHECK');
console.log('='.repeat(60));

const dictionaries = {};
let errors = 0;

console.log('\n[1] Checking UI locale JSON files...');
for (const locale of LOCALES) {
    const filePath = path.join(LOCALES_DIR, `${locale}.json`);
    const data = loadJsonFile(filePath, `src/i18n/locales/${locale}.json`);
    if (data !== null) {
        dictionaries[locale] = data;
        console.log(`[OK] ${locale}.json`);
    } else {
        errors += 1;
    }
}

if (!dictionaries.en) {
    console.log('\n[FATAL] English dictionary is unavailable.');
    process.exit(1);
}

console.log('\n[2] Checking UI translation keys and values...');
for (const [locale, data] of Object.entries(dictionaries)) {
    if (locale === 'en') continue;
    const pairErrors = checkDictionaryPair(locale, `${locale}.json`, dictionaries.en, data, true);
    if (!pairErrors) {
        console.log(`[OK] ${locale}: keys and values match English`);
    }
    errors += pairErrors;
}

console.log('\n[3] Checking localized example JSON files...');
const enExamplesDir = path.join(EXAMPLES_DIR, 'en');
const enExampleFiles = fs
    .readdirSync(enExamplesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
const enExamples = {};
for (const file of enExampleFiles) {
    const data = loadJsonFile(path.join(enExamplesDir, file), `assets/examples/en/${file}`);
    if (data !== null) enExamples[file] = data;
    else errors += 1;
}

for (const locale of LOCALES) {
    if (locale === 'en') continue;
    const localeDir = path.join(EXAMPLES_DIR, locale);
    if (!fs.existsSync(localeDir)) {
        console.log(`[ERROR] Missing examples directory: assets/examples/${locale}`);
        errors += 1;
        continue;
    }
    const files = fs
        .readdirSync(localeDir)
        .filter((f) => f.endsWith('.json'))
        .sort();
    const missingFiles = enExampleFiles.filter((f) => !files.includes(f));
    const extraFiles = files.filter((f) => !enExampleFiles.includes(f));
    let localeErrors = 0;
    for (const file of missingFiles) {
        console.log(`[ERROR] assets/examples/${locale}/${file}: missing file`);
        localeErrors += 1;
    }
    for (const file of extraFiles) {
        console.log(`[ERROR] assets/examples/${locale}/${file}: unexpected extra file`);
        localeErrors += 1;
    }
    for (const file of enExampleFiles) {
        if (!enExamples[file] || !files.includes(file)) continue;
        const data = loadJsonFile(path.join(localeDir, file), `assets/examples/${locale}/${file}`);
        if (data === null) {
            localeErrors += 1;
            continue;
        }
        localeErrors += checkDictionaryPair(
            locale,
            `assets/examples/${locale}/${file}`,
            enExamples[file],
            data,
            false
        );
    }
    if (!localeErrors) {
        console.log(`[OK] ${locale}: ${enExampleFiles.length} example files match English`);
    }
    errors += localeErrors;
}

console.log('\n' + '='.repeat(60));
console.log('SUMMARY');
console.log('='.repeat(60));
console.log(`Loaded UI dictionaries: ${Object.keys(dictionaries).length}/${LOCALES.length}`);
console.log(`Checked example files:  ${enExampleFiles.length} per locale`);
console.log(`Errors:                 ${errors}`);

if (errors) {
    console.log('\n[FAILED] Localization check found errors.');
    process.exit(1);
}
console.log('\n[SUCCESS] All checks passed.');
