import { storedNumber } from '../../classes/storedFields';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { stepDecimals } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { ratingAsStars } from '../settings/rating-as-stars';

/** Rules of the archive, filter and sort sheets of the bean list. */

/** A criterion to sort beans by: what it sorts by, its icon and its text. */
export interface BeanSortChoice {
  readonly after: BEAN_SORT_AFTER;
  readonly icon: string;
  readonly label: string;
}

const S = BEAN_SORT_AFTER;
const choice = (
  after: BEAN_SORT_AFTER,
  icon: string,
  label: string,
): BeanSortChoice => ({ after, icon: `beanconqueror-${icon}`, label });

/** The criteria offered first. */
export const MAIN_BEAN_SORTS: readonly BeanSortChoice[] = [
  choice(S.NAME, 'filter-aa', 'BEAN_SORT_NAME_OF_BEAN'),
  choice(S.ROASTER, 'person', 'BEAN_SORT_ROASTER'),
  choice(S.ROASTING_DATE, 'clock', 'BEAN_SORT_ROASTING_DATE'),
  choice(S.RATING, 'brew-rating-empty', 'BREW_DATA_RATING'),
  choice(S.BEAN_AGE, 'clock', 'BEAN_SORT_BEAN_AGE'),
  choice(S.RECENTLY_USED, 'clock', 'BEAN_SORT_RECENTLY_USED'),
];

/** The further criteria; of the dates only those the bean form asks for. */
export function extendedBeanSorts(shown: {
  readonly buyDate: boolean;
  readonly openDate: boolean;
  readonly bestDate: boolean;
}): BeanSortChoice[] {
  const date = (asked: boolean, after: BEAN_SORT_AFTER, label: string) =>
    asked === true ? [choice(after, 'clock', label)] : [];
  return [
    choice(S.BEAN_ROASTING_TYPE, 'filter-aa', 'BEAN_SORT_BEAN_ROASTING_TYPE'),
    choice(S.WEIGHT, 'filter-aa', 'BEAN_SORT_WEIGHT'),
    ...date(shown.buyDate, S.BUY_DATE, 'BEAN_DATA_BUY_DATE'),
    ...date(shown.openDate, S.OPEN_DATE, 'BEAN_DATA_OPEN_DATE'),
    ...date(shown.bestDate, S.BEST_DATE, 'BEAN_DATA_BEST_DATE'),
    choice(S.WEIGHT_REMAINING, 'filter-aa', 'BEAN_SORT_WEIGHT_REMAINING'),
    choice(S.AROMATICS, 'filter-aa', 'BEAN_SORT_AROMATICS'),
    choice(S.INFORMATION_COUNTRY, 'filter-aa', 'BEAN_SORT_INFORMATION_COUNTRY'),
    choice(S.INFORMATION_REGION, 'filter-aa', 'BEAN_SORT_INFORMATION_REGION'),
    choice(S.INFORMATION_VARIETY, 'filter-aa', 'BEAN_SORT_INFORMATION_VARIETY'),
    choice(
      S.INFORMATION_PROCESSING,
      'filter-aa',
      'BEAN_SORT_INFORMATION_PROCESSING',
    ),
  ];
}

type BeanFields<K extends keyof IBean> = Pick<DeepReadonly<IBean>, K>;

/** A criterion chosen without a direction sorts ascending. */
export function chooseSortAfter(
  sort: IBeanPageSort,
  after: BEAN_SORT_AFTER,
): IBeanPageSort {
  return {
    sort_after: after,
    sort_order:
      sort.sort_order === BEAN_SORT_ORDER.UNKOWN
        ? BEAN_SORT_ORDER.ASCENDING
        : sort.sort_order,
  };
}

/** A direction chosen without a criterion sorts by name. */
export function chooseSortOrder(
  sort: IBeanPageSort,
  order: BEAN_SORT_ORDER,
): IBeanPageSort {
  return {
    sort_after:
      sort.sort_after === BEAN_SORT_AFTER.UNKOWN
        ? BEAN_SORT_AFTER.NAME
        : sort.sort_after,
    sort_order: order,
  };
}

/**
 * The roasters the filter offers: those of all beans, once each, without the
 * empty one, by their upper case. Roasters that differ only in case keep the
 * order of the names of their beans.
 */
