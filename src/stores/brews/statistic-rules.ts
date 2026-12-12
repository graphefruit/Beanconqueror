import moment from 'moment';

import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../enums/settings/statisticBeanDateField';
import {
  DatedBean,
  IStatisticDateRange,
  isUnixInRange,
  resolveBeanRangeDate,
} from '../../services/statistic/statistic-date-range';
import { field } from '../core/stored-entry-fields';
import { StatisticPageId } from '../statistics/statistic-card-rules';
import { beanUuidsOfBrew, hasBeanParts } from './brew-bean-rules';
import { firstByUuid } from './brew-list-rules';

/** What the statistics need of one brew. */
export interface BrewFact {
  /** `config.unix_timestamp`, in seconds; NaN for a brew without a time. */
  readonly at: number;
  readonly bean: string;
  /**
   * The beans of a brew of several, in their order; undefined for a single
   * bean, which `bean` names.
   */
  readonly beans?: readonly string[];
  readonly mill: string;
  readonly preparation: string;
  readonly grindWeight?: number;
  readonly beanWeightIn: number;
  /** The beverage quantity, the brew quantity where there is none. */
  readonly quantity: number;
  /** In seconds. */
  readonly brewTime: number;
  readonly rating: number;
  readonly photos: number;
}

/**
 * The facts of the stored brews, oldest first; of several at the same time
 * the one stored first comes first. Brews without a usable time (legacy
 * data) come before all others, in stored order. A field a stored brew does not have
 * counts with its default in `new Brew()`, as for the brew instances of
 * legacy code; an entry that is no object is an empty brew.
 */
export function toBrewFacts(storedBrews: readonly unknown[]): BrewFact[] {
  const facts = storedBrews.map((entry): BrewFact => {
    const brew = (
      entry !== null && typeof entry === 'object' ? entry : {}
    ) as Record<string, unknown>;
    const config = field(brew, 'config', { unix_timestamp: 0 }) as {
      unix_timestamp?: number;
    } | null;
    const beverage = field(brew, 'brew_beverage_quantity', 0) as number;
    const attachments = field(brew, 'attachments', []) as unknown[] | null;
    const fact: BrewFact = {
      // A time as text counts as its number, as in the comparisons of
      // legacy code.
      at: Number(config?.unix_timestamp),
      bean: field(brew, 'bean', '') as string,
      mill: field(brew, 'mill', '') as string,
      preparation: field(brew, 'method_of_preparation', '') as string,
      grindWeight: field(brew, 'grind_weight', 0) as number,
      beanWeightIn: field(brew, 'bean_weight_in', 0) as number,
      quantity:
        beverage > 0 ? beverage : (field(brew, 'brew_quantity', 0) as number),
      brewTime: field(brew, 'brew_time', 0) as number,
      rating: field(brew, 'rating', 0) as number,
      photos: attachments?.length ?? 0,
    };
    return hasBeanParts(brew)
      ? { ...fact, beans: beanUuidsOfBrew(brew) }
      : fact;
  });
  const undated = facts.filter((fact) => !Number.isFinite(fact.at));
  const dated = facts.filter((fact) => Number.isFinite(fact.at));
  // Array.prototype.sort is stable, as the sort of legacy code.
  dated.sort((a, b) => a.at - b.at);
  return undated.length === 0 ? dated : [...undated, ...dated];
}

/** How many facts at the start have no time. */
function undatedCount(facts: readonly BrewFact[]): number {
  let count = 0;
  while (count < facts.length && !Number.isFinite(facts[count].at)) {
    count++;
  }
  return count;
}

/**
 * The first index from `low` whose time is not before `at` (`after`: after
 * `at`); the facts from `low` on have a time.
 */
