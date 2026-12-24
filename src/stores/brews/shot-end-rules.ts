import {
  IBrewPressureFlow,
  IBrewRealtimeWaterFlow,
  IBrewWeightFlow,
} from '../../classes/brew/brewFlow';

/**
 * When a running espresso shot ends on its own. The rules read the measured
 * series of the brew (flow_profile_raw), never the drawn graph.
 */

export interface ShotEndByWeight {
  stopOnSteadyWeight: boolean;
  minFlow: number;
  brewTime: number;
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
  // At least 50 readings (about 5 s) and 5 s of brew time.
  if (
    rule.stopOnSteadyWeight === false ||
    weights.length < 50 ||
    rule.brewTime <= 5
  ) {
    return false;
  }
  // #875: the first 15 readings are skipped, some scales are slow to tare.
  const reached = weights.find(
    (w, i) => i >= 15 && w.actual_weight >= rule.minimumWeight,
  );
  if (
    (reached === undefined || reached.actual_weight === null) &&
    !rule.endsBelowMinimumWeight()
  ) {
    return false;
  }
  // The flow of the first 25 readings never counts.
  return (
    flows.length > 25 && flows[flows.length - 1].flow_value <= rule.minFlow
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

/** Even a slow drip changes the weight more often than that. */
const QUIET_MS = 5000;

/**
 * The machine finished the shot, but the timer still runs: the scale was
 * tared (cup lifted), never weighed anything, or has said nothing for
 * `quietMs`, as one does at rest that reports only what changes.
 */
export function scaleShowsShotEnd(
  weights: readonly IBrewWeightFlow[],
  quietMs: number,
): boolean {
  if (weights.length === 0 || quietMs >= QUIET_MS) {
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
