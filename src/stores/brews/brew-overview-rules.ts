import moment from 'moment';

import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../enums/settings/statisticBeanDateField';
import { IBean } from '../../interfaces/bean/iBean';
import {
  IStatisticDateRange,
  isUnixInRange,
  resolveBeanRangeDate,
} from '../../services/statistic/statistic-date-range';
import { field } from '../beans/bean-usage.store';
import { DeepReadonly } from '../core/read-only';

/** Rules of the overview on the Home tab, as pure functions of store data. */

/** A brew in its stored form; older brews may lack fields. */
export type StoredBrew = Readonly<Record<string, unknown>>;

type LeftOverFields = Pick<
  DeepReadonly<IBean>,
  'finished' | 'weight' | 'frozenDate' | 'unfrozenDate'
> & { readonly config: { readonly uuid: string } };

/**
 * Grams left of the current beans that are frozen (`frozen`) or not, as the
 * bean weight less what their brews used. A bean without a weight counts
 * nothing; a bean whose brews used more than it weighs counts below zero.
 */
export function leftOverWeight(
  beans: readonly LeftOverFields[],
  used: ReadonlyMap<string, { readonly grams: number }>,
  frozen: boolean,
): number {
  let left = 0;
  for (const bean of beans) {
    const isFrozen = !!bean.frozenDate && !bean.unfrozenDate;
    if (!bean.finished && isFrozen === frozen && bean.weight > 0) {
      left += bean.weight - (used.get(bean.config.uuid)?.grams ?? 0);
    }
  }
  return left;
}

/** Grams with up to two decimals, from 1000 g on in kilograms. */
export function formatWeight(grams: number): string {
  return grams < 1000
    ? Math.round(grams * 100) / 100 + ' g'
    : Math.round((grams / 1000) * 100) / 100 + ' kg';
}

/** The beans explored: the frozen parts of one bean count once. */
export function beansExplored(
  beans: readonly Pick<DeepReadonly<IBean>, 'frozenGroupId'>[],
): number {
  const groups = new Set<string>();
  let single = 0;
  for (const bean of beans) {
    if (bean.frozenGroupId) {
      groups.add(bean.frozenGroupId);
    } else {
      single++;
    }
  }
  return single + groups.size;
}

type PeriodBean = Pick<
  DeepReadonly<IBean>,
  'frozenGroupId' | 'roastingDate' | 'buyDate' | 'openDate'
> & { readonly config: { readonly unix_timestamp: number } };

/**
 * The beans explored whose date in `field` lies in the period chosen in the
 * statistics, as the statistics count them.
 */
export function beansExploredInPeriod(
  beans: readonly PeriodBean[],
  range: IStatisticDateRange,
  field: STATISTIC_BEAN_DATE_FIELD_ENUM,
): number {
  return beansExplored(
    range.mode === 'ALL'
      ? beans
      : beans.filter((bean) =>
          isUnixInRange(resolveBeanRangeDate(bean, field), range),
        ),
  );
}

/**
 * The stored brews whose time lies in the period chosen in the statistics;
 * an entry that is no object has time 0, as the empty brew legacy code
 * builds from it.
 */
export function brewsInPeriod(
  storedBrews: readonly unknown[],
  range: IStatisticDateRange,
): number {
  if (range.mode === 'ALL') {
    return storedBrews.length;
  }
  let count = 0;
  for (const entry of storedBrews) {
    const at =
      entry !== null && typeof entry === 'object'
        ? brewTime(entry as StoredBrew)
        : 0;
    if (isUnixInRange(at, range)) {
      count++;
    }
  }
  return count;
}

export type TimeSinceUnit =
  'ONE_DAY' | 'DAYS' | 'ONE_HOUR' | 'HOURS' | 'ONE_MINUTE' | 'MINUTES';

/** The time without coffee: a number and the translation key of its unit. */
export interface TimeSince {
  readonly amount: number;
  readonly unit: TimeSinceUnit;
}

/**
 * Whole days since the last brew, or hours below a day, or minutes below an
 * hour; 0 days without a brew. Both times are unix seconds.
 */
export function timeSinceLastBrew(
  lastBrewAt: number | undefined,
  nowUnix: number,
): TimeSince {
  if (lastBrewAt === undefined) {
    return { amount: 0, unit: 'DAYS' };
  }
  const now = moment.unix(nowUnix);
  const then = moment.unix(lastBrewAt);
  const days = now.diff(then, 'days');
  if (days >= 1) {
    return { amount: days, unit: days === 1 ? 'ONE_DAY' : 'DAYS' };
  }
  const hours = now.diff(then, 'hours');
  if (hours >= 1) {
    return { amount: hours, unit: hours === 1 ? 'ONE_HOUR' : 'HOURS' };
  }
  const minutes = now.diff(then, 'minutes');
  return { amount: minutes, unit: minutes === 1 ? 'ONE_MINUTE' : 'MINUTES' };
}

/** The `config.unix_timestamp` of a stored brew, 0 when it has none. */
export function brewTime(brew: StoredBrew): number {
  const config = field(brew, 'config', { unix_timestamp: 0 }) as {
    unix_timestamp?: unknown;
  } | null;
  return (config?.unix_timestamp ?? 0) as number;
}

/**
 * The `limit` newest brews that `keep` accepts, newest first; of brews with
 * the same time the one stored first comes first, as after a stable sort.
 * One pass, without sorting all brews.
 */
export function recentBrews<B extends StoredBrew>(
  brews: readonly B[],
  keep: (brew: B) => boolean,
  limit = 10,
): B[] {
  const newest: { brew: B; at: number }[] = [];
  if (limit <= 0) {
    return [];
  }
  for (const brew of brews) {
    const at = brewTime(brew);
    if (
      (newest.length === limit && !(at > newest[limit - 1].at)) ||
      !keep(brew)
    ) {
      continue;
    }
    let index = newest.length;
    while (index > 0 && newest[index - 1].at < at) {
      index--;
    }
    newest.splice(index, 0, { brew, at });
    if (newest.length > limit) {
      newest.pop();
    }
  }
  return newest.map((entry) => entry.brew);
}

/** Whether one of the entries is current, as for the hints on the tab bar. */
export function hasActive(
  entries: readonly { readonly finished: boolean }[],
): boolean {
  return entries.some((entry) => entry.finished === false);
}
