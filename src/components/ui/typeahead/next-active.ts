// Apart from the component, so a list that only shares the keys does not load it.

/** The option an arrow key moves to; the list wraps around, and none active starts at an end. */
export function nextActive(
  active: number,
  count: number,
  step: 1 | -1,
): number {
  if (active < 0) {
    return step > 0 ? 0 : count - 1;
  }
  return (active + step + count) % count;
}
