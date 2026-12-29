import { ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { TimedWeight } from './flow-rules';
import { inTenths, type ScaleReading } from './scale-reading';
import { judgeJump, type WatchedJump } from './weight-jump';

/** A Lunar reports more now and then, which is never right. */
const LUNAR_MAX = 5000;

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
  /** Grams an espresso may gain from one reading to the next, see BrewMode. */
  readonly maxRise: number;
  /** See scaleHasSettled(). */
  readonly settled: boolean;
  /** When the reading came, by the time that the accepted weights have. */
  readonly now: number;
}

/** What has to be done at the scale before its next reading. */
export interface ScaleEffect {
  /** It is empty: what comes next is smoothed from 0 g, not from what lay on it. */
  readonly resetSmoothing: boolean;
}

const NO_EFFECT: ScaleEffect = { resetSmoothing: false };

/**
 * Whether the weight is that of the coffee yet. Where the cup may go on the scale when
 * the shot already runs, the weight jumps up from far below zero then: up to and including
 * second `settleSeconds` of the clock it is not filtered and stops no shot.
 *
 * @param settleSeconds null where it is the coffee from the start on, see BrewMode
 */
export function scaleHasSettled(
  settleSeconds: number | null,
  seconds: number,
): boolean {
  return settleSeconds === null || seconds > settleSeconds;
}

/**
 * The reading as the brew takes it over. An espresso gains little at a time: a
 * weight that jumps, up or below zero, comes from an error of the scale or a
 * hand at the cup, and the last one stays, unless coffee explains the rise, as
 * after a gap in the connection. Every other brew takes over what the scale means.
 */
export function filterWeight(
  reported: Partial<ScaleReading>,
  accepted: readonly SeenWeight[],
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
    weight < 0 ? dropsAtOnce(accepted) : jumpsUp(weight, accepted, filter);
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
  accepted: readonly SeenWeight[],
  { maxRise, now }: WeightFilter,
): boolean {
  if (
    accepted.length < 2 ||
    weight <= accepted[accepted.length - 1].weight + maxRise
  ) {
    return false;
  }
  // Those after it were refused, and tell how the scale has gone on since then.
  let at = accepted.length - 1;
  while (at > 0 && accepted[at].reported !== accepted[at].weight) {
    at--;
  }
  const last = accepted[at];
  const recorded = { weight: last.weight, at: last.unixTime };
  let watched: WatchedJump | undefined;
  for (const { reported, unixTime } of accepted.slice(at + 1)) {
    if (reported > recorded.weight + maxRise) {
      const judged = judgeJump(recorded, watched, reported, unixTime, maxRise);
      watched = judged === 'taken' ? watched : judged;
    }
  }
  return judgeJump(recorded, watched, weight, now, maxRise) !== 'taken';
}
