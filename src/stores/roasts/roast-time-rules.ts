import { clockText } from '../core/clock-text';

/** Roast times as they are typed, shown and checked, as pure functions. */

/** The three times of a roast, as the stored fields name them. */
export type RoastTimeField =
  'roast_length' | 'first_crack_minute' | 'second_crack_minute';

/** A time as its field holds it while typing; `autoColon` when the app set the colon. */
export interface TypedRoastTime {
  readonly text: string;
  readonly autoColon: boolean;
}

/** Longer than this is not a plausible roast. */
const LONGEST_ROAST = 30 * 60;

/**
 * A time as it is typed: from three digits on the app sets the colon before
 * the last two ("1030" → "10:30"); a colon typed by hand stays as it is.
 */
export function typedRoastTime(
  typed: string,
  autoColon: boolean,
): TypedRoastTime {
  // A colon typed by hand, or a pasted h:mm:ss, stays as it is.
  if ((typed.includes(':') && !autoColon) || typed.split(':').length > 2) {
    return { text: typed, autoColon: false };
  }
  const digits = typed.replace(/\D/g, '').slice(0, 4);
  const text =
    digits.length >= 3 ? `${digits.slice(0, -2)}:${digits.slice(-2)}` : digits;
  return { text, autoColon: text.includes(':') };
}

/**
 * The seconds of a typed time; null for none. One or two digits are
 * minutes ("8" is 8:00), three or four are m:ss ("940" is 9:40), and with a
 * colon the parts are minutes and seconds ("12:5" is 12:05).
 */
export function parseRoastTime(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed.includes(':')) {
    // Two colons, as pasted from a roast log, are h:mm:ss.
    const parts = trimmed.split(':').map((part) => Number(part) || 0);
    return parts.reduce((sum, part) => sum * 60 + part, 0);
  }
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return null;
  }
  return digits.length <= 2
    ? Number(digits) * 60
    : Number(digits.slice(0, -2)) * 60 + Number(digits.slice(-2));
}

/** Seconds as m:ss; '' for none, as the stored 0 means none. */
export function roastTimeText(seconds: number | null | undefined): string {
  return seconds && seconds > 0 ? clockText(seconds) : '';
}

/**
 * What the field keeps to be checked, as a translation key: seconds over
 * 59, or in h:mm:ss minutes over 59; undefined when both are right.
 */
function badPart(text: string): string | undefined {
  const parts = text.trim().split(':');
  if (parts.length < 2) {
    return undefined;
  }
  if (Number(parts[parts.length - 1]) > 59) {
    return 'ROAST_CHECK_SECONDS';
  }
  return parts.length > 2 && Number(parts[parts.length - 2]) > 59
    ? 'ROAST_CHECK_MINUTES'
    : undefined;
}

/** The time once its field is left: as m:ss, unless a part of it is to be checked. */
export function leftRoastTime(text: string): string {
  return badPart(text) ? text : roastTimeText(parseRoastTime(text));
}

export type RoastTimeTexts = Readonly<Record<RoastTimeField, string>>;

/**
 * What to check at each time, as a translation key: seconds (or in h:mm:ss
 * minutes) over 59 at each field that has them; only when all seconds are right, a time over 30
 * minutes and then the order of the times, at the field that breaks it.
 * Saving stays allowed.
 */
export function roastTimeChecks(
  texts: RoastTimeTexts,
): Partial<Record<RoastTimeField, string>> {
  const fields = Object.keys(texts) as RoastTimeField[];
  const checks: Partial<Record<RoastTimeField, string>> = {};
  for (const field of fields) {
    const bad = badPart(texts[field]);
    if (bad) {
      checks[field] = bad;
    }
  }
  if (Object.keys(checks).length) {
    return checks;
  }
  const seconds = (field: RoastTimeField) => parseRoastTime(texts[field]) ?? 0;
  for (const field of fields) {
    if (seconds(field) > LONGEST_ROAST) {
      checks[field] = 'ROAST_CHECK_LONG';
    }
  }
  const length = seconds('roast_length');
  const first = seconds('first_crack_minute');
  const second = seconds('second_crack_minute');
  const outOfOrder =
    first && second && first >= second
      ? 'second_crack_minute'
      : length && Math.max(first, second) > length
        ? 'roast_length'
        : undefined;
  if (outOfOrder && !checks[outOfOrder]) {
    checks[outOfOrder] = 'ROAST_CHECK_ORDER';
  }
  return checks;
}
