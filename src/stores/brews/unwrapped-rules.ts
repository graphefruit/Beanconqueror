import type { Brew } from '../../classes/brew/brew';
import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { beanUuidsOfBrew } from './brew-bean-rules';

export interface UnwrappedStats {
  year: number;
  totalBeans: number;
  totalWeight: number;
  topCountries: { country: string; count: number }[];
  topRoasters: { roaster: string; count: number }[];
  favoriteRoast: string;
  averageRating: number;
  mostExpensiveBean: { name: string; costPerKg: number } | null;
  topProcessingMethods: { method: string; count: number }[];
  topVarieties: { variety: string; count: number }[];
  topPreparations: { preparation: string; count: number }[];
  topGrinders: { grinder: string; count: number }[];
  totalCost: number;
  totalBrews: number;
  totalCaffeine: number;
  averageBrewsPerDay: number;
  mostActiveDay: { date: string; count: number };
  mostActiveHour: { hour: number; count: number };
  mostUsedBean: { name: string; count: number } | null;
  bestRatedBean: { name: string; rating: number; roaster: string } | null;
}

/** What the recap reads of a bean. */
export type UnwrappedBean = Pick<
  DeepReadonly<IBean>,
  | 'config'
  | 'name'
  | 'buyDate'
  | 'roastingDate'
  | 'frozenGroupId'
  | 'weight'
  | 'cost'
  | 'roaster'
  | 'roast'
  | 'rating'
  | 'bean_information'
>;

/** What the recap reads of a brew; the caffeine stays the brew's own rule. */
export type UnwrappedBrew = Pick<
  Brew,
  | 'config'
  | 'grind_weight'
  | 'method_of_preparation'
  | 'mill'
  | 'bean'
  | 'bean_parts'
  | 'rating'
  | 'getCaffeineAmount'
>;

export interface UnwrappedSources {
  readonly beans: readonly UnwrappedBean[];
  /** Read only for a year with beans: it builds every brew. */
  brews(): readonly UnwrappedBrew[];
  preparationName(uuid: string): string;
  millName(uuid: string): string;
  bean(uuid: string): UnwrappedBean | null | undefined;
}

/**
 * The name of the grinder or method with this uuid, as the legacy storages
 * name it: the built-in 'Standard', else the first stored with the uuid.
 */
export function storedName(
  entries: readonly {
    readonly name: string;
    readonly config: { readonly uuid: string };
  }[],
  uuid: string,
  notFound: string,
): string {
  if (uuid.toLowerCase() === 'standard') {
    return 'Standard';
  }
  const entry = entries.find((stored) => stored.config.uuid === uuid);
  return entry ? entry.name : notFound;
}

/** A ranking bar: its width in percent of the first, the longest. */
export type RankingBar<T> = T & { readonly width: number };

/** The first ten of a ranking, each with the width of its bar. */
export function rankingBars<T extends { readonly count: number }>(
  ranking: readonly T[],
): RankingBar<T>[] {
  return ranking.slice(0, 10).map((entry) => ({
    ...entry,
    width: (entry.count / ranking[0].count) * 100,
  }));
}

function localYear(isoDate: string): number {
  // Date reads a date without a time as UTC midnight, which falls into the
  // previous year west of UTC; such a date names its local year itself.
  if (/^\d{4}(-\d{2}){0,2}$/.test(isoDate)) {
    return Number(isoDate.slice(0, 4));
  }
  return new Date(isoDate).getFullYear();
}

/** NaN for a bean without a readable buy or roasting date. */
function beanYear(bean: UnwrappedBean): number {
  const dateStr = bean.buyDate || bean.roastingDate;
  return dateStr ? localYear(dateStr) : NaN;
}

