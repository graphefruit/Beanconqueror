/** The day and the month of a time on this device, as keys that sort. */
export interface LocalDay {
  /** "2026-12-14". */
  readonly day: string;
  /** "2026-12". */
  readonly month: string;
}

function two(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * The calendar day and month of `seconds` in the time zone of the device:
 * a brew at 00:30 belongs to its day, also on the night the clock changes.
 */
export function localDay(seconds: number): LocalDay {
  const date = new Date(seconds * 1000);
  const month = `${date.getFullYear()}-${two(date.getMonth() + 1)}`;
  return { day: `${month}-${two(date.getDate())}`, month };
}

/**
 * A stored time in seconds as a number; undefined for none: missing, not a
 * number, not finite or not after 1970. Older versions and imports stored
 * it as text.
 */
export function storedSeconds(value: unknown): number | undefined {
  const seconds =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}
