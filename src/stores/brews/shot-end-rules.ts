import {
  IBrewPressureFlow,
  IBrewRealtimeWaterFlow,
  IBrewWeightFlow,
} from '../../classes/brew/brewFlow';

/**
 * When a running espresso shot ends on its own. The rules read the measured
 * series of the brew (flow_profile_raw), never the drawn graph.
 */

/** The weights that a brew had, and its seconds, as it last went on after a pause. */
export interface WentOn {
  readonly weights: number;
  readonly seconds: number;
}
export const NEVER_WENT_ON: WentOn = { weights: 0, seconds: 0 };

export interface ShotEndByWeight {
  stopOnSteadyWeight: boolean;
  minFlow: number;
  brewTime: number;
  wentOn: WentOn;
  /** The most that the cup has held, see heaviestCup(). */
  heaviest: number;
  /** Weight the cup must have held, see shotEndMinimumWeight. */
  minimumWeight: number;
  /** Asked only when the cup never held the minimum weight. */
  endsBelowMinimumWeight: () => boolean;
}

/**
 * Without a target the dose stands for a 1:1 ratio. In barista mode the
 * blooming phase can pass the dose, so the rule waits for 90 % of the program
 * weight, or 10 g without a program weight.
 */
export function shotEndMinimumWeight(
  grindWeight: number,
  baristaMode: boolean,
  baristaTargetWeight: number | undefined,
): number {
  if (baristaMode) {
    return baristaTargetWeight !== undefined ? baristaTargetWeight * 0.9 : 10;
  }
  return grindWeight > 0 ? grindWeight : 5;
}

export function hasShotEndedByWeight(
  weights: readonly IBrewWeightFlow[],
  flows: readonly IBrewRealtimeWaterFlow[],
  rule: ShotEndByWeight,
): boolean {
  return (
    rule.stopOnSteadyWeight !== false &&
    hasStoppedFlowing(weights, flows, rule) &&
    (rule.heaviest >= rule.minimumWeight || rule.endsBelowMinimumWeight())
  );
}

/** The most that a cup has held of which there is no weight yet. */
export const NO_WEIGHT = Number.NEGATIVE_INFINITY;

/**
 * The same with the next weight of a brew. It is followed with each of them, so that none
 * has to go through all of a long brew again.
 *
 * @param grams what a damaged file has in place of a number counts for none
 * @param place of the weight among those of the brew, from 0 on
 */
export function heaviestCup(
  before: number,
  grams: number,
  place: number,
): number {
  // #875: the first 15 readings are skipped, some scales are slow to tare.
  return place >= 15 && grams > before ? grams : before;
}

/**
 * Nothing flows onto the scale with its last weight, and it has had the time to say so: as
 * much after a pause as at the start, for the coffee has stood still before that.
 */
function hasStoppedFlowing(
  weights: readonly IBrewWeightFlow[],
  flows: readonly IBrewRealtimeWaterFlow[],
  {
    minFlow,
    brewTime,
    wentOn,
  }: Pick<ShotEndByWeight, 'minFlow' | 'brewTime' | 'wentOn'>,
): boolean {
  return (
    // At least 50 readings (about 5 s) and 5 s of brew time.
    weights.length - wentOn.weights >= 50 &&
    brewTime - wentOn.seconds > 5 &&
    // The flow of the first 25 readings never counts.
    flows.length > 25 &&
    flows[flows.length - 1].flow_value <= minFlow
  );
}

/**
 * Where the pressure of a brew stands since that began or last went on: it has yet
 * to rise above the threshold, it presses since it did, or it was gone after that.
 * Only a fall ends a shot, and a value below a high threshold can be on its way up:
 * in a preinfusion, for longer than ten seconds, and after a pause without pressure.
 */
export type PressureCourse = 'toRise' | 'risen' | 'gone';

export interface ShotEndByPressure {
  active: boolean;
  thresholdBar: number;
  brewTime: number;
  /** With the last pressure, see followPressure(). */
  course: PressureCourse;
}

/** Whether anything presses, a machine or a hand; what is left with less is no shot. */
export function isPressed(bar: number): boolean {
  return bar >= 1;
}

/** Where the pressure stands with its next value. */
export function followPressure(
  before: PressureCourse,
  bar: number,
  thresholdBar: number,
): PressureCourse {
  if (!isPressed(bar)) {
    return before === 'toRise' ? before : 'gone';
  }
  return bar > thresholdBar ? 'risen' : before;
}

/**
 * Asked with each pressure, so it looks at the first and the last one only. The
 * shot has to run for ten seconds, and to have a pressure for as long: a brew
 * that is edited goes on from its time, and a sensor can come later. How many
 * there are by then says nothing, as a sensor reports ten in a second and a
 * Xenia two.
 */
export function hasShotEndedByPressure(
  pressures: readonly IBrewPressureFlow[],
  rule: ShotEndByPressure,
): boolean {
  if (
    rule.active === false ||
    rule.course === 'toRise' ||
    pressures.length === 0
  ) {
    return false;
  }
  const since = Number.parseInt(pressures[0].brew_time, 10) || 0;
  const bar = pressures.at(-1).actual_pressure;
  return (
    rule.brewTime > 10 &&
    rule.brewTime - since >= 10 &&
    bar <= rule.thresholdBar &&
    // After a pause it still rises.
    !(rule.course === 'gone' && isPressed(bar))
  );
}

/** What is known of a brew whose machine may be done with the shot. */
export interface BrewWithMachine extends Pick<
  ShotEndByWeight,
  'minFlow' | 'brewTime' | 'wentOn'
> {
  /** It is: whatever comes now drips. */
  machineIsDone: boolean;
  /** The clock of the brew runs. */
  running: boolean;
  /** A scale weighs the brew, and so shows what still drips. */
  weighed: boolean;
  /** Milliseconds since its last weight. */
  quietMs: number;
}

/** Even a slow drip changes the weight more often than that. */
const QUIET_MS = 5000;

/**
 * Whether a brew is over once its machine is done with the shot. Without a scale it is
 * at once: its clock would run on for ever and take in the next shot. A scale has to
 * show that nothing drips any more, however little is in the cup.
 */
export function isOverWithMachine(
  weights: readonly IBrewWeightFlow[],
  flows: readonly IBrewRealtimeWaterFlow[],
  brew: BrewWithMachine,
): boolean {
  return (
    brew.machineIsDone &&
    brew.running &&
    (!brew.weighed ||
      brew.quietMs >= QUIET_MS ||
      isCupGone(weights) ||
      hasStoppedFlowing(weights, flows, brew))
  );
}

/** The scale was tared or the cup lifted, or it never weighed anything. */
function isCupGone(weights: readonly IBrewWeightFlow[]): boolean {
  if (weights.length === 0) {
    return true;
  }
  const last = weights[weights.length - 1].actual_weight;
  return weights.length > 40 && ((last >= 0 && last <= 0.5) || last <= -2);
}

/** A flow the machine measured replaces the flow from the weight. */
export function machineFlow(
  measuredFlow: number | null | undefined,
): number | undefined {
  return measuredFlow !== null &&
    measuredFlow !== undefined &&
    measuredFlow !== 0
    ? measuredFlow
    : undefined;
}
