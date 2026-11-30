/**
 * How the brew form takes the weight of one bean of several from the scale.
 * The beans are usually weighed one after the other in the same cup without
 * taring, so a bean gets what the scale shows minus what was already on it.
 * Once the scale shows less than that (tared, cup taken off), it counts from
 * 0 again. The form never tares by itself.
 */

/** Less than this below the reading of the last take is no scale jitter. */
const DROP = 0.5;

export interface ScaleTakes {
  /** The reading at the last take; 0 at the start and once tared. */
  readonly stand: number;
  /** The part of the last take, if it is still there. */
  readonly part?: number;
  /** What the last take counted from. */
  readonly from: number;
  /** The lowest reading since the last take. */
  readonly low: number;
}

export interface ScaleTake {
  /** The grams the part gets. */
  readonly grams: number;
  /** What the scale showed. */
  readonly reading: number;
  /** The grams already on the scale, taken off the reading; 0 for none. */
  readonly minus: number;
  readonly takes: ScaleTakes;
}

export const NO_SCALE_TAKES: ScaleTakes = { stand: 0, from: 0, low: 0 };

function grams(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

/**
 * Takes the reading for `part`. Taken again right after its own take, the
 * part counts from where it counted before, so its weight is corrected.
 */
export function scaleTake(
  takes: ScaleTakes,
  part: number,
  value: number,
): ScaleTake {
  const reading = grams(value);
  const stand = takes.part === part ? takes.from : takes.stand;
  const dropped = Math.min(takes.low, reading) < stand - DROP;
  const minus = dropped ? 0 : stand;
  return {
    grams: Math.max(0, grams(reading - minus)),
    reading,
    minus,
    takes: { stand: reading, part, from: minus, low: reading },
  };
}

/** A reading the scale sent between two takes. */
export function scaleReading(takes: ScaleTakes, value: number): ScaleTakes {
  return Number.isFinite(value) && value < takes.low
    ? { ...takes, low: value }
    : takes;
}

/** The parts after part `index` was removed: the later ones move up. */
export function scaleTakesWithoutPart(
  takes: ScaleTakes,
  index: number,
): ScaleTakes {
  if (takes.part === undefined || takes.part < index) {
    return takes;
  }
  const { part, ...rest } = takes;
  return part === index ? rest : { ...rest, part: part - 1 };
}
