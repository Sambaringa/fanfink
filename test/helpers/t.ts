import { getMessages, translate } from '../../src/i18n/messages';

const messages = getMessages('en');

/** English translator for tests that call functions taking 	. */
export const t = (key: string, values?: Record<string, string | number>) =>
    translate(messages, key, values);
