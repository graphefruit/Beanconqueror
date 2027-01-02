import moment from 'moment';

import { IBean } from '../../interfaces/bean/iBean';
import { beanRemaining } from '../beans/bean-card-rules';
import { isActiveBean } from '../beans/bean-list-rules';
import { isFrozen } from '../beans/bean-rules';
import type { BeanUsage } from '../beans/bean-usage.store';
import { orderedPacks } from '../beans/pack-card-rules';
import type { PackGroups } from '../beans/pack-group-rules';
import { beanUuidsOfBrew } from '../brews/brew-bean-rules';
import { brewTime, StoredBrew } from '../brews/brew-overview-rules';
import { languageTag } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { timeText } from '../core/value-text';
import { lastUsedText } from '../mills/mill-card-rules';
import {
  DateFormats,
  formatOfYear,
  spokenFormats,
} from '../preparations/preparation-card-rules';

/** Rules of the Home tab, as pure functions of store data. */

/**
 * The blocks of Home in the order of the app. They are kept with the cards
 * of the statistics (`statistics.cards`), which every device syncs; the ids
 * are never renamed.
 */
export const HOME_CARDS = [
  'home.recap',
  'home.repeat',
  'home.last',
  'home.low',
  'home.stats',
] as const;

export type HomeCardId = (typeof HOME_CARDS)[number];

/** At most this many rows of "Repeat" and cards of "Last brews" show on Home. */
export const HOME_ROWS = 3;
/** At most this many beans of "Almost empty" show on Home. */
export const HOME_LOW_BEANS = 2;

type HomeBean = Pick<
  DeepReadonly<IBean>,
  'name' | 'finished' | 'frozenDate' | 'unfrozenDate'
>;

/** A row of "Repeat": the newest brew of a method, and its beans to choose anew. */
export interface RepeatRow {
  readonly brew: StoredBrew;
  /** The names of its beans that are archived. */
  readonly archived: readonly string[];
  /** The names of its beans that are frozen, where the settings freeze beans. */
  readonly frozen: readonly string[];
}

/**
 * The rows of "Repeat": of each method that is not archived its newest brew,
 * the method brewed with last first. A bean of the brew that is archived, or
 * frozen where the settings freeze beans, is named, as the form leaves it
 * out and asks for an open one; a bean that is gone is not.
 */
export function repeatRows(
  newestByMethod: ReadonlyMap<string, StoredBrew>,
  openMethods: ReadonlySet<string>,
  beans: ReadonlyMap<string, HomeBean>,
  freezing: boolean,
): RepeatRow[] {
  const rows: RepeatRow[] = [];
  for (const [method, brew] of newestByMethod) {
    if (!openMethods.has(method)) {
      continue;
    }
    const archived: string[] = [];
    const frozen: string[] = [];
    for (const uuid of beanUuidsOfBrew(brew)) {
      const bean = beans.get(uuid);
      if (bean?.finished) {
        archived.push(bean.name);
      } else if (bean && freezing && isFrozen(bean)) {
        frozen.push(bean.name);
      }
    }
    rows.push({ brew, archived, frozen });
  }
  return rows.sort((a, b) => brewTime(b.brew) - brewTime(a.brew));
}

type LowBean = HomeBean &
  Pick<DeepReadonly<IBean>, 'weight'> & {
    readonly config: { readonly uuid: string };
  };

/**
 * The open beans with a quarter of their bag or less left, the least grams
 * first as the bean list sorts by the weight left; of equal rests by name.
 * Frozen beans and beans without a weight are not among them. Of the bags of
 * one coffee (`groups`) only the one to brew with first is, and only once
 * all in stock are that low: one without a weight may still be full.
 */
export function almostEmptyBeans<B extends LowBean>(
  beans: readonly B[],
  usageOf: (uuid: string) => BeanUsage,
  groups: PackGroups<LowBean>,
): B[] {
  const isLow = (bean: LowBean) =>
    beanRemaining(bean, usageOf(bean.config.uuid)).low;
  const covered = new Set<string>();
  for (const bags of groups.values()) {
    const packs = orderedPacks(bags.flat().filter(isActiveBean), usageOf);
    for (const { config } of packs.every(isLow) ? packs.slice(1) : packs) {
      covered.add(config.uuid);
    }
  }
  const low: { bean: B; grams: number }[] = [];
  for (const bean of beans) {
    if (!isActiveBean(bean) || covered.has(bean.config.uuid)) {
      continue;
    }
    const rest = beanRemaining(bean, usageOf(bean.config.uuid));
    if (rest.level !== undefined && rest.low) {
      low.push({ bean, grams: rest.grams });
    }
  }
  return low
    .sort((a, b) => a.grams - b.grams || a.bean.name.localeCompare(b.bean.name))
    .map((entry) => entry.bean);
}

