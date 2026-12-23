type Translator = (
    key: string,
    values?: Record<string, string | number>
) => string;

export function localizeVersionError(
    error: unknown,
    t: Translator
): string | null {
    if (!(error instanceof Error)) return null;

    const message = error.message;

    // ONV1 parser errors
    if ('innerMessage' in error) {
        const inner = String(error.innerMessage);

        if (inner === 'unclosed string') {
            return t('backup.error.parseUnclosedString') + message.slice(inner.length);
        }

        if (inner === 'invalid number') {
            return t('backup.error.parseInvalidNumber') + message.slice(inner.length);
        }

        if (inner === '__proto__ key not supported') {
            return t('backup.error.parseProtoKey') + message.slice(inner.length);
        }

        const unexpectedToken = inner.match(
            /^unexpected token in (.*?) \(expected (.*)\)$/
        );

        if (unexpectedToken) {
            const prefix = `unexpected token in ${unexpectedToken[1]}`;

            return (
                t('backup.error.parseUnexpected', {
                    path: unexpectedToken[1],
                }) + message.slice(prefix.length)
            );
        }

        const unexpectedChar = inner.match(/^unexpected (.+)$/);

        if (unexpectedChar) {
            return (
                t('backup.error.parseUnexpectedChar', {
                    character: unexpectedChar[1],
                }) + message.slice(inner.length)
            );
        }

        if (inner.startsWith('expected')) {
            return t('backup.error.parseExpected') + message.slice(inner.length);
        }
    }

    // TOML parser errors
    const tomlErrors: Record<string, string> = {
        'Bad basic string': 'backup.error.tomlBadBasicString',
        'Value can not be missing after euqal sign':
            'backup.error.tomlMissingValue',
        'Table header is not closed': 'backup.error.tomlUnclosedTable',
        'Duplicate property definition':
            'backup.error.tomlDuplicateProperty',
    };

    for (const [prefix, key] of Object.entries(tomlErrors)) {
        if (message.startsWith(prefix)) {
            return t(key) + message.slice(prefix.length);
        }
    }

    const invalidInteger = message.match(/^Invalid Integer (.+?) at line/);

    if (invalidInteger) {
        const prefix = `Invalid Integer ${invalidInteger[1]}`;

        return (
            t('backup.error.tomlInvalidInteger', {
                value: invalidInteger[1],
            }) + message.slice(prefix.length)
        );
    }

    // File version
    const versionError = message.match(/^unknown file version (\d+)$/);

    if (versionError) {
        return t('backup.error.unknownVersion', {
            version: versionError[1],
        });
    }

        // Checkpoint errors
    const checkpointErrors: Record<string, string> = {
        'This checkpoint has a missing or damaged base.':
            'checkpoint.error.damagedBase',
        'This checkpoint is no longer available.':
            'checkpoint.error.unavailable',
        'This checkpoint has no full snapshot.':
            'checkpoint.error.noSnapshot',
        'This checkpoint is damaged.':
            'checkpoint.error.damaged',
        'Invalid active-work time.':
            'checkpoint.error.invalidActiveTime',
    };

    const checkpointKey = checkpointErrors[message];

    if (checkpointKey) {
        return t(checkpointKey);
    }

    return null;
}
