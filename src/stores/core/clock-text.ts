/**
 * Seconds as a clock in whole seconds, "0:42" or "62:05"; with `hours`, from
 * an hour on "1:02:03". Below zero and no number count as 0.
 */
export function clockText(seconds: number, { hours = false } = {}): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = hours ? Math.floor(total / 3600) : 0;
  const minutes = Math.floor((total - h * 3600) / 60);
  const secs = String(total % 60).padStart(2, '0');
  return h > 0
    ? `${h}:${String(minutes).padStart(2, '0')}:${secs}`
    : `${minutes}:${secs}`;
}

/** A time as its field holds it while it is typed; `autoColon` while the app has set its colons. */
export interface TypedClock {
  readonly text: string;
  readonly autoColon: boolean;
}

/**
 * A time as it is typed: from three digits on the app sets the colons, one before each two
 * from the end ("1030" → "10:30"). It takes at most so many `digits`. A colon typed by hand
 * stays as it is, and so does a time with more parts than these digits give.
 */
export function typedClock(
  typed: string,
  autoColon: boolean,
  digits: number,
): TypedClock {
  const colons = typed.split(':').length - 1;
  const colonsOfApp = autoColon ? Math.ceil(digits / 2) - 1 : 0;
  if (colons > colonsOfApp) {
    return { text: typed, autoColon: false };
  }
  const text = typed
    .replace(/\D/g, '')
    .slice(0, digits)
    .replace(/\B(?=(?:\d{2})+$)/g, ':');
  return { text, autoColon: text.includes(':') };
}
