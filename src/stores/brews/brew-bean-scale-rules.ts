import { roundGrams } from './brew-bean-rules';

/**
 * How the brew form takes the weight of one bean of several from the scale.
 * The beans are usually weighed one after the other in the same cup without
 * taring, so a bean gets what the scale shows minus what was already on it.
 * Once the scale shows less than that (tared, cup taken off), it counts from
 * 0 again. The form never tares by itself, and a take never puts 0 g over a
 * weight already there.
 */

/** Less than this below the reading of the last take is no scale jitter. */
const DROP = 0.5;

export interface ScaleTakes {
  /** The reading at the last take; 0 at the start and once tared. */
  readonly stand: number;
  /** The part of the last take, if it is still there. */
  readonly part?: number;
  /** What each part taken since the scale last went down counted from. */
  readonly starts: Readonly<Record<number, number>>;
  /** The lowest reading since the last take. */
  readonly low: number;
}

/**
 * Why a take is explained below its field: something was taken off, the
 * scale went down since the last bean, nothing was left to take, or the bean
 * lies under beans weighed after it.
 */
export type ScaleTakeNote = 'MINUS' | 'FROM_ZERO' | 'NOTHING' | 'UNDER_LATER';

export interface ScaleTake {
  /** The grams the part gets; none when the part keeps its weight. */
  readonly grams?: number;
  /** What the scale showed. */
  readonly reading: number;
  /** The grams already on the scale, taken off the reading. */
  readonly minus: number;
  readonly note?: ScaleTakeNote;
  readonly takes: ScaleTakes;
}

export const NO_SCALE_TAKES: ScaleTakes = { stand: 0, starts: {}, low: 0 };

function grams(value: number): number {
  return Number.isFinite(value) ? roundGrams(value) : 0;
}

/**
 * Takes the reading for `part`. Taken again right after its own take, the
 * part counts from where it counted before, so its weight is corrected. A
 * part taken before the last one lies under it in the cup: nothing is taken.
 */
export function scaleTake(
  takes: ScaleTakes,
  part: number,
  value: number,
): ScaleTake {
  const reading = grams(value);
  const own = takes.starts[part];
  const last = takes.part === part;
  const before = last ? (own ?? 0) : takes.stand;
  const dropped = Math.min(takes.low, reading) < before - DROP;
  if (!dropped && !last && own !== undefined) {
    return { reading, minus: takes.stand, note: 'UNDER_LATER', takes };
  }
  const minus = dropped ? 0 : before;
  const taken = grams(reading - minus);
  if (!(taken > 0)) {
    return { reading, minus, note: 'NOTHING', takes };
  }
  return {
    grams: taken,
    reading,
    minus,
    note: dropped ? 'FROM_ZERO' : minus > 0 ? 'MINUS' : undefined,
    takes: {
      stand: reading,
      part,
      starts: { ...(dropped ? {} : takes.starts), [part]: minus },
      low: reading,
    },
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
  const moved = (_part: number) => (_part < index ? _part : _part - 1);
  const starts: Record<number, number> = {};
  for (const [key, start] of Object.entries(takes.starts)) {
    if (Number(key) !== index) {
      starts[moved(Number(key))] = start;
    }
  }
  const { part, ...rest } = takes;
  return part === undefined || part === index
    ? { ...rest, starts }
    : { ...rest, starts, part: moved(part) };
}
