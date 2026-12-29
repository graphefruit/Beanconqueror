import type { IBrewByWeight } from '../../classes/brew/brewFlow';
import type { CupWeight } from './weight-filter';
import { firstAfterJump } from './weight-jump';

/** The weight at which a machine or the webhook has to end a shot. */
export interface WeightStopTarget {
  /** Undefined where nothing ends the shot. */
  readonly grams: number | undefined;
  /** Seconds in which coffee still flows once the stop was sent. */
  readonly lag: number;
  /** False where the shot is to end at the weight itself, not ahead of it. */
  readonly ahead: boolean;
}

/** What a brew keeps of a prediction, besides when and on which scale it was made. */
export type StopSample = Omit<
  IBrewByWeight,
  'timestamp' | 'brew_time' | 'scaleType'
>;

/** How the coffee flows into the cup, in g/s, and in how many seconds the scale sends again. */
interface Pace {
  readonly flow: number;
  readonly untilNextReading: number;
}

type Point = readonly [x: number, y: number];

/** The driver of a scale answers a tare with 0 g, and the scale itself shows it only later. */
const WEIGHTS_OF_TARED_CUP = 3;

/** Milliseconds without a weight after which a scale counts as held up. */
const HELD_UP = 500;
/**
 * Milliseconds after that in which the number of weights in a second says
 * nothing: those that were held up are missing in one second and come with the
 * next one.
 */
const MISCOUNTED = 3000;

/**
 * Whether the shot has to end now, because the coffee in the cup and what is
 * still on its way are enough. Asked before the weight `last` is recorded:
 * `recorded` ends with the one before it.
 *
 * @param perSecond how many readings the last whole second had, or those so far
 * @param maxRise more grams than that from one weight to the next are no flow, see BrewMode
 */
export function predictStop(
  last: CupWeight,
  recorded: readonly CupWeight[],
  perSecond: number,
  target: WeightStopTarget,
  maxRise: number,
): { readonly hit: boolean; readonly sample: StopSample } {
  const { weight } = last;
  // One weight a second makes no line, either.
  const byTime =
    perSecond < 2 || wasHeldUp(last, recorded)
      ? paceByTime(last, recorded, perSecond, maxRise)
      : undefined;
  const { flow, untilNextReading } = byTime ?? {
    flow: flowByCount(weight, recorded, perSecond, maxRise),
    untilNextReading: +(1 / perSecond).toFixed(2),
  };
  const flowsOn = untilNextReading + target.lag;
  const toCome = flow * flowsOn;
  const enough = weight + toCome >= target.grams;
  return {
    hit: target.ahead ? enough : weight >= target.grams,
    sample: {
      target_weight: target.grams,
      lag_time: untilNextReading,
      last_flow_value: 0,
      actual_scale_weight: weight,
      calc_lag_time: flowsOn,
      calc_exceeds_weight: enough,
      avg_flow_lag_residual_time: toCome,
      residual_lag_time: target.lag,
      average_flow_rate: flow,
    },
  };
}

/**
 * Whether the last weights are all below the target. Whatever reaches it after them is
 * coffee, and no cup that somebody has put on the scale and that is not tared yet.
 */
export function staysBelow(
  grams: number,
  recorded: readonly CupWeight[],
): boolean {
  const last = recorded.slice(-WEIGHTS_OF_TARED_CUP);
  return (
    last.length === WEIGHTS_OF_TARED_CUP &&
    last.every(({ weight }) => weight < grams)
  );
}

/**
 * The flow in g/s that fits the weights of the last second best, as long as
 * they come evenly: their number stands for the time.
 */
function flowByCount(
  weight: number,
  recorded: readonly CupWeight[],
  perSecond: number,
  maxRise: number,
): number {
  const points: Point[] = [];
  const before = perSecond > 1 ? recorded.slice(1 - perSecond) : [];
  const start = firstAfterJump(gramsUpTo(weight, before), maxRise);
  before.forEach(({ weight: grams }, i) => {
    // At 0 g no coffee has reached the cup yet.
    if (grams && i >= start) {
      points.push([i, grams]);
    }
  });
  points.push([perSecond - 1, weight]);
  return slope(points) * perSecond;
}

/** Whether nothing came from the scale for a moment, a short while ago. */
function wasHeldUp(
  { unixTime: now }: CupWeight,
  recorded: readonly CupWeight[],
): boolean {
  let next = now;
  for (let i = recorded.length - 1; i >= 0 && now - next < MISCOUNTED; i--) {
    const { unixTime } = recorded[i];
    if (next - unixTime > HELD_UP) {
      return true;
    }
    next = unixTime;
  }
  return false;
}

/**
 * Since the last weight that is a second old, by the time between the two.
 * Undefined where there is none, where the weight has jumped since, or where the clock of the
 * device was set back.
 */
function paceByTime(
  last: CupWeight,
  recorded: readonly CupWeight[],
  perSecond: number,
  maxRise: number,
): Pace | undefined {
  for (let i = recorded.length - 1; i >= 0; i--) {
    const { weight, unixTime } = recorded[i];
    const seconds = (last.unixTime - unixTime) / 1000;
    if (seconds < 0) {
      return undefined;
    }
    if (seconds >= 1) {
      if (firstAfterJump(gramsUpTo(last.weight, recorded.slice(i)), maxRise)) {
        return undefined;
      }
      const between = seconds / (recorded.length - i);
      return {
        flow: +((last.weight - weight) / seconds).toFixed(2),
        untilNextReading: +Math.min(1 / perSecond, between).toFixed(2),
      };
    }
  }
  return undefined;
}

const gramsUpTo = (last: number, before: readonly CupWeight[]): number[] => [
  ...before.map(({ weight }) => weight),
  last,
];

/**
 * The slope of the line that fits the points best (least squares). It is rounded
 * to two decimals: with more of them, shots would stop at another reading.
 */
export function slope(points: readonly Point[]): number {
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (const [x, y] of points) {
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumXY += x * y;
  }
  const run = points.length * sumXX - sumX * sumX;
  const rise = points.length * sumXY - sumX * sumY;
  return run === 0 ? 0 : Math.round((rise / run) * 100) / 100;
}