/** The stock of the statistics card of Home. */
export interface HomeStock {
  /** The open beans, neither archived nor frozen. */
  readonly beans: number;
  /** Grams left of them. */
  readonly grams: number;
  /** Grams left of the frozen beans that are not archived. */
  readonly frozenGrams: number;
}

/**
 * The open beans and the grams left of them, as the statistics count them,
 * and apart the grams left of the frozen ones: of each bag its weight less
 * what its brews used, never below nothing; a bag without a weight adds
 * nothing.
 */
export function homeStock(
  beans: readonly LowBean[],
  usage: ReadonlyMap<string, { readonly grams: number }>,
): HomeStock {
  let open = 0;
  let grams = 0;
  let frozenGrams = 0;
  for (const bean of beans) {
    const frozen = !bean.finished && isFrozen(bean);
    if (!frozen && !isActiveBean(bean)) {
      continue;
    }
    const left =
      bean.weight > 0
        ? Math.max(0, bean.weight - (usage.get(bean.config.uuid)?.grams ?? 0))
        : 0;
    if (frozen) {
      frozenGrams += left;
    } else {
      open++;
      grams += left;
    }
  }
  return { beans: open, grams, frozenGrams };
}

/** The time since the last coffee in its largest whole unit. */
export interface SinceLast {
  readonly amount: number;
  readonly unit: 'minute' | 'hour' | 'day';
}

/**
 * Whole calendar days since the last brew, or hours below a day, or minutes
 * below an hour; nothing without a brew. A brew dated ahead counts as now.
 * Both times are unix seconds.
 */
export function sinceLast(
  lastBrewAt: number | undefined,
  nowUnix: number,
): SinceLast | undefined {
  if (lastBrewAt === undefined) {
    return undefined;
  }
  const now = moment.unix(nowUnix);
  const then = moment.unix(Math.min(lastBrewAt, nowUnix));
  for (const unit of ['day', 'hour'] as const) {
    const amount = now.diff(then, unit);
    if (amount >= 1) {
      return { amount, unit };
    }
  }
  return { amount: now.diff(then, 'minute'), unit: 'minute' };
}

/** "vor 1 Std.", said "vor 1 Stunde", in the app language. */
export function sinceText(
  since: SinceLast,
  language: string,
): { readonly shown: string; readonly said: string } {
  const format = (style: 'short' | 'long') =>
    new Intl.RelativeTimeFormat(languageTag(language), {
      numeric: 'always',
      style,
    }).format(-since.amount, since.unit);
  return { shown: format('short'), said: format('long') };
}

/**
 * When the brew of a row of "Repeat" was made: "Today 08:14", "Yesterday
 * 08:14" or the short day ("13 Dec 09:30"), the year only outside the year
 * of `now`; said with the month written out.
 */
export function repeatWhen(
  at: number,
  formats: DateFormats,
  t: (key: string) => string,
  language: string,
  now: moment.Moment,
): { readonly shown: string; readonly said: string } {
  const time = timeText(at, language);
  const day = (shown: DateFormats) =>
    lastUsedText(at, formatOfYear(at, shown, now), t, now) ?? '';
  return {
    shown: `${day(formats)} ${time}`,
    said: `${day(spokenFormats(formats))} ${time}`,
  };
}

/** What a new brew still needs, in the order the app sets it up. */
export type SetupStep = 'bean' | 'preparation' | 'mill';

/** What each of them adds, by the key of its text. */
export const SETUP_NAMES: Readonly<Record<SetupStep, string>> = {
  bean: 'HOME_STEP_BEAN',
  preparation: 'HOME_STEP_PREPARATION',
  mill: 'HOME_STEP_MILL',
};

/** The steps without an entry that is not archived, in their order. */
export function missingSetup(has: Readonly<Record<SetupStep, boolean>>) {
  return (['bean', 'preparation', 'mill'] as const).filter(
    (step) => !has[step],
  );
}
