interface Stored {
  readonly config: { readonly uuid: string };
}

/** The entry of a store that is there once `add` is done and was not before; none if nothing was saved. */
export async function addedBy<E extends Stored>(
  entries: () => readonly E[],
  add: () => Promise<unknown>,
): Promise<E | undefined> {
  const before = new Set(entries().map(({ config }) => config.uuid));
  await add();
  return entries().find(({ config }) => !before.has(config.uuid));
}
