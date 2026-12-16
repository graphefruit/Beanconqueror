const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * The option an arrow key moves a radio group to from option `at` of
 * `count`, round at the ends; undefined for any other key. Left and right
 * follow the direction of the text, as in a native radio group.
 */
export function radioKeyTarget(
  event: KeyboardEvent,
  at: number,
  count: number,
): number | undefined {
  const step = STEPS[event.key];
  if (step === undefined || count === 0) {
    return undefined;
  }
  const rtl =
    (event.key === 'ArrowRight' || event.key === 'ArrowLeft') &&
    event.target instanceof Element &&
    getComputedStyle(event.target).direction === 'rtl';
  return (at + (rtl ? -step : step) + count) % count;
}
