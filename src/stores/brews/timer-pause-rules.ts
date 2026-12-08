import type { IBrewTimerPause } from '../../classes/brew/brewFlow';

/**
 * Seconds on the graph's time axis of a timer time: the axis follows the
 * clock of the samples, which ran on through every pause that began before.
 */
export function axisSeconds(
  timerSec: number,
  pauses: readonly IBrewTimerPause[],
): number {
  let shift = 0;
  for (const pause of pauses) {
    if (pause.start < timerSec) {
      shift += pause.duration;
    }
  }
  return timerSec + shift;
}

/** The valid pauses of a stored flow profile in order; older files have none. */
export function readPauses(value: unknown): IBrewTimerPause[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (pause): pause is IBrewTimerPause =>
        typeof pause?.start === 'number' &&
        Number.isFinite(pause.start) &&
        typeof pause.duration === 'number' &&
        pause.duration > 0 &&
        Number.isFinite(pause.duration),
    )
    .map(({ start, duration }) => ({ start, duration }))
    .sort((a, b) => a.start - b.start);
}

/**
 * The pauses inside a cut whose kept samples start at `shiftSeconds`, moved
 * along with them; a pause before them lies outside the kept graph.
 */
export function cutPauses(
  pauses: readonly IBrewTimerPause[] | undefined,
  shiftSeconds: number,
  upper: number,
): IBrewTimerPause[] | undefined {
  return pauses
    ?.filter((pause) => pause.start >= shiftSeconds && pause.start <= upper)
    .map((pause) => ({ ...pause, start: pause.start - shiftSeconds }));
}

/**
 * The start of a pause in whole timer seconds, as the marks are without
 * milliseconds: a mark in the pause's second comes after the pause unless it
 * was set before it, so the start lies just under that second unless such a
 * mark already exists.
 */
export function wholeSecondPauseStart(
  second: number,
  marksBefore: readonly number[],
): number {
  return marksBefore.includes(second) ? second : second - 0.001;
}
