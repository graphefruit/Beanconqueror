import { TranslatedText } from '../delete-rules';

/**
 * One value that narrows a list, shown as a chip of its own under the search
 * and removed on its own.
 */
export interface FilterValue<K extends string> {
  /** Unique in the list, e.g. "roaster:The Barn". */
  readonly key: string;
  readonly kind: K;
  /** The state, uuid, name or date; empty for a range. */
  readonly value: string;
}

/** The value `value` of `kind`; its key joins both. */
export function filterValue<K extends string>(
  kind: K,
  value = '',
): FilterValue<K> {
  return { key: value ? `${kind}:${value}` : kind, kind, value };
}

/**
 * The words of a chip of a rating range: "Rating from 3" while it reaches
 * the top `max`, else "Rating 1–4"; below 0 (unrated included) counts as 0.
 */
export function ratingRangeText(
  range: { readonly lower: number; readonly upper: number },
  max: number,
  number: (value: number) => string,
): TranslatedText {
  const lower = number(Math.max(range.lower, 0));
  return range.upper >= max
    ? { key: 'LIST_CHIP_RATING_FROM', params: { lower } }
    : {
        key: 'LIST_CHIP_RATING_RANGE',
        params: { lower, upper: number(range.upper) },
      };
}
