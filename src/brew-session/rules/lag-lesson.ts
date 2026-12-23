import type { IBrewByWeight } from '../../classes/brew/brewFlow';

/**
 * What a shot teaches about the lag of its machine: the seconds the coffee
 * flows on once the stop at its weight was sent.
 */

const MIN_LAG = 0.1;
const MAX_LAG = 2.0;
const LAG_STEP = 0.05;
/** How far one shot moves the lag towards its ideal value. */
const LAG_SMOOTHING = 0.5;
/** Below this flow (g/s) at the stop the miss says nothing about the lag. */
const MIN_LAG_FLOW = 0.1;

/** The first weight that was enough, which the stop was sent with. */
function weightStop<F extends Pick<IBrewByWeight, 'calc_exceeds_weight'>>(
  frames: readonly F[],
): F | undefined {
  return frames.find((frame) => frame.calc_exceeds_weight === true);
}

/**
 * Whether the weight stopped the shot: the same frame the lag learns from
 * (`nextResidualLag`). Without it the shot was stopped by hand
 * or ended by its program.
 */
export function stoppedByWeight(flow: {
  readonly brewbyweight?: readonly Pick<IBrewByWeight, 'calc_exceeds_weight'>[];
}): boolean {
  return weightStop(flow.brewbyweight ?? []) !== undefined;
}

/**
 * The lag after a shot the weight stopped: half way to the lag that would
 * have hit the target, between 0.1 and 2 s, in steps of 0.05 s. A shot
 * stopped by hand (no frame that exceeded the weight) or with almost no flow
 * at the stop keeps `currentLag`. `finalWeight` is the cup; by default the
 * last frame, which a machine writes after its stop too.
 */
export function nextResidualLag(
  history: {
    readonly brewbyweight: readonly Pick<
      IBrewByWeight,
      | 'calc_exceeds_weight'
      | 'average_flow_rate'
      | 'target_weight'
      | 'actual_scale_weight'
    >[];
  },
  currentLag: number,
  finalWeight?: number,
): number {
  const frames = history.brewbyweight;
  const trigger = weightStop(frames);
  if (!trigger) {
    return currentLag;
  }
  const flow = trigger.average_flow_rate;
  if (!flow || flow < MIN_LAG_FLOW) {
    return currentLag;
  }
  const cup = finalWeight ?? frames[frames.length - 1].actual_scale_weight;
  const idealLag = currentLag + (cup - trigger.target_weight) / flow;
  const smoothed = currentLag * (1 - LAG_SMOOTHING) + idealLag * LAG_SMOOTHING;
  const clamped = Math.min(MAX_LAG, Math.max(MIN_LAG, smoothed));
  return parseFloat((Math.round(clamped / LAG_STEP) * LAG_STEP).toFixed(2));
}
