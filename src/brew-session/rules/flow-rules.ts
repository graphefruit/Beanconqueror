import type { IBrewRealtimeWaterFlow } from '../../classes/brew/brewFlow';
import { ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { SeenWeight } from './weight-filter';

/** The flow of a brew in g/s, worked out from the weights of its scale. */

/** A reading the brew has taken over, with the milliseconds of its clock. */
export interface TimedWeight {
  readonly unixTime: number;
  readonly smoothedWeight: number;
}

/**
 * What the weights of one second say:
 * - 'flowing': they rise as water or coffee makes them rise.
 * - 'still': nothing to speak of was added.
 * - 'implausible': they fall, jump or are below zero, so neither a flow nor an
 *   amount can be taken from them.
 */
export type SecondState = 'flowing' | 'still' | 'implausible';

/** Grams a second has to gain: a scale is never quite steady. */
const LEAST_ESPRESSO = 0.1;
const LEAST_OTHER = 0.5;
/** Grams a second can gain at most: more was put on the scale and did not flow. */
const MOST = 100;
/** The g/s from which a flow is an error as well. */
const WRONG_FLOW = 70;
/** So many readings of a second without a change, and nothing is being poured. */
const STANDSTILLS = 5;
/** Grams that water or coffee can add from one reading to the next at most. */
const MOST_AT_ONCE = 5;
/** Grams a scale goes back now and then although nothing is taken off. */
export const SWAY = 0.5;
/**
 * Milliseconds that lie between two weights to work a flow out of. Readings
 * that a scale was held up with come at once or nearly so, and what flowed in a
 * second would have flowed in no time.
 */
const LEAST_SPAN = 250;
/**
 * Two readings with fewer milliseconds between them came together. Where a scale
 * sends fast, it is half of the time that usually lies between two.
 */
const TOGETHER = 50;
/** So few readings do not say how often a scale sends. */
const FEW = 3;
const SECOND = 1000;

/**
 * The flow with the last of the readings: the change of the smoothed weight over
 * about a second, or since the first reading as long as there was no whole one.
 *
 * @param perSecond how many readings the last whole second had, 0 before there was one
 */
export function flowOfReading(
  readings: readonly TimedWeight[],
  perSecond: number,
): { readonly elapsed: number; readonly flow: number } {
  const last = readings[readings.length - 1];
  const before = readings[startOfFlow(readings, perSecond)];
  if (!before || before.unixTime === last.unixTime) {
    // A second cell or a new brew has not had that many readings yet.
    return { elapsed: 0, flow: 0 };
  }
  const elapsed = last.unixTime - before.unixTime;
  const flow = (last.smoothedWeight - before.smoothedWeight) * (1000 / elapsed);
  return { elapsed, flow };
}

/**
 * The reading that the flow is worked out from. It is none that came together
 * with the next one: a scale was held up with it, so its weight is older than
 * its time, and all that flowed meanwhile would have flowed after it.
 */
function startOfFlow(
  readings: readonly TimedWeight[],
  perSecond: number,
): number {
  const last = readings.length - 1;
  const between = (from: number, to: number) =>
    Math.abs(readings[to].unixTime - readings[from].unixTime);
  const usual =
    perSecond === 0 && readings.length > FEW
      ? between(0, last) / last
      : SECOND / perSecond;
  const together = Math.min(TOGETHER, usual / 2);
  const isLate = (i: number) => i < last && between(i, i + 1) < together;

  let i = 0;
  let span = LEAST_SPAN;
  if (perSecond > FEW) {
    i = readings.length - perSecond;
  } else if (perSecond > 0) {
    i = last;
    span = SECOND;
  }
  while (i > 0 && (between(i, last) < span || isLate(i))) {
    i--;
  }
  // There is none before them, so it is the first one that came in time.
  while (i >= 0 && isLate(i)) {
    i++;
  }
  return i;
}

/** What the readings of one second say, by the weights they had. */
export function secondState(
  weights: readonly number[],
  style: PREPARATION_STYLE_TYPE,
  scaleType: ScaleType | undefined,
): SecondState {
  const lunar = scaleType === ScaleType.LUNAR;
  if (weights.some((_, i) => isFault(weights, i, lunar))) {
    return 'implausible';
  }
  const espresso = style === PREPARATION_STYLE_TYPE.ESPRESSO;
  // An espresso gains so little that readings of the same weight are normal.
  if (!espresso && standstills(weights) >= STANDSTILLS) {
    return weights.some((weight) => weight < 0) ? 'implausible' : 'still';
  }
  const first = weights[0];
  const last = weights[weights.length - 1];
  if (first === last) {
    return 'still';
  }
  const rise = last - first;
  if (rise > MOST) {
    return 'implausible';
  }
  if (espresso) {
    return rise < LEAST_ESPRESSO ? 'still' : 'flowing';
  }
  // The last reading alone can be a jump; the one before it has to have risen as well.
  const riseBefore =
    weights.length > 2 ? weights[weights.length - 2] - first : rise;
  return Math.min(rise, riseBefore) < LEAST_OTHER ? 'still' : 'flowing';
}

/**
 * Whether the first weight after a second can be the new amount of the brew, which has `amount`
 * by then. A lower one can be of a cup that is just lifted, or be held in place of what the scale
 * says since that. Where somebody has tared the scale, or taken off what was no coffee, it has
 * itself shown nothing else for a whole second.
 */
export function replacesAmount(
  weight: number,
  amount: number,
  second: readonly SeenWeight[],
): boolean {
  const isLower = (grams: number) => grams < amount - SWAY;
  return (
    !isLower(weight) ||
    second.every(
      (seen) => isLower(seen.weight) && seen.reported === seen.weight,
    )
  );
}

/**
 * The amount of a brew whose weights end in the middle of a second: the last
 * one of that second, unless something was lifted off since the brew took
 * `amount`. A load or a hand on the scale only adds, so with one of them it is
 * the lower one of the first and the last weight.
 */
export function lastAmount(amount: number, second: readonly number[]): number {
  const last = second[second.length - 1];
  const jumps = second.some(
    (weight, i) => weight - second[i - 1] > MOST_AT_ONCE,
  );
  const falls = Math.max(...second) - last > SWAY;
  const weighed = jumps || falls ? Math.min(second[0], last) : last;
  return Math.max(amount, weighed ?? amount);
}

/**
 * The flow of a second that is 'flowing': the mean of the flow with each of its
 * readings, which are the last ones of `flows`.
 */
export function flowOfSecond(
  flows: readonly Pick<IBrewRealtimeWaterFlow, 'flow_value'>[],
  readings: number,
): number {
  const ofSecond = flows.slice(-readings);
  const share = 1 / ofSecond.length;
  let mean = 0;
  for (const { flow_value } of ofSecond) {
    mean += share * flow_value;
  }
  return mean < 0 || mean >= WRONG_FLOW ? 0 : mean;
}

/** Whether a weight is below zero or higher than the one after it. */
function isFault(
  weights: readonly number[],
  i: number,
  lunar: boolean,
): boolean {
  const weight = weights[i];
  return (
    (weight > weights[i + 1] || weight < 0) &&
    !(lunar && fallsBriefly(weights, i))
  );
}

/**
 * Now and then a Lunar reports one weight that is too low, and the one after it
 * is right again. Where that is the last of the second, a fall of 0.2 g or more
 * is enough.
 */
function fallsBriefly(weights: readonly number[], i: number): boolean {
  const afterNext =
    i + 2 === weights.length - 1 ? weights[i] - 0.2 : weights[i + 2];
  return afterNext >= weights[i + 1];
}

/** How often a reading was the same as the one before it. */
function standstills(weights: readonly number[]): number {
  return weights.filter((weight, i) => weight === weights[i + 1]).length;
}