/** The years with beans, the latest first. */
export function unwrappedYears(beans: readonly UnwrappedBean[]): number[] {
  const years = new Set<number>();
  for (const bean of beans) {
    const year = beanYear(bean);
    if (!Number.isNaN(year)) {
      years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Whether unwrappedStats(year) has a recap, without building it: the recap
 * reads every brew, the dashboard asks on every change.
 */
export function hasUnwrappedData(
  beans: readonly UnwrappedBean[],
  year: number,
): boolean {
  return beans.some((bean) => beanYear(bean) === year);
}

/** Of equal counts, the one counted first comes first. */
function ranked<K extends string>(
  counts: Map<string, number>,
  key: K,
): (Record<K, string> & { count: number })[] {
  return Array.from(
    counts,
    ([name, count]) =>
      ({ [key]: name, count }) as Record<K, string> & {
        count: number;
      },
  ).sort((a, b) => b.count - a.count);
}

function count<K>(counts: Map<K, number>, key: K): void {
  counts.set(key, (counts.get(key) || 0) + 1);
}

/**
 * The recap of a year: its beans by buying date (roasting date without one),
 * the portions of a frozen bean as one bean, and its brews in local time.
 * Null for a year without beans.
 */
export function unwrappedStats(
  year: number,
  sources: UnwrappedSources,
): UnwrappedStats | null {
  const beansInYear = sources.beans.filter((bean) => beanYear(bean) === year);

  if (beansInYear.length === 0) {
    return null;
  }

  const groupedBeansMap = new Map<string, UnwrappedBean[]>();
  for (const bean of beansInYear) {
    const key = bean.frozenGroupId
      ? `frozen_${bean.frozenGroupId}`
      : `bean_${bean.config.uuid}`;
    const group = groupedBeansMap.get(key) || [];
    group.push(bean);
    groupedBeansMap.set(key, group);
  }

  const stats: UnwrappedStats = {
    year: year,
    totalBeans: groupedBeansMap.size,
    totalWeight: 0,
    topCountries: [],
    topRoasters: [],
    favoriteRoast: '',
    averageRating: 0,
    mostExpensiveBean: null,
    topProcessingMethods: [],
    topVarieties: [],
    topPreparations: [],
    topGrinders: [],
    totalCost: 0,
    totalBrews: 0,
    totalCaffeine: 0,
    averageBrewsPerDay: 0,
    mostActiveDay: { date: '', count: 0 },
    mostActiveHour: { hour: 0, count: 0 },
    mostUsedBean: null,
    bestRatedBean: null,
  };

  const countriesMap = new Map<string, number>();
  const roastersMap = new Map<string, number>();
  const roastsMap = new Map<string, number>();
  const processingMap = new Map<string, number>();
  const varietyMap = new Map<string, number>();
  let totalRating = 0;
  let ratedBeansCount = 0;

  for (const beanGroup of groupedBeansMap.values()) {
    let groupWeight = 0;
    let groupCost = 0;
    for (const bean of beanGroup) {
      if (bean.weight) {
        groupWeight += bean.weight;
      }
      if (bean.cost) {
        groupCost += bean.cost;
      }
    }
    stats.totalWeight += groupWeight;
    stats.totalCost += groupCost;

    // Origin, roaster, roast and rating count once per coffee.
    const repBean = beanGroup[0];

    if (repBean.bean_information) {
      repBean.bean_information.forEach((info) => {
        if (info.country) {
          const country = info.country.trim();
          if (country) {
            count(countriesMap, country);
          }
        }
        if (info.processing) {
          for (const p of info.processing.split(/[,;|]/)) {
            const proc = p.trim();
            if (proc) {
              count(processingMap, proc);
            }
          }
        }
        if (info.variety) {
          for (const v of info.variety.split(/[,;|]/)) {
            const variety = v.trim();
            if (variety) {
              count(varietyMap, variety);
            }
          }
        }
      });
    }

    if (repBean.roaster) {
      const roaster = repBean.roaster.trim();
      if (roaster) {
        count(roastersMap, roaster);
      }
    }

    if (repBean.roast) {
      count(roastsMap, repBean.roast.toString());
    }

    const ratedBean = beanGroup.find((b) => b.rating > 0);
    if (ratedBean) {
      totalRating += ratedBean.rating;
      ratedBeansCount++;
    }

    // Compare price per kg after combining frozen portions, not bag prices.
    if (
      Number.isFinite(groupCost) &&
      Number.isFinite(groupWeight) &&
      groupCost > 0 &&
      groupWeight > 0
    ) {
      const costPerKg = (groupCost / groupWeight) * 1000;
      if (
        !stats.mostExpensiveBean ||
        costPerKg > stats.mostExpensiveBean.costPerKg
      ) {
        stats.mostExpensiveBean = {
          name: repBean.name,
          costPerKg,
        };
      }
    }
  }

  stats.topCountries = ranked(countriesMap, 'country');
  stats.topRoasters = ranked(roastersMap, 'roaster');
  stats.topProcessingMethods = ranked(processingMap, 'method');
  stats.topVarieties = ranked(varietyMap, 'variety');

  const sortedRoasts = ranked(roastsMap, 'roast');
  if (sortedRoasts.length > 0) {
    stats.favoriteRoast = sortedRoasts[0].roast;
  }

  if (ratedBeansCount > 0) {
    stats.averageRating = totalRating / ratedBeansCount;
  }

  const brewsInYear = sources.brews().filter((brew) => {
    return new Date(brew.config.unix_timestamp * 1000).getFullYear() === year;
  });

  const preparationMap = new Map<string, number>();
  const grinderMap = new Map<string, number>();
  const beanUsageMap = new Map<string, number>();
  const dayMap = new Map<string, number>();
  const hourMap = new Map<number, number>();

  stats.totalBrews = brewsInYear.length;

  for (const brew of brewsInYear) {
    const date = new Date(brew.config.unix_timestamp * 1000);
    const dateStr = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');

    count(dayMap, dateStr);

    const hour = date.getHours();
    count(hourMap, hour);

    if (brew.grind_weight) {
      stats.totalCaffeine += brew.getCaffeineAmount() * 1000;
    }

    if (brew.method_of_preparation) {
      const prepName = sources.preparationName(brew.method_of_preparation);
      if (prepName) {
        count(preparationMap, prepName);
      }
    }
    if (brew.mill) {
      const millName = sources.millName(brew.mill);
      if (millName) {
        count(grinderMap, millName);
      }
    }
    // Two beans of the same name in one brew are one use of it.
    const names = new Set<string>();
    for (const uuid of beanUuidsOfBrew(brew)) {
      const beanInstance = sources.bean(uuid);
      if (beanInstance && !names.has(beanInstance.name)) {
        names.add(beanInstance.name);
        count(beanUsageMap, beanInstance.name);
      }
    }
  }

  if (dayMap.size > 0) {
    stats.averageBrewsPerDay = stats.totalBrews / dayMap.size;
  }

  let maxDayCount = 0;
  let maxDayDate = '';
  dayMap.forEach((dayCount, date) => {
    if (dayCount > maxDayCount) {
      maxDayCount = dayCount;
      maxDayDate = date;
    }
  });
  stats.mostActiveDay = { date: maxDayDate, count: maxDayCount };

  let maxHourCount = 0;
  let maxHour = 0;
  hourMap.forEach((hourCount, hour) => {
    if (hourCount > maxHourCount) {
      maxHourCount = hourCount;
      maxHour = hour;
    }
  });
  stats.mostActiveHour = { hour: maxHour, count: maxHourCount };

  const sortedBeans = ranked(beanUsageMap, 'name');
  if (sortedBeans.length > 0) {
    stats.mostUsedBean = sortedBeans[0];
  }

  // The brews of the portions of a frozen bean rate it together; a brew of
  // several beans rates each of them.
  const beanRatingMap = new Map<
    string,
    { totalRating: number; count: number; roaster: string; name: string }
  >();

  for (const brew of brewsInYear) {
    if (!(brew.rating > 0)) {
      continue;
    }
    const rated = new Set<string>();
    for (const uuid of beanUuidsOfBrew(brew)) {
      const beanInstance = sources.bean(uuid);
      const key = beanInstance?.frozenGroupId || uuid;
      if (beanInstance && !rated.has(key)) {
        rated.add(key);
        const current = beanRatingMap.get(key) || {
          totalRating: 0,
          count: 0,
          roaster: beanInstance.roaster,
          name: beanInstance.name,
        };
        current.totalRating += brew.rating;
        current.count += 1;
        beanRatingMap.set(key, current);
      }
    }
  }

  let maxRating = -1;
  beanRatingMap.forEach((data) => {
    const avg = data.totalRating / data.count;
    if (avg > maxRating) {
      maxRating = avg;
      stats.bestRatedBean = {
        name: data.name,
        rating: avg,
        roaster: data.roaster,
      };
    }
  });

  stats.topPreparations = ranked(preparationMap, 'preparation');
  stats.topGrinders = ranked(grinderMap, 'grinder');

  return stats;
}
