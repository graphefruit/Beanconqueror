/** The time of a brew as it is stored; older data can hold anything in it. */
interface StoredBrewTime {
  brew_time?: unknown;
  brew_time_milliseconds?: unknown;
}

/**
 * The duration in milliseconds of a brew that holds it twice, undefined for
 * any other one. Cutting a graph in 8.8 stored the duration rounded in the
 * seconds and once more in full in the milliseconds, 28.5 s as 29 s and
 * 28500 ms. Everything that reads the time adds the two and got 57.5 s.
 *
 * A time that was measured or typed in has less than 1000 ms. The seconds can
 * be rounded down at the half: the difference of the two ends of a cut may lie
 * a trace below it.
 */
function durationHeldTwice(
  brew: StoredBrewTime | null | undefined,
): number | undefined {
  const seconds = brew?.brew_time;
  const milliseconds = brew?.brew_time_milliseconds;
  return typeof seconds === 'number' &&
    typeof milliseconds === 'number' &&
    milliseconds >= 1000 &&
    Math.abs(seconds * 1000 - milliseconds) <= 500
    ? milliseconds
    : undefined;
}

/**
 * Gives the stored brews that hold their duration twice the time they were cut
 * to, in place: whole seconds, and in the milliseconds only the rest. Returns
 * how many it changed. All other brews stay as they are, so a second run
 * changes nothing.
 */
export function repairCutTimes(brews: readonly unknown[]): number {
  let repaired = 0;
  for (const brew of brews as readonly (StoredBrewTime | null)[]) {
    const duration = durationHeldTwice(brew);
    if (duration !== undefined) {
      brew.brew_time = Math.floor(duration / 1000);
      brew.brew_time_milliseconds = duration % 1000;
      repaired++;
    }
  }
  return repaired;
}
