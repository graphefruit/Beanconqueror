/**
 * The fields of `draft` whose value differs from `start`, compared as stored
 * (JSON), so a form writes only what was changed and a change made
 * elsewhere in between is kept. A field of `start` missing from `draft` is
 * left out, never cleared.
 */
export function changedFields<T extends object>(
  start: Readonly<T>,
  draft: Readonly<T>,
): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(draft) as (keyof T)[]) {
    if (JSON.stringify(draft[key]) !== JSON.stringify(start[key])) {
      changed[key] = draft[key];
    }
  }
  return changed;
}
