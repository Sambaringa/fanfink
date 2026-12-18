import { DBSchema, IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';
import {
    Document,
    Module,
    JsonValue,
    UnloadedPlugin,
    ModuleGroup,
    ModuleId,
    MOD_OUTPUT,
    Part,
    isPartOutput,
} from '../../document';
import { parse as parseON, stringify as stringifyON } from './onv1';
import {
    parse as parseToml,
    stringify as stringifyToml,
    Section as TomlSection,
    multiline as tomlMultiline,
    inline as tomlInline,
} from '@ltd/j-toml';
import { deserializeV0 } from './v0';
import { parseGroupInputs } from '../group-file';

type TomlValue =
    | null
    | boolean
    | number
    | string
    | ReturnType<typeof tomlMultiline>
    | TomlValue[]
    | {
          [k: string]: TomlValue;
      };

/** A value module data can't hold in a file, with where it is (`fields[2].default`). */
export class UnsavableValueError extends Error {
    constructor(readonly path: string, readonly valueType: string) {
        super(`${path || 'its data'} is a ${valueType}, which can’t be saved`);
    }
}

/**
 * Module data as TOML values, with multi-line strings marked. Like JSON, an `undefined`
 * property is left out and an `undefined` list item is written as null (TOML has no
 * `undefined`, so these used to fail the whole save).
 */
function markTomlMultiline(data: JsonValue | undefined, path = ''): TomlValue {
    if (Array.isArray(data)) {
        return data.map((item, i) =>
            item === undefined ? null : markTomlMultiline(item, `${path}[${i}]`)
        );
    } else if (data && typeof data === 'object') {
        const newData: Record<string, TomlValue> = {};
        for (const k in data) {
            const value = (data as Record<string, JsonValue | undefined>)[k];
            if (value === undefined) continue;
            newData[k] = markTomlMultiline(value, path ? `${path}.${k}` : k);
        }
        return newData;
    } else if (typeof data === 'string' && data.includes('\n')) {
        return tomlMultiline(data);
    } else if (data !== null && !['string', 'number', 'boolean'].includes(typeof data)) {
        throw new UnsavableValueError(path, typeof data);
    }
    return data as TomlValue;
}

export function serializeV1(doc: Document, format?: string): string {
    format = format || 'toml';

    const modules = [];
    const moduleIndices = new Map<ModuleId, number>();
    for (let i = 0; i < doc.modules.length; i++) {
        moduleIndices.set(doc.modules[i].id, i);
    }
    for (const module of doc.modules) {
        const sends = [];
        const namedSends: Record<string, string[]> = {};

        for (const target of module.sends) {
            if (isPartOutput(target)) {
                sends.push(target);
                continue;
            }
            const targetIndex = moduleIndices.get(target);
            if (targetIndex !== undefined) sends.push(targetIndex);
        }
        for (const [target, name] of module.namedSends) {
            const targetIndex = moduleIndices.get(target);
            if (targetIndex !== undefined) {
                namedSends[targetIndex] = [...name];
            }
        }

        if (format === 'toml') {
            let data: TomlValue;
            try {
                data = markTomlMultiline(module.data);
            } catch (err) {
                if (!(err instanceof UnsavableValueError)) throw err;
                const name = module.title || module.plugin.description(module.data);
                throw new Error(
                    `The “${name}” module (${module.plugin.id}, module ${
                        moduleIndices.get(module.id)! + 1
                    }) can’t be saved: ${err.message}.`
                );
            }
            const modData: Record<string, TomlValue> = {
                plugin: module.plugin.id,
                data,
            };
            if (sends.length) modData.sends = tomlInline(sends);
            if (Object.keys(namedSends).length) {
                modData.namedSends = tomlMultiline(
                    Object.fromEntries(
                        Object.entries(namedSends).map(([k, v]) => [k, tomlInline(v)])
                    )
                );
            }
            if (module.title) modData.title = module.title;
            if (module.graphPos) {
                modData.graphPos = tomlInline([module.graphPos.x, module.graphPos.y]);
            }

            modules.push(TomlSection(modData));
        } else {
            const modData: Record<string, JsonValue> = {
                plugin: module.plugin.id,
                data: module.data,
            };
            if (sends.length) modData.sends = sends;
            if (Object.keys(namedSends).length) modData.namedSends = namedSends;
            if (module.title) modData.title = module.title;
            if (module.graphPos) modData.graphPos = [module.graphPos.x, module.graphPos.y];

            modules.push(modData);
        }
    }

    const docData: Record<string, any> = { version: 1 };
    if (doc.title) docData.title = doc.title;
    if (doc.author) docData.author = doc.author;
    if (doc.titleInPost) docData.titleInPost = doc.titleInPost;
    const nonEmpty = <T>(map: Record<string, T>, empty: (v: T) => boolean) =>
        Object.fromEntries(Object.entries(map).filter(([, v]) => !empty(v)));
    const skinRecords = nonEmpty(doc.state.skinRecords, (r) => !Object.keys(r).length);
    const protectedClasses = nonEmpty(doc.state.protectedSkinClasses, (c) => !c.length);
    if (Object.keys(skinRecords).length) docData.skinRecords = skinRecords;
    if (Object.keys(protectedClasses).length) docData.protectedSkinClasses = protectedClasses;
    if (Object.keys(doc.state.skinBaselines).length)
        docData.skinBaselines = doc.state.skinBaselines;
    const importedSkin = doc.importedSkinModuleId && moduleIndices.get(doc.importedSkinModuleId);
    if (importedSkin !== undefined && importedSkin !== null) docData.importedSkin = importedSkin;
    // false records that the author deleted "All chapters", so opening the work won't re-add it.
    if (doc.state.sharedStylesModuleId === null) docData.sharedStyles = false;
    const sharedStyles = doc.sharedStylesModuleId && moduleIndices.get(doc.sharedStylesModuleId);
    if (sharedStyles !== undefined && sharedStyles !== null) docData.sharedStyles = sharedStyles;
    if (doc.groups.length) {
        docData.groups = doc.groups.map((group) => ({
            id: group.id,
            title: group.title,
            modules: group.moduleIds.map((id) => moduleIndices.get(id)),
            ...(group.inputs?.length
                ? {
                      inputs: group.inputs.map((input) => ({
                          module: moduleIndices.get(input.moduleId),
                          label: input.label,
                      })),
                  }
                : {}),
        }));
    }
    // A single untouched part is implied by older files, so it isn't written.
    const [first] = doc.parts;
    const trivialParts =
        doc.parts.length === 1 &&
        first.outputId === MOD_OUTPUT &&
        !first.title &&
        !first.stylesModuleId &&
        !Object.keys(first.postedTo).length;
    if (!trivialParts) {
        docData.parts = doc.parts.map((part) => {
            const partData: Record<string, JsonValue> = { id: part.id, output: part.outputId };
            if (part.title) partData.title = part.title;
            const styles = part.stylesModuleId && moduleIndices.get(part.stylesModuleId);
            if (styles !== undefined && styles !== null) partData.styles = styles;
            if (Object.keys(part.postedTo).length) {
                partData.postedTo = Object.fromEntries(
                    Object.entries(part.postedTo).map(([target, snapshot]) => [
                        target,
                        { ...snapshot },
                    ])
                );
            }
            return format === 'toml'
                ? TomlSection(partData as Record<string, TomlValue>)
                : partData;
        });
    }
    docData.modules = modules;

    switch (format) {
        case 'json':
            return JSON.stringify(docData);
        case 'pchost':
            return stringifyON(docData);
        default:
            return stringifyToml(docData, {
                integer: Number.MAX_SAFE_INTEGER,
                newline: '\n',
                newlineAround: 'section',
                indent: '   ',
                forceInlineArraySpacing: 0,
                xNull: true,
            }).trimStart();
    }
}

/**
 * Files written before crossposting kept one posting state (`posted`, `skinRecord`,
 * `skinBaseline`, a `protectedSkinClasses` list); AO3 was the only site with posting then.
 */
const LEGACY_TARGET = 'ao3';

export function deserializeV1(input: string): Document {
    let data;
    if (input.match(/^\s*\{/)) {
        try {
            // no real way to distinguish whether it's JSON or not. try JSON first, then V1 object notation
            data = JSON.parse(input);
        } catch {}
        if (!data) data = parseON(input);
    } else {
        data = parseToml(input, {
            joiner: '\n',
            bigint: false,
            // `serializeV1` writes null (TOML has none; `xNull`), so read it back too.
            x: { null: true },
        });
    }

    if (!data.version) {
        return deserializeV0(data);
    }

    if (data.version !== 1) throw new Error(`unknown file version ${data.version}`);

    const moduleIdAssignments = new Map<number, ModuleId>();
    for (let i = 0; i < data.modules.length; i++) {
        moduleIdAssignments.set(i, Module.genModuleId());
    }

    const doc = new Document();
    const docModules = [];
    for (let i = 0; i < data.modules.length; i++) {
        const moduleData = data.modules[i];
        const module = new Module(new UnloadedPlugin(moduleData.plugin, doc), moduleData.data);

        module.id = moduleIdAssignments.get(i)!;

        if (moduleData.sends) {
            module.sends = moduleData.sends
                .map((index: number | string) => {
                    if (typeof index === 'string' && isPartOutput(index)) {
                        return index;
                    } else {
                        return moduleIdAssignments.get(index as number);
                    }
                })
                .filter((x: ModuleId | undefined) => x);
        }

        if (moduleData.namedSends) {
            for (const k in moduleData.namedSends) {
                const target = moduleIdAssignments.get(+k);
                if (!target) continue;
                module.namedSends.set(target, new Set(moduleData.namedSends[k]));
            }
        }

        if (moduleData.title) {
            module.title = moduleData.title;
        }
        if (moduleData.graphPos) {
            module.graphPos = { x: moduleData.graphPos[0], y: moduleData.graphPos[1] };
        }

        docModules.push(module);
    }

    const parts: Part[] = (data.parts || []).map((partData: any) => ({
        id: String(partData.id),
        title: partData.title || '',
        outputId: String(partData.output),
        stylesModuleId:
            partData.styles !== undefined ? moduleIdAssignments.get(partData.styles) ?? null : null,
        postedTo: Object.fromEntries(
            Object.entries(
                partData.postedTo ?? (partData.posted ? { [LEGACY_TARGET]: partData.posted } : {})
            ).map(([target, snapshot]: [string, any]) => [
                target,
                {
                    at: String(snapshot.at),
                    classes: [...(snapshot.classes || [])],
                    htmlHash: String(snapshot.htmlHash ?? ''),
                    ...(snapshot.skinCss !== undefined
                        ? { skinCss: String(snapshot.skinCss) }
                        : {}),
                },
            ])
        ),
    }));

    doc.init({
        title: data.title || '',
        author: typeof data.author === 'string' ? data.author : '',
        titleInPost: data.titleInPost || false,
        modules: docModules,
        parts,
        skinRecords:
            data.skinRecords ?? (data.skinRecord ? { [LEGACY_TARGET]: data.skinRecord } : {}),
        protectedSkinClasses: Array.isArray(data.protectedSkinClasses)
            ? { [LEGACY_TARGET]: data.protectedSkinClasses }
            : data.protectedSkinClasses ?? {},
        skinBaselines:
            data.skinBaselines ??
            (typeof data.skinBaseline === 'string' ? { [LEGACY_TARGET]: data.skinBaseline } : {}),
        sharedStylesModuleId:
            data.sharedStyles === false || data.sharedStyles === null
                ? null
                : data.sharedStyles !== undefined
                ? moduleIdAssignments.get(data.sharedStyles)
                : undefined,
        importedSkinModuleId:
            data.importedSkin !== undefined
                ? moduleIdAssignments.get(data.importedSkin) ?? null
                : null,
        groups: readGroups(data, moduleIdAssignments),
    });

    return doc;
}

export interface SchemaV1 extends DBSchema {
    documents: {
        key: string;
        value: {
            id: string;
            title: string;
            data: string;
            dateModified: string;
            /** Local compare-and-save token. Older rows have no token. */
            revision?: string;
            conflictCopy?: boolean;
        };
        indexes: {
            byDateModified: string;
        };
    };
    openDocuments: {
        key: string;
        value: {
            id: string;
        };
    };
}

const legacyLocalStorageName = 'eo3Document';

export async function migrateV1(
    db: IDBPDatabase<SchemaV1>,
    trans: IDBPTransaction<SchemaV1, StoreNames<SchemaV1>[], 'versionchange'>
) {
    const documents = db.createObjectStore('documents');
    documents.createIndex('byDateModified', 'dateModified');

    db.createObjectStore('openDocuments', { keyPath: 'id' });

    if (window.localStorage[legacyLocalStorageName]) {
        try {
            const doc = deserializeV0(JSON.parse(window.localStorage[legacyLocalStorageName]));
            const docKey = 'v0Document';

            await trans.objectStore('documents').put(
                {
                    id: docKey,
                    title: doc.title,
                    data: serializeV1(doc),
                    dateModified: new Date().toISOString(),
                },
                docKey
            );
            await trans.objectStore('openDocuments').put({ id: docKey });
        } catch (err) {
            console.error('Error migrating V0 data', err);
        }
    }
}

export function nextDocumentIdV1(): string {
    return Date.now().toString(36) + Math.random().toString(36).substring(2);
}

/**
 * Groups from `groups`, or from the older shared-definition format (`groupDefinitions` and
 * `groupInstances`), where each instance becomes an independent group with its definition's
 * title.
 */
function readGroups(data: any, moduleIdAssignments: Map<number, ModuleId>): ModuleGroup[] {
    const titles = new Map<string, string>(
        (data.groupDefinitions || []).map((definition: any) => [
            String(definition.id),
            String(definition.title),
        ])
    );
    const entries: any[] = data.groups ?? data.groupInstances ?? [];
    return entries.flatMap((entry) => {
        const moduleIds = (entry.modules || []).map((index: number) =>
            moduleIdAssignments.get(index)
        );
        if (moduleIds.length < 2 || moduleIds.some((id: ModuleId | undefined) => !id)) return [];
        const title = entry.title ?? titles.get(String(entry.definitionId)) ?? 'Group';
        const group: ModuleGroup = { id: String(entry.id), title: String(title), moduleIds };
        // Inputs name members by their index in the work, like `modules`.
        const members: number[] = entry.modules;
        const inputs = parseGroupInputs(
            (Array.isArray(entry.inputs) ? entry.inputs : []).map((input: any) => ({
                ...input,
                module: members.indexOf(input?.module),
            })),
            members.length
        ).map((input) => ({ moduleId: moduleIds[input.module], label: input.label }));
        if (inputs.length) group.inputs = inputs;
        return [group];
    });
}
