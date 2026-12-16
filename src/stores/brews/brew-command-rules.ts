/**
 * The uuids of the other brews of the bean `bean` that are marked as best
 * brew. A bean has one best brew, so they lose the mark when `uuid` gets it.
 * Stored entries that are no objects are skipped.
 */
export function formerBestBrews(
  storedBrews: readonly unknown[],
  bean: string,
  uuid: string,
): string[] {
  const uuids: string[] = [];
  for (const entry of storedBrews) {
    if (entry === null || typeof entry !== 'object') {
      continue;
    }
    const brew = entry as {
      readonly bean?: unknown;
      readonly best_brew?: unknown;
      readonly config?: { readonly uuid?: unknown };
    };
    const other = brew.config?.uuid;
    if (
      brew.bean === bean &&
      brew.best_brew === true &&
      typeof other === 'string' &&
      other !== uuid
    ) {
      uuids.push(other);
    }
  }
  return uuids;
}
