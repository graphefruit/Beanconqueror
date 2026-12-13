/**
 * The terms searched last in a list, shown while its search field is empty
 * (V5 T3). They stay on this device only: no backup, export, sync or log.
 */

/** How many terms a list keeps. */
export const RECENT_SEARCHES = 3;

/** A term as it is kept: trimmed, spaces inside collapsed. */
function termOf(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/**
 * `recent` with `searched` first; the same term in another case once, in
 * the spelling used last. A search of fewer than two letters keeps nothing.
 */
export function rememberSearch(
  recent: readonly string[],
  searched: string,
): readonly string[] {
  const term = termOf(searched);
  if (term.length < 2) {
    return recent;
  }
  const same = term.toLocaleLowerCase();
  return [
    term,
    ...recent.filter((one) => one.toLocaleLowerCase() !== same),
  ].slice(0, RECENT_SEARCHES);
}

/** The terms of the stored text; none when it is missing or damaged. */
export function recentSearchesOf(stored: string | null): string[] {
  let value: unknown;
  try {
    value = JSON.parse(stored ?? '[]');
  } catch {
    return [];
  }
  return Array.isArray(value)
    ? value
        .filter((one): one is string => typeof one === 'string' && one !== '')
        .slice(0, RECENT_SEARCHES)
    : [];
}
