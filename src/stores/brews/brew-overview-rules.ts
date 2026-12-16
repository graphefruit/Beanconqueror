import moment from 'moment';

import { IBean } from '../../interfaces/bean/iBean';
import { numberText } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly } from '../core/read-only';
import { field } from '../core/stored-entry-fields';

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

/**
 * Grams with up to two decimals in the format of `language`, from 1000 g on
 * in kilograms.
 */
export function formatWeight(grams: number, language: string): string {
  return grams < 1000
    ? numberText(grams, language, { max: 2 }) + ' g'
    : numberText(grams / 1000, language, { max: 2 }) + ' kg';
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

/**
 * The time without coffee: a number, shown large, and the key of the line
 * under it in the plural form of the language.
 */
export interface TimeSince {
  readonly amount: number;
  readonly key: string;
}

/**
 * Whole days since the last brew, or hours below a day, or minutes below an
 * hour; 0 days without a brew. Both times are unix seconds.
 */
export function timeSinceLastBrew(
  lastBrewAt: number | undefined,
  nowUnix: number,
  language: string,
): TimeSince {
  const since = (amount: number, unit: 'DAYS' | 'HOURS' | 'MINUTES') => ({
    amount,
    key: pluralKey(`DASHBOARD.WITHOUT_COFFEE_${unit}`, amount, language),
  });
  if (lastBrewAt === undefined) {
    return since(0, 'DAYS');
  }
  const now = moment.unix(nowUnix);
  const then = moment.unix(lastBrewAt);
  const days = now.diff(then, 'days');
  if (days >= 1) {
    return since(days, 'DAYS');
  }
  const hours = now.diff(then, 'hours');
  if (hours >= 1) {
    return since(hours, 'HOURS');
  }
  return since(now.diff(then, 'minutes'), 'MINUTES');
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
