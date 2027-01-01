import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { beanUuidsOfBrew, hasBeanParts } from '../brews/brew-bean-rules';
import { field, isStoredObject } from '../core/stored-entry-fields';

/** What archiving writes besides the archive mark. */
export interface ArchivedValues {
  readonly rating: number;
  readonly note: string;
}

/** A bean that has gone to the archive, for its undo. */
export interface ArchivedBean {
  readonly uuid: string;
  readonly name: string;
  readonly before: ArchivedValues;
  /** What archiving wrote. */
  readonly after: ArchivedValues;
}

/** What the archive sheet asks: the fields the bean form shows. */
export interface ArchiveAsks {
  readonly rating: boolean;
  readonly note: boolean;
}

/**
 * The fields of the bean form the sheet asks. Settings stored before a
 * field could be switched off ask it. With neither, the bean is archived at
 * once: the message after it offers Undo.
 */
export function archiveAsks(
  form: Partial<Pick<IBeanParameter, 'rating' | 'note'>> | undefined,
): ArchiveAsks {
  return { rating: form?.rating !== false, note: form?.note !== false };
}

/**
 * The rating of every brew of the bean, 0 for an unrated one, in one pass
 * over the stored brews; a brew of several beans counts for each.
 */
export function brewRatingsOfBean(
  storedBrews: readonly unknown[],
  uuid: string,
): number[] {
  return storedBrews
    .filter(isStoredObject)
    .filter((brew) =>
      hasBeanParts(brew)
        ? beanUuidsOfBrew(brew).includes(uuid)
        : field(brew, 'bean', '') === uuid,
    )
    .map((brew) => Number(field(brew, 'rating', 0)) || 0);
}

/**
 * What Undo of archiving writes: the bean back in stock, its rating and
 * note as before where they still hold what archiving wrote; a value
 * changed since stays.
 */
export function unarchivedValues(
  stored: ArchivedValues,
  before: ArchivedValues,
  after: ArchivedValues,
): ArchivedValues {
  return {
    rating: stored.rating === after.rating ? before.rating : stored.rating,
    note: stored.note === after.note ? before.note : stored.note,
  };
}

/** At most this many grams left after a brew, the bag looks used up. */
export const EMPTY_BAG_GRAMS = 5;

/**
 * The grams left in the bag once its brews took `used`, when that is at
 * most `EMPTY_BAG_GRAMS`; never below 0. Undefined for a bag that has more
 * left or no weight to count from.
 */
export function emptyBagLeft(weight: number, used: number): number | undefined {
  if (!(weight > 0)) {
    return undefined;
  }
  const left = weight - used;
  return left <= EMPTY_BAG_GRAMS ? Math.max(0, +left.toFixed(1)) : undefined;
}

/** A bean whose bag a brew has emptied but for `left` grams (`emptyBagLeft`). */
export interface EmptiedBag<B> {
  readonly bean: B;
  readonly left: number;
}

/**
 * The beans asked about after a brew emptied their bag, by uuid, with the
 * weight of the bag then. Kept on this device only.
 */
export type AskedEmpty = Readonly<Record<string, number>>;

/** The stored list; anything else, as from an older version, is an empty one. */
export function askedEmptyOf(stored: unknown): AskedEmpty {
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(stored).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number',
    ),
  );
}

/** Whether the sheet comes up by itself: not again for the same bag weight. */
export function asksEmpty(
  asked: AskedEmpty,
  uuid: string,
  weight: number,
): boolean {
  return asked[uuid] !== weight;
}

/**
 * The list once `uuid` was asked at `weight`, or without it once archived
 * (`weight` undefined). Beans no longer in stock leave it.
 */
export function askedEmptyAfter(
  asked: AskedEmpty,
  uuid: string,
  weight: number | undefined,
  inStock: (uuid: string) => boolean,
): AskedEmpty {
  const next: Record<string, number> = {};
  for (const [one, at] of Object.entries(asked)) {
    if (one !== uuid && inStock(one)) {
      next[one] = at;
    }
  }
  if (weight !== undefined) {
    next[uuid] = weight;
  }
  return next;
}
