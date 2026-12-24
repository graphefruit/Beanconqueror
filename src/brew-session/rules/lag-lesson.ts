import type { IBrewByWeight } from '../../classes/brew/brewFlow';

/**
 * What a shot teaches about the lag of its machine: the seconds the coffee
 * flows on once the stop at its weight was sent.
 */
export interface LagLesson {
  /** The lag the shot was stopped with. */
  readonly used: number;
  /** The lag to go on with. */
  readonly lag: number;
}

/** What the app worked out with one weight of a shot it was to stop. */
type Frame = Pick<
  IBrewByWeight,
  | 'calc_exceeds_weight'
  | 'average_flow_rate'
  | 'target_weight'
  | 'actual_scale_weight'
  | 'residual_lag_time'
>;

interface Recording {
  readonly brewbyweight?: readonly Frame[];
}

const MIN_LAG = 0.1;
const MAX_LAG = 2.0;
const LAG_STEP = 0.05;
/** How far one shot moves the lag towards its ideal value. */
const LAG_SMOOTHING = 0.5;
/** Below this flow (g/s) at the stop the miss says nothing about the lag. */
const MIN_LAG_FLOW = 0.1;

/**
 * The first weight that was enough, which the stop was sent with. Without a
 * target every weight is enough, and no stop is sent.
 */
function weightStop({ brewbyweight }: Recording): Frame | undefined {
  return brewbyweight?.find(
    (frame) => frame.calc_exceeds_weight === true && frame.target_weight > 0,
  );
}

/** Whether its target stopped the shot, not a hand or the end of its program. */
export function stoppedByWeight(recording: Recording): boolean {
  return weightStop(recording) !== undefined;
}

/**
 * The lesson of a shot the weight stopped: half way to the lag that would
 * have hit the target, between 0.1 and 2 s, in steps of 0.05 s. Undefined for
 * any other shot, and for one with almost no flow at the stop. `cup` is what
 * it weighed in the end; by default the last frame, which a machine writes
 * after its stop too.
 */
export function lagLesson(
  recording: Recording,
  cup = recording.brewbyweight?.at(-1)?.actual_scale_weight,
): LagLesson | undefined {
  const stop = weightStop(recording);
  if (!stop || !(stop.average_flow_rate >= MIN_LAG_FLOW)) {
    return undefined;
  }
  const used = stop.residual_lag_time;
  const ideal = used + (cup - stop.target_weight) / stop.average_flow_rate;
  const smoothed = used * (1 - LAG_SMOOTHING) + ideal * LAG_SMOOTHING;
  const clamped = Math.min(MAX_LAG, Math.max(MIN_LAG, smoothed));
  const steps = Math.round(clamped / LAG_STEP);
  return { used, lag: parseFloat((steps * LAG_STEP).toFixed(2)) };
}
