/**
 * Where the entries of a sheet "More actions" stand, by their role: opening
 * and editing first; then the main action of the card and the others by how
 * often they are used; archiving and deleting last.
 */
export interface SheetOrder<R> {
  readonly head: readonly R[];
  /** The main action of each state first, which hides the others. */
  readonly byUse: readonly R[];
  readonly end: readonly R[];
}

/**
 * The groups of a sheet "More actions" for the `shown` entries, each group
 * in the order of `order`. An entry `order` does not name ends the middle
 * group, so no action is lost; an empty group falls away.
 */
export function sheetGroups<R, E extends { readonly role: R }>(
  shown: readonly E[],
  order: SheetOrder<R>,
): E[][] {
  const named = [...order.head, ...order.byUse, ...order.end];
  const of = (roles: readonly R[]) =>
    roles.flatMap((role) => shown.filter((entry) => entry.role === role));
  return [
    of(order.head),
    [
      ...of(order.byUse),
      ...shown.filter((entry) => !named.includes(entry.role)),
    ],
    of(order.end),
  ].filter((group) => group.length > 0);
}
