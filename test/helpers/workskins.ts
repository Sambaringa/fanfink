import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@ltd/j-toml';

export function readWorkskinExample(file: string): string {
    const examplePath = resolve(process.cwd(), 'assets/examples', file);
    const source = readFileSync(examplePath, 'utf8');

    const jsonFile = file.replace(/\.toml$/, '.json');
    const translationsPath = resolve(
        process.cwd(),
        'assets/examples/en',
        jsonFile,
    );

    if (!existsSync(translationsPath)) {
        if (source.includes('{{t:')) {
            throw new Error(`Missing English translations for ${file}`);
        }
        return source;
    }

    const translations = JSON.parse(
        readFileSync(translationsPath, 'utf8'),
    ) as Record<string, string>;

    return source.replace(/\{\{t:([^}]+)\}\}/g, (_marker, key: string) => {
        const value = translations[key];

        if (typeof value !== 'string') {
            throw new Error(`Missing translation key "${key}" in ${jsonFile}`);
        }

        return value;
    });
}

export function parseWorkskinExample(file: string): any {
    return parse(readWorkskinExample(file), {
        joiner: '\n',
        bigint: false,
    }) as any;
}