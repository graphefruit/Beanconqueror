import type { Recording } from '../../__tests__/brew-session-driver';

/** A reading of a recorded brew. */
export interface ClockedReading {
  readonly ms: number;
  readonly grams: number;
  /** All weights of the second before, with the first reading after it. */
  readonly ended?: readonly number[];
}

/**
 * The readings with the seconds of the clock of a brew, whose rules look at one
 * second at a time. The clock begins `after` milliseconds, as with a machine
 * that reports its shot a moment after the start.
 */
export function* inSeconds(
  { readings }: Recording,
  after = 0,
): Generator<ClockedReading> {
  let second = 0;
  let weights: number[] = [];
  for (const [ms, grams] of readings) {
    const now = Math.max(0, Math.floor((ms - after) / 1000));
    if (now === second) {
      yield { ms, grams };
    } else {
      yield { ms, grams, ended: weights };
      second = now;
      weights = [];
    }
    weights.push(grams);
  }
}
