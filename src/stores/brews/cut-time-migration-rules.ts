/** The time of a brew as it is stored; older data can hold anything in it. */
interface StoredBrewTime {
  brew_time?: unknown;
  brew_time_milliseconds?: unknown;
}

/**
 * The right duration in milliseconds of a brew whose graph was cut in 8.8,
 * undefined for any other one. The cut stored the duration rounded in the
 * seconds and once more in full in the milliseconds, 28.5 s as 29 s and
 * 28500 ms. Everything that reads the time adds the two and got 57.5 s.
 * Nothing else ever stored 1000 ms or more.
 *
 * The seconds can be rounded down at the half: the difference of the two ends
 * of a cut may lie a trace below it. Seconds further off were typed in after
 * the cut, while 8.8 left the milliseconds as they were: the typed time
 * counts. One below half of the milliseconds stays: 8.8 showed the sum, and
 * whoever typed so little wanted that sum to be right.
 */
function durationAfterCut(
  brew: StoredBrewTime | null | undefined,
): number | undefined {
  const seconds = brew?.brew_time;
  const milliseconds = brew?.brew_time_milliseconds;
  if (
    typeof seconds !== 'number' ||
    typeof milliseconds !== 'number' ||
    !Number.isFinite(seconds) ||
    !(milliseconds >= 1000)
  ) {
    return undefined;
  }
  const typed = Math.round(seconds * 1000);
  if (Math.abs(typed - milliseconds) <= 500) {
    return milliseconds;
  }
  return typed > milliseconds / 2 ? typed : undefined;
}

/**
 * Gives the stored brews whose graph was cut in 8.8 their right time, in
 * place: whole seconds, and in the milliseconds only the rest. Returns how
 * many it changed. All other brews stay as they are, so a second run changes
 * nothing.
 */
export function repairCutTimes(brews: readonly unknown[]): number {
  let repaired = 0;
  for (const brew of brews as readonly (StoredBrewTime | null)[]) {
    const duration = durationAfterCut(brew);
    if (duration !== undefined) {
      brew.brew_time = Math.floor(duration / 1000);
      brew.brew_time_milliseconds = duration % 1000;
      repaired++;
    }
  }
  return repaired;
}
