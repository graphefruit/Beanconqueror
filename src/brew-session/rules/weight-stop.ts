import type {
  IBrewByWeight,
  IBrewWeightFlow,
} from '../../classes/brew/brewFlow';

/** The weight at which a machine or the webhook has to end a shot. */
export interface WeightStopTarget {
  /** Undefined where nothing ends the shot, as at a place of a Sanremo YOU. */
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

type Point = readonly [x: number, y: number];

/**
 * Whether the shot has to end now, because the coffee in the cup and what is
 * still on its way are enough. Asked before `weight` is recorded: `recorded`
 * ends with the weight before it.
 *
 * @param perSecond how many readings the last whole second had, or those so far
 */
export function predictStop(
  weight: number,
  recorded: readonly Pick<IBrewWeightFlow, 'actual_weight'>[],
  perSecond: number,
  target: WeightStopTarget,
): { readonly hit: boolean; readonly sample: StopSample } {
  const flow = flowNow(weight, recorded, perSecond);
  const untilNextReading = +(1 / perSecond).toFixed(2);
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

/** The flow in g/s that fits the weights of the last second best. */
function flowNow(
  weight: number,
  recorded: readonly Pick<IBrewWeightFlow, 'actual_weight'>[],
  perSecond: number,
): number {
  const points: Point[] = [];
  // Known wrong, see the spec: after a second with a single reading this is the whole brew.
  recorded.slice(-(perSecond - 1)).forEach(({ actual_weight }, i) => {
    // At 0 g no coffee has reached the cup yet.
    if (actual_weight) {
      points.push([i, actual_weight]);
    }
  });
  points.push([perSecond - 1, weight]);
  return slope(points) * perSecond;
}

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
