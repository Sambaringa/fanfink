import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = path.join(ROOT, 'src', 'i18n', 'locales');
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

function loadLocale(locale) {
    const filePath = path.join(LOCALES_DIR, `${locale}.json`);
    if (!fs.existsSync(filePath)) {
        console.log(`[ERROR] Missing file: ${filePath}`);
        return null;
    }
    try {
        const text = fs.readFileSync(filePath, 'utf8');
        return parseFlatJson(text, `${locale}.json`);
    } catch (error) {
        console.log(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}

function getPlaceholders(value) {
    return (value.match(PLACEHOLDER_PATTERN) ?? []).sort();
}

console.log('='.repeat(60));
console.log('EO3 LOCALIZATION CHECK');
console.log('='.repeat(60));

const dictionaries = {};
let errors = 0;
let warnings = 0;

console.log('\n[1] Checking JSON files...');
for (const locale of LOCALES) {
    const data = loadLocale(locale);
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

const english = dictionaries.en;
const englishKeys = new Set(Object.keys(english));

console.log('\n[2] Checking translation keys...');
for (const [locale, data] of Object.entries(dictionaries)) {
    if (locale === 'en') continue;
    const localeKeys = new Set(Object.keys(data));
    const missing = [...englishKeys].filter((k) => !localeKeys.has(k)).sort();
    let extra = [...localeKeys].filter((k) => !englishKeys.has(k));

    // Russian requires additional plural forms (.few, .many) that English does not use.
    if (locale === 'ru') {
        extra = extra.filter((key) => {
            if (!key.endsWith('.few') && !key.endsWith('.many')) return true;
            const base = key.slice(0, key.lastIndexOf('.'));
            return !(englishKeys.has(`${base}.one`) || englishKeys.has(`${base}.other`));
        });
    }
    extra.sort();

    if (missing.length) {
        console.log(`\n[WARNING] ${locale}: missing ${missing.length} keys`);
        for (const key of missing) console.log(`  Missing: ${key}`);
        warnings += missing.length;
    }
    if (extra.length) {
        console.log(`\n[WARNING] ${locale}: ${extra.length} unknown keys`);
        for (const key of extra) console.log(`  Extra: ${key}`);
        warnings += extra.length;
    }
    if (!missing.length && !extra.length) {
        console.log(`[OK] ${locale}: keys match English`);
    }
}

console.log('\n[3] Checking translation values...');
for (const [locale, data] of Object.entries(dictionaries)) {
    if (locale === 'en') continue;
    for (const key of [...englishKeys].filter((k) => Object.hasOwn(data, k)).sort()) {
        const englishValue = english[key];
        const translatedValue = data[key];
        if (typeof englishValue !== 'string') continue;
        if (typeof translatedValue !== 'string') {
            console.log(`[WARNING] ${locale}: non-string value for key '${key}'`);
            warnings += 1;
            continue;
        }
        if (!translatedValue.trim()) {
            console.log(`[WARNING] ${locale}: empty translation for '${key}'`);
            warnings += 1;
            continue;
        }
        const enPlaceholders = getPlaceholders(englishValue);
        const trPlaceholders = getPlaceholders(translatedValue);
        if (JSON.stringify(enPlaceholders) !== JSON.stringify(trPlaceholders)) {
            console.log(`\n[ERROR] ${locale}: placeholder mismatch in '${key}'`);
            console.log(`  English:     ${JSON.stringify(enPlaceholders)}`);
            console.log(`  Translation: ${JSON.stringify(trPlaceholders)}`);
            errors += 1;
        }
    }
}

console.log('\n' + '='.repeat(60));
console.log('SUMMARY');
console.log('='.repeat(60));
console.log(`Loaded dictionaries: ${Object.keys(dictionaries).length}/${LOCALES.length}`);
console.log(`Errors:   ${errors}`);
console.log(`Warnings: ${warnings}`);

if (errors) {
    console.log('\n[FAILED] Localization check found errors.');
    process.exit(1);
}
if (warnings) {
    console.log('\n[WARNING] Check completed with warnings.');
    process.exit(0);
}
console.log('\n[SUCCESS] All checks passed.');
