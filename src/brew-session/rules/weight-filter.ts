import { ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { TimedWeight } from './flow-rules';
import { inTenths, type ScaleReading } from './scale-reading';

/**
 * Grams an espresso may gain from one reading to the next. A turbo shot gains
 * 7 to 8 g a second, 2.3 g at once on a scale with three readings a second. It
 * is 10 and no longer 5, as a shot that went from 0 to 5.5 g was recorded no
 * further.
 */
export const MAX_RISE = 10;
/** The Sanremo YOU of the barista mode brews no turbo shots. */
export const MAX_RISE_BARISTA = 5;

/** A Lunar reports more now and then, which is never right. */
const LUNAR_MAX = 5000;

const LAST_UNSETTLED_SECOND = 6;

/** A weight the brew has taken over. */
export interface AcceptedWeight {
  readonly weight: number;
}

/** The same, and when it came. */
export type CupWeight = AcceptedWeight & Pick<TimedWeight, 'unixTime'>;

/** Beside it what the scale said: something else where the brew has refused or ignored that. */
export type SeenWeight = CupWeight & { readonly reported: number };

/** What the filter goes by besides the weights. */
export interface WeightFilter {
  readonly style: PREPARATION_STYLE_TYPE;
  readonly scaleType: ScaleType | undefined;
  readonly maxRise: number;
  /** See scaleHasSettled(). */
  readonly settled: boolean;
}

/** What has to be done at the scale before its next reading. */
export interface ScaleEffect {
  /** It is empty: what comes next is smoothed from 0 g, not from what lay on it. */
  readonly resetSmoothing: boolean;
}

const NO_EFFECT: ScaleEffect = { resetSmoothing: false };

/**
 * Whether the weight is that of the coffee yet. In the barista mode the cup may
 * go on the scale when the shot already runs, and the weight then jumps up from
 * far below zero: up to and including second 6 of the clock it is not filtered
 * and stops no shot.
 */
export function scaleHasSettled(
  baristaMode: boolean,
  seconds: number,
): boolean {
  return !(baristaMode && seconds <= LAST_UNSETTLED_SECOND);
}

/**
 * The reading as the brew takes it over. An espresso gains little at a time: a
 * weight that jumps, up or below zero, comes from an error of the scale or a
 * hand at the cup, and the last one stays. Every other brew takes over what the
 * scale means. Only the last three of the accepted weights count.
 */
export function filterWeight(
  reported: Partial<ScaleReading>,
  accepted: readonly AcceptedWeight[],
  filter: WeightFilter,
): { readonly reading: ScaleReading; readonly effect: ScaleEffect } {
  const reading = inTenths(reported);
  if (!filter.settled) {
    return { reading, effect: NO_EFFECT };
  }
  const weight = meantWeight(reading, accepted, filter);
  if (filter.style !== PREPARATION_STYLE_TYPE.ESPRESSO) {
    return { reading: { ...reading, actual: weight }, effect: NO_EFFECT };
  }
  const refused =
    weight < 0
      ? dropsAtOnce(accepted)
      : jumpsUp(weight, accepted, filter.maxRise);
  const actual = refused ? accepted[accepted.length - 1].weight : weight;
  const empty = actual <= 0;
  return {
    reading: {
      ...reading,
      actual,
      old: refused ? actual : reading.old,
      smoothed: empty ? 0 : reading.smoothed,
      oldSmoothed: empty ? 0 : reading.oldSmoothed,
    },
    effect: { resetSmoothing: empty },
  };
}

/** The weight as it is reported, but for two errors that scales are known for. */
function meantWeight(
  reading: ScaleReading,
  accepted: readonly AcceptedWeight[],
  { style, scaleType }: WeightFilter,
): number {
  const { actual, old, notMutatedWeight } = reading;
  if (scaleType === ScaleType.LUNAR) {
    if (actual <= LUNAR_MAX) {
      return actual;
    }
    return accepted.length > 0 ? accepted[accepted.length - 1].weight : old;
  }
  // Seen on a Decent scale: it sticks to a weight like -25.9 g, while what it sent is 0 g or more.
  return style === PREPARATION_STYLE_TYPE.ESPRESSO &&
    actual < 0 &&
    notMutatedWeight >= 0
    ? notMutatedWeight
    : actual;
}

/**
 * Below zero, though the weights before did not fall as they do when a cup is
 * lifted. A weight of 0 g is no drop: some scales take a second to tare.
 */
function dropsAtOnce(accepted: readonly AcceptedWeight[]): boolean {
  if (accepted.length < 3) {
    return false;
  }
  const [first, second, last] = accepted.slice(-3);
  return !(last.weight < second.weight && second.weight < first.weight);
}

function jumpsUp(
  weight: number,
  accepted: readonly AcceptedWeight[],
  maxRise: number,
): boolean {
  return (
    accepted.length >= 2 &&
    weight > accepted[accepted.length - 1].weight + maxRise
  );
}
