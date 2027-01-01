import { graphemes } from '../core/graphemes';
import { field, isStoredObject } from '../core/stored-entry-fields';

/**
 * The app a brew was handed over by, as it is shown. All of it is text of a
 * stranger: that app wrote it, or a backup that nobody has checked.
 */

/** Characters nobody sees: controls, halves of an emoji, marks that turn the direction. */
const UNSEEN = /(?!\s)[\p{Cc}\p{Cs}\p{Bidi_Control}\u200B\u2060]/gu;

/** A sign that is drawn: some letters and symbols are blank like a space. */
const DRAWN = /[^\s\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** On one line; empty when there is nothing to see in it. */
function onOneLine(text: unknown): string {
  if (typeof text !== 'string') {
    return '';
  }
  const line = text.replace(UNSEEN, '').replace(/\s+/g, ' ').trim();
  return DRAWN.test(line) ? line : '';
}

/**
 * Text of another app for a line of this one: at most `max` characters, the
 * "…" at its end included. It ends with a word, unless that word is so long
 * that hardly anything would be left.
 */
export function shownForeignText(text: unknown, max: number): string {
  const line = onOneLine(text);
  const signs = graphemes(line);
  if (signs.length <= max) {
    return line;
  }
  const space = signs.lastIndexOf(' ', max - 1);
  const end = space >= max / 2 ? space : max - 1;
  return `${signs.slice(0, end).join('')}…`;
}

export interface BrewSource {
  readonly app: string;
  readonly device?: string;
  /** `host` tells where the link leads, whatever the app calls itself. */
  readonly link?: { readonly url: string; readonly host: string };
}

/**
 * Where a brew came from by its `customInformation.imported`; undefined
 * without the name of an app. The names are as long as they were sent:
 * whoever has little room asks `shownForeignText`.
 */
export function brewSource(imported: unknown): BrewSource | undefined {
  if (!isStoredObject(imported)) {
    return undefined;
  }
  const app = onOneLine(field(imported, 'sourceName', ''));
  if (!app) {
    return undefined;
  }
  const device = onOneLine(field(imported, 'device', ''));
  const link = safeLink(field(imported, 'sourceUrl', ''));
  return { app, ...(device && { device }), ...(link && { link }) };
}

/** No link with a name or password in it: "https://known.app@other.host" looks like another. */
function safeLink(address: unknown): BrewSource['link'] {
  if (typeof address !== 'string' || !address.startsWith('https://')) {
    return undefined;
  }
  try {
    const { href, hostname, username, password } = new URL(address);
    return username || password ? undefined : { url: href, host: hostname };
  } catch {
    return undefined;
  }
}
