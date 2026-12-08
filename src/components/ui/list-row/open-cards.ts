/** `open` with `id` added, or without it if it was open: cards open independently. */
export function toggled(
  open: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  const next = new Set(open);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}

/** `open` without `id`, the same set if it was not open. */
export function without(
  open: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  return open.has(id) ? toggled(open, id) : open;
}
