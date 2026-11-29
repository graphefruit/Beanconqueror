/** Rules about the shots of the barista mode, as pure functions of store data. */

/**
 * The shots of the shot list, newest first, as a sorted copy: the stored
 * order stays for every other reader. Shots of the same time keep their
 * stored order.
 */
export function shotsNewestFirst<
  S extends { readonly config: { readonly unix_timestamp: number } },
>(shots: readonly S[]): S[] {
  return [...shots].sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  );
}
