/** No espresso runs faster into the cup. */
const MAX_FLOW_G_PER_S = 5;
/** A longer gap allows no more, so that a cup put on is not taken for coffee. */
const MAX_GAP_MS = 15_000;
/** Without a weight for so long there was a gap. */
const GAP_MS = 1000;
/** How long the weights have to run on steadily before a jump counts. */
const CONFIRM_AFTER_GAP_MS = 1000;
/** Without a gap it is more likely that something presses on the scale. */
const CONFIRM_MS = 3000;
/** How far they may fall meanwhile. */
const WAVER_G = 1;

/** A rise above the bound that is watched instead of recorded. */
export interface WatchedJump {
  readonly since: number;
  readonly last: number;
}

/** The last weight that was recorded as the scale sent it. */
export interface RecordedWeight {
  readonly weight: number;
  readonly at: number;
}

/**
 * Judges a reading more than `bound` grams above the last recorded weight:
 * 'taken' once the weights have run on steadily and the coffee of the time
 * since then explains the rise, as after a gap in the connection. Until then
 * the jump to watch on; a wrong weight, however long it holds, stays one.
 */
export function judgeJump(
  recorded: RecordedWeight,
  watched: WatchedJump | undefined,
  reading: number,
  now: number,
  bound: number,
): 'taken' | WatchedJump {
  const steady =
    watched !== undefined &&
    reading >= watched.last - WAVER_G &&
    reading <= watched.last + bound;
  const since = steady ? watched.since : now;
  const gap = Math.min(now - recorded.at, MAX_GAP_MS);
  const explained =
    reading - recorded.weight <= (gap / 1000) * MAX_FLOW_G_PER_S;
  const confirm =
    since - recorded.at >= GAP_MS ? CONFIRM_AFTER_GAP_MS : CONFIRM_MS;
  return explained && now - since >= confirm
    ? 'taken'
    : { since, last: reading };
}

/**
 * The index of the first weight after the last rise of more than `bound`
 * grams, 0 without one: a flow reckoned across it would be far too high.
 */
export function firstAfterJump(
  weights: readonly number[],
  bound: number,
): number {
  for (let i = weights.length - 1; i > 0; i--) {
    if (weights[i] - weights[i - 1] > bound) {
      return i;
    }
  }
  return 0;
}