function firstIndex(
  facts: readonly BrewFact[],
  low: number,
  at: number,
  after: boolean,
): number {
  let high = facts.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (after ? facts[middle].at <= at : facts[middle].at < at) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/**
 * The facts whose time lies in `range`, both bounds included. Facts without
 * a time lie in every period, as in legacy code.
 */
export function factsInPeriod(
  facts: readonly BrewFact[],
  range: IStatisticDateRange,
): readonly BrewFact[] {
  if (range.mode === 'ALL') {
    return facts;
  }
  const undated = undatedCount(facts);
  const from =
    range.start === null
      ? undated
      : firstIndex(facts, undated, range.start, false);
  const to =
    range.end === null
      ? facts.length
      : firstIndex(facts, undated, range.end, true);
  const inRange = facts.slice(from, Math.max(from, to));
  return undated === 0 ? inRange : [...facts.slice(0, undated), ...inRange];
}

/**
 * Sums are not rounded, so the totals of months add up to the whole; they are
 * rounded only when shown.
 */
export interface BrewTotals {
  readonly brews: number;
  /** Beans ground in grams: the weight put in, else the ground weight. */
  readonly ground: number;
  /** Sum of the quantities in kg or litres. */
  readonly drunk: number;
  readonly brewTime: number;
  readonly photos: number;
}

/** What the facts add up to, in one pass. */
export function brewTotals(facts: readonly BrewFact[]): BrewTotals {
  let ground = 0;
  let quantity = 0;
  let brewTime = 0;
  let photos = 0;
  for (const fact of facts) {
    ground += fact.beanWeightIn > 0 ? +fact.beanWeightIn : +fact.grindWeight;
    quantity += fact.quantity;
    brewTime += fact.brewTime;
    photos += fact.photos;
  }
  return {
    brews: facts.length,
    ground,
    drunk: quantity / 1000,
    brewTime,
    photos,
  };
}

export interface BrewGroup {
  /** The time of the first brew of the group, to name the group by. */
  readonly at: number;
  readonly facts: readonly BrewFact[];
}

/**
 * The facts, oldest first, in one group per calendar month or day; the
 * facts without a time first in a group of their own.
 */
export function groupByPeriod(
  facts: readonly BrewFact[],
  unit: 'month' | 'day',
): BrewGroup[] {
  const groups: { at: number; facts: BrewFact[] }[] = [];
  let end = -Infinity;
  for (const fact of facts) {
    if (groups.length === 0 || fact.at > end) {
      // In seconds with the milliseconds, the last moment of the unit; for
      // the group without a time -Infinity, so the first dated fact starts
      // the next group.
      end = Number.isFinite(fact.at)
        ? moment.unix(fact.at).endOf(unit).valueOf() / 1000
        : -Infinity;
      groups.push({ at: fact.at, facts: [] });
    }
    groups[groups.length - 1].facts.push(fact);
  }
  return groups;
}

/** Before this no brew was made with the app: 0, the time of a brew without one. */
const FIRST_BREW_AT = 1420070400; // 2015-01-01
/** How far after today a brew still has its column, for a clock set wrong. */
const AHEAD = 31 * 24 * 60 * 60;

/**
 * Whether a time can stand in a chart over time: not before 2015 nor more
 * than a month after today, so a time of legacy data in milliseconds or 0
 * does not stretch the calendar over centuries. Such a brew counts in the
 * sums, without a column.
 */
export function chartable(at: number, now: number): boolean {
  return at >= FIRST_BREW_AT && at <= now + AHEAD;
}

/**
 * The groups of every calendar month or day a chart shows, those without a
 * brew empty, so its columns follow the calendar. They start with the period,
 * not before `since` (the first brew of all time); they end with the period,
 * not after today or the last group, whichever is later. Groups that are not
 * `chartable` are left out; `groups` come oldest first.
 */
export function calendarGroups(
  groups: readonly BrewGroup[],
  unit: 'month' | 'day',
  range: IStatisticDateRange,
  now: number,
  since?: number,
): BrewGroup[] {
  const dated = groups.filter((group) => chartable(group.at, now));
  if (dated.length === 0) {
    return [];
  }
  const end = moment.unix(
    Math.min(range.end ?? Infinity, Math.max(now, dated[dated.length - 1].at)),
  );
  const start = moment
    .unix(Math.max(range.start ?? dated[0].at, since ?? -Infinity))
    .startOf(unit);
  const byStart = new Map(
    dated.map((group) => [
      moment.unix(group.at).startOf(unit).valueOf(),
      group,
    ]),
  );
  const filled: BrewGroup[] = [];
  for (const at = start.clone(); !at.isAfter(end); at.add(1, unit)) {
    filled.push(byStart.get(at.valueOf()) ?? { at: at.unix(), facts: [] });
  }
  return filled;
}

/**
 * The month the brews per day of all time draw, from its first to its last
 * moment: the last full month with brews, without one the running month.
 * `days` are chartable and come oldest first.
 */
export function dayChartMonth(
  days: readonly BrewGroup[],
  now: number,
): IStatisticDateRange | undefined {
  if (days.length === 0) {
    return undefined;
  }
  const running = moment.unix(now).startOf('month').unix();
  const full = days.filter((day) => day.at < running);
  const month = moment
    .unix(full.length === 0 ? now : full[full.length - 1].at)
    .startOf('month');
  return {
    mode: 'CUSTOM',
    start: month.unix(),
    end: month.clone().endOf('month').unix(),
  };
}

type UsageKey = 'mill' | 'preparation';

/**
 * The different grinders or preparation methods of the facts, the one used
 * last first, as they come in the brew list of legacy code: newest first, of
 * several at the same time the one stored first.
 */
export function usedNewestFirst(
  facts: readonly BrewFact[],
  key: UsageKey,
): string[] {
  const ids = new Set<string>();
  let last = facts.length - 1;
  while (last >= 0) {
    let first = last;
    while (first > 0 && facts[first - 1].at === facts[last].at) {
      first--;
    }
    for (let i = first; i <= last; i++) {
      ids.add(facts[i][key]);
    }
    last = first - 1;
  }
  return [...ids];
}

/** How many of the facts use each of `ids`, in the order of `ids`. */
export function usageCounts(
  facts: readonly BrewFact[],
  ids: readonly string[],
  key: UsageKey,
): number[] {
  const counts = new Map<string, number>();
  for (const fact of facts) {
    counts.set(fact[key], (counts.get(fact[key]) ?? 0) + 1);
  }
  return ids.map((id) => counts.get(id) ?? 0);
}

/** Per id the uses in each group; nothing without groups. */
export function usageHistory(
  groups: readonly BrewGroup[],
  ids: readonly string[],
  key: UsageKey,
): { readonly id: string; readonly counts: readonly number[] }[] {
  if (groups.length === 0) {
    return [];
  }
  const perGroup = groups.map((group) => usageCounts(group.facts, ids, key));
  return ids.map((id, index) => ({
    id,
    counts: perGroup.map((counts) => counts[index]),
  }));
}

/**
 * Per bean uuid the sum and number of the ratings above 0; the rating of a
 * brew of several beans counts for each of them.
 */
export function ratingsByBean(
  facts: readonly BrewFact[],
): ReadonlyMap<string, { readonly sum: number; readonly count: number }> {
  const ratings = new Map<string, { sum: number; count: number }>();
  const rate = (_bean: string, _rating: number) => {
    const rating = ratings.get(_bean) ?? { sum: 0, count: 0 };
    rating.sum += _rating;
    rating.count++;
    ratings.set(_bean, rating);
  };
  for (const fact of facts) {
    if (!(fact.rating > 0)) {
      continue;
    }
    if (fact.beans) {
      for (const bean of fact.beans) {
        rate(bean, fact.rating);
      }
    } else {
      rate(fact.bean, fact.rating);
    }
  }
  return ratings;
}

interface DatedEntry {
  readonly config: { readonly unix_timestamp: number };
}

/** The photos of the entries of all `lists` that were added in `range`. */
export function photosInPeriod(
  lists: readonly (readonly (DatedEntry & {
    readonly attachments: readonly string[];
  })[])[],
  range: IStatisticDateRange,
): number {
  let photos = 0;
  for (const entries of lists) {
    for (const entry of entries) {
      if (isUnixInRange(entry.config.unix_timestamp, range)) {
        photos += entry.attachments.length;
      }
    }
  }
  return photos;
}

/**
 * What the beans bought in `range` cost, by their buying date or, without
 * one, the date they were added; a bean without a price adds nothing.
 */
export function spentOnBeans(
  beans: readonly (DatedBean & { readonly cost: number })[],
  range: IStatisticDateRange,
): number {
  // Of all time every bean counts; reading its buying date is the slow part.
  const bounded = range.start !== null || range.end !== null;
  let spent = 0;
  for (const bean of beans) {
    if (
      bean.cost > 0 &&
      (!bounded ||
        isUnixInRange(
          resolveBeanRangeDate(bean, STATISTIC_BEAN_DATE_FIELD_ENUM.BUY),
          range,
        ))
    ) {
      spent += bean.cost;
    }
  }
  return spent;
}

/**
 * The earliest date of the beans by `field`, as the page Beans counts them:
 * the date they were added where they have none; undefined without beans.
 */
export function firstBeanAt(
  beans: readonly DatedBean[],
  field: STATISTIC_BEAN_DATE_FIELD_ENUM,
): number | undefined {
  let first: number | undefined;
  for (const bean of beans) {
    const at = resolveBeanRangeDate(bean, field);
    if (Number.isFinite(at) && (first === undefined || at < first)) {
      first = at;
    }
  }
  return first;
}

/** Where the period is chosen: the overview or one of its pages. */
export type StatisticRangePlace = StatisticPageId | 'overview';

/**
 * Since when all time counts, for "since March 2019", as each place counts:
 * the page Beans since its first bean, the pages of brews, methods and
 * grinders since the first brew, the overview and General since the first
 * brew or bean; undefined without any.
 */
export function allTimeStart(
  firstBrewAt: number | undefined,
  firstBean: number | undefined,
): Readonly<Record<StatisticRangePlace, number | undefined>> {
  const known = [firstBrewAt, firstBean].filter(
    (at): at is number => at !== undefined,
  );
  const first = known.length === 0 ? undefined : Math.min(...known);
  return {
    overview: first,
    general: first,
    brews: firstBrewAt,
    preps: firstBrewAt,
    mills: firstBrewAt,
    beans: firstBean,
  };
}

/** What the charts need of a grinder or preparation method. */
interface Equipment {
  readonly config: { readonly uuid: string };
  readonly name: string;
  readonly finished: boolean;
}

/**
 * The grinders or preparation methods by uuid; of several with one uuid the
 * first, as the legacy lookups find it.
 */
export function equipmentByUuid<T extends Equipment>(
  entries: readonly T[],
): ReadonlyMap<string, T> {
  return firstByUuid(entries, (entry) => entry);
}

/**
 * The ids of `ids` without the archived grinders or methods, unless they
 * are shown; an id of no stored entry stays.
 */
export function shownEquipment(
  ids: readonly string[],
  byUuid: ReadonlyMap<string, Equipment>,
  showArchived: boolean,
): readonly string[] {
  return showArchived
    ? ids
    : ids.filter((id) => byUuid.get(id)?.finished !== true);
}

/**
 * The name of a grinder or method in a chart: "Standard" for the legacy
 * default, `notFound` for an id of no stored entry.
 */
export function equipmentName(
  id: string,
  byUuid: ReadonlyMap<string, Equipment>,
  notFound: string,
): string {
  if (id.toLowerCase() === 'standard') {
    return 'Standard';
  }
  return byUuid.get(id)?.name ?? notFound;
}