export function filterRoasters(
  beans: readonly BeanFields<'name' | 'roaster'>[],
): string[] {
  const byUpper = new Map<string, Set<string>>();
  let hasCaseCollision = false;
  for (const bean of beans) {
    const roaster = bean.roaster;
    if (roaster === '') {
      continue;
    }
    const upper = roaster.toUpperCase();
    let group = byUpper.get(upper);
    if (!group) {
      group = new Set([roaster]);
      byUpper.set(upper, group);
    } else if (!group.has(roaster)) {
      group.add(roaster);
      hasCaseCollision = true;
    }
  }
  const uppers = [...byUpper.keys()].sort((a, b) => (a < b ? -1 : 1));
  if (!hasCaseCollision) {
    return uppers.map((upper) => [...byUpper.get(upper)][0]);
  }
  // Only compute earliest bean name when two roasters differ solely in case.
  const colliding = new Set<string>();
  for (const group of byUpper.values()) {
    if (group.size > 1) {
      for (const roaster of group) {
        colliding.add(roaster);
      }
    }
  }
  const earliestName = new Map<string, string>();
  for (const bean of beans) {
    if (!colliding.has(bean.roaster)) {
      continue;
    }
    const prev = earliestName.get(bean.roaster);
    if (prev === undefined || bean.name.localeCompare(prev) < 0) {
      earliestName.set(bean.roaster, bean.name);
    }
  }
  const result: string[] = [];
  for (const upper of uppers) {
    const group = [...byUpper.get(upper)];
    if (group.length > 1) {
      group.sort((a, b) =>
        earliestName.get(a).localeCompare(earliestName.get(b)),
      );
    }
    result.push(...group);
  }
  return result;
}

/**
 * The top of the rating range in the filter of `segment`: the highest rating
 * of its beans, at least the top of the rating scale. Any segment but `open`
 * looks at the archived beans, also the frozen one.
 */
export function filterRatingMax(
  beans: readonly BeanFields<'finished' | 'rating'>[],
  segment: string,
  scaleMax: number,
): number {
  const archived = segment !== 'open';
  return beans
    .filter((bean) => bean.finished === archived)
    .reduce((max, bean) => Math.max(max, storedNumber(bean.rating)), scaleMax);
}

/** How ratings are given, from the settings. */
export interface RatingScale {
  readonly bean_rating: number;
  readonly brew_rating: number;
  readonly bean_rating_steps: number;
}

/**
 * The rating the archive sheet suggests for an unrated bean: the average of
 * its rated brews on the bean scale, rounded to the rating steps. None for a
 * rated bean or one without rated brews.
 */
export function suggestedBeanRating(
  beanRating: number,
  brewRatings: readonly number[],
  scale: RatingScale,
): number | undefined {
  const rated = brewRatings.filter((rating) => rating > 0);
  if (beanRating !== 0 || rated.length === 0) {
    return undefined;
  }
  const ratio = scale.bean_rating / scale.brew_rating;
  const sum = rated.reduce((total, rating) => total + rating * ratio, 0);
  const steps = Math.round(sum / rated.length / scale.bean_rating_steps);
  return +(steps * scale.bean_rating_steps).toFixed(2);
}

/** How a bean rating is entered: whole stars, else − and +. */
export interface BeanRatingControl {
  readonly value: number;
  readonly max: number;
  readonly step: number;
  /** Of a rating finer than the steps, which is shown as it is. */
  readonly decimals?: number;
  readonly stars: boolean;
  /** Of these half ones can be given, too. */
  readonly half?: boolean;
}

/**
 * The control of a bean rating `value` on the scale and steps of the
 * settings. Whole stars on the scale 5; any other scale, or a `stored`
 * rating between or beyond the stars, steps with − and +. Decided by what
 * was stored, so the control and its focus stay while stepping. A stored
 * rating above today's scale is shown as it is, not cut.
 */
export function beanRatingControl(
  value: number,
  stored: number,
  scale: number,
  step: number,
): BeanRatingControl {
  const decimals = Math.max(stepDecimals(value), stepDecimals(stored));
  return {
    value,
    max: Math.max(scale, value),
    step,
    ...(decimals > stepDecimals(step) && { decimals }),
    stars: scale === 5 && step === 1 && Number.isInteger(stored) && stored <= 5,
  };
}

/** The same where the stars can show halves, as on a brew. */
export function beanRatingInHalves(
  value: number,
  stored: number,
  scale: number,
  step: number,
): BeanRatingControl {
  const stars =
    ratingAsStars(scale, step) && stored <= 5 && Number.isInteger(stored * 2);
  return {
    ...beanRatingControl(value, stored, scale, step),
    stars,
    half: stars && step < 1,
  };
}

/** The filter of the bean list that lets every bean pass. */
export function noBeanFilter(ratingMax: number): IBeanPageFilter {
  return {
    favourite: false,
    rating: { upper: ratingMax, lower: 0 },
    roast_range: { upper: 5, lower: 0 },
    bean_roasting_type: [],
    roastingDateStart: '',
    roastingDateEnd: '',
  } as IBeanPageFilter;
}

/** Whether two ranges of a filter reach from the same value to the same one. */
export function isSameRange(
  a: Partial<IBeanPageFilter['rating']> | undefined,
  b: IBeanPageFilter['rating'],
): boolean {
  return a?.lower === b.lower && a?.upper === b.upper;
}
