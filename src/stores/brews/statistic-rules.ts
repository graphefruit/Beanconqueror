import moment from 'moment';

import { IStatisticDateRange } from '../../services/statistic/statistic-date-range';
import { field } from '../beans/bean-usage.store';

/** What the statistics need of one brew. */
export interface BrewFact {
  /** `config.unix_timestamp`, in seconds. */
  readonly at: number;
  readonly bean: string;
  readonly mill: string;
  readonly preparation: string;
  readonly grindWeight: number;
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
 * the one stored first comes first. A field a stored brew does not have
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
    return {
      at: config?.unix_timestamp,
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
  });
  // Array.prototype.sort is stable, as the sort of legacy code.
  return facts.sort((a, b) => (a.at > b.at ? 1 : a.at < b.at ? -1 : 0));
}

/** The first index whose time is not before `at` (`after`: after `at`). */
function firstIndex(
  facts: readonly BrewFact[],
  at: number,
  after: boolean,
): number {
  let low = 0;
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

/** The facts whose time lies in `range`, both bounds included. */
export function factsInPeriod(
  facts: readonly BrewFact[],
  range: IStatisticDateRange,
): readonly BrewFact[] {
  if (range.mode === 'ALL') {
    return facts;
  }
  const from = range.start === null ? 0 : firstIndex(facts, range.start, false);
  const to =
    range.end === null ? facts.length : firstIndex(facts, range.end, true);
  return facts.slice(from, Math.max(from, to));
}

export interface BrewTotals {
  readonly brews: number;
  /** Beans ground in kg: the weight put in, else the ground weight. */
  readonly groundKg: number;
  /** Sum of the quantities in kg or litres. */
  readonly drunk: number;
  /** Sum of the ground weights in grams. */
  readonly grindWeight: number;
  readonly brewTime: number;
  readonly photos: number;
}

const toKiloRounded = (grams: number): number =>
  Math.round((grams / 1000) * 100) / 100;

/** What the facts add up to, in one pass. */
export function brewTotals(facts: readonly BrewFact[]): BrewTotals {
  let ground = 0;
  let quantity = 0;
  let grindWeight = 0;
  let brewTime = 0;
  let photos = 0;
  for (const fact of facts) {
    ground += fact.beanWeightIn > 0 ? +fact.beanWeightIn : +fact.grindWeight;
    quantity += fact.quantity;
    grindWeight += fact.grindWeight;
    brewTime += fact.brewTime;
    photos += fact.photos;
  }
  return {
    brews: facts.length,
    groundKg: toKiloRounded(ground),
    drunk: toKiloRounded(quantity),
    grindWeight,
    brewTime,
    photos,
  };
}

export interface BrewGroup {
  /** The time of the first brew of the group, to name the group by. */
  readonly at: number;
  readonly facts: readonly BrewFact[];
}

/** The facts, oldest first, in one group per calendar month or day. */
export function groupByPeriod(
  facts: readonly BrewFact[],
  unit: 'month' | 'day',
): BrewGroup[] {
  const groups: { at: number; facts: BrewFact[] }[] = [];
  let end = -Infinity;
  for (const fact of facts) {
    if (groups.length === 0 || fact.at > end) {
      // In seconds with the milliseconds, the last moment of the unit.
      end = moment.unix(fact.at).endOf(unit).valueOf() / 1000;
      groups.push({ at: fact.at, facts: [] });
    }
    groups[groups.length - 1].facts.push(fact);
  }
  return groups;
}

/** The groups a chart shows: of all time the last `count`, else all. */
export function shownGroups(
  groups: readonly BrewGroup[],
  range: IStatisticDateRange,
  count: number,
): readonly BrewGroup[] {
  return range.mode === 'ALL' ? groups.slice(-count) : groups;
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

/** Per bean uuid the sum and number of the ratings above 0. */
export function ratingsByBean(
  facts: readonly BrewFact[],
): ReadonlyMap<string, { readonly sum: number; readonly count: number }> {
  const ratings = new Map<string, { sum: number; count: number }>();
  for (const fact of facts) {
    if (fact.rating > 0) {
      const rating = ratings.get(fact.bean) ?? { sum: 0, count: 0 };
      rating.sum += fact.rating;
      rating.count++;
      ratings.set(fact.bean, rating);
    }
  }
  return ratings;
}

/**
 * The entry with the latest time, of several the last one, as at the end of
 * a stable sort by time; undefined without entries. It changes nothing.
 */
export function latestEntry<
  T extends { readonly config: { readonly unix_timestamp: number } },
>(entries: readonly T[]): T | undefined {
  let latest: T | undefined;
  for (const entry of entries) {
    if (
      latest === undefined ||
      entry.config.unix_timestamp >= latest.config.unix_timestamp
    ) {
      latest = entry;
    }
  }
  return latest;
}
