import { IBean } from '../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../interfaces/bean/iBeanRoastInformation';
import { IConfig } from '../../interfaces/objectConfig/iObjectConfig';
import { numberText } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { frozenPortions } from './roast-rules';

/**
 * The roasts of green beans and roasting machines, as pure functions of the
 * stored beans: both count, sum and list them from one index, so a green
 * bean and the machine it was roasted on never disagree.
 */

/** A stored bean; older versions stored no roast information, or null. */
export type RoastedBean = DeepReadonly<
  {
    bean_roast_information?: Pick<
      IBeanRoastInformation,
      'bean_uuid' | 'roaster_machine' | 'green_bean_weight'
    > | null;
    config?: Pick<IConfig, 'uuid' | 'unix_timestamp'>;
  } & Partial<
    Pick<IBean, 'weight' | 'roastingDate' | 'frozenGroupId' | 'frozenId'>
  >
>;

/** One roast: a roasted bean, or the frozen portions of one bag together. */
export interface Roast<B extends RoastedBean = RoastedBean> {
  /** The beans the roast became, as the bean list shows them. */
  readonly beans: readonly B[];
  /**
   * The used-up bag left with 0 g when its roast was frozen: it goes with
   * the roast when that is deleted, but is no roast or portion of its own.
   */
  readonly rests: readonly B[];
  readonly greenBean: string;
  readonly machine: string;
  /** The roast date as stored. */
  readonly date: string;
  /** The green bean weight in g, 0 when it was not recorded. */
  readonly green: number;
  /** The roasted weight in g, 0 when it was not recorded. */
  readonly roasted: number;
}

export interface RoastIndex<B extends RoastedBean = RoastedBean> {
  /** The roasts of each green bean, newest first. */
  readonly byGreenBean: ReadonlyMap<string, readonly Roast<B>[]>;
  /** The roasts on each machine, newest first. */
  readonly byMachine: ReadonlyMap<string, readonly Roast<B>[]>;
}

type Building<B extends RoastedBean> = {
  -readonly [K in keyof Roast<B>]: Roast<B>[K] extends readonly (infer E)[]
    ? E[]
    : Roast<B>[K];
} & { readonly time: number };

const grams = (value: number | undefined): number =>
  value !== undefined && value > 0 ? value : 0;

function newRoast<B extends RoastedBean>(bean: B): Building<B> {
  const roast = bean.bean_roast_information;
  return {
    beans: [bean],
    rests: [],
    greenBean: roast?.bean_uuid ?? '',
    machine: roast?.roaster_machine ?? '',
    date: bean.roastingDate ?? '',
    green: grams(roast?.green_bean_weight),
    roasted: grams(bean.weight),
    // Stored in several formats over the versions, so compared as times.
    time: Date.parse(bean.roastingDate ?? '') || 0,
  };
}

/**
 * The roasts in `beans` by green bean and by machine: the frozen portions
 * of a bag are one roast with the sum of their weights. A bag frozen when
 * used up without brews stays with 0 g and no group; it belongs to the
 * frozen roast of its green bean from the same date.
 */
export function roastIndex<B extends RoastedBean>(
  beans: readonly B[],
): RoastIndex<B> {
  const roasts: Building<B>[] = [];
  const byGroup = new Map<string, Building<B>>();
  const empty: B[] = [];
  for (const bean of beans.filter(isRoasted)) {
    const group = bean.frozenGroupId;
    const known = group ? byGroup.get(group) : undefined;
    if (known) {
      known.beans.push(bean);
      known.green += grams(bean.bean_roast_information?.green_bean_weight);
      known.roasted += grams(bean.weight);
    } else if (group || !isEmpty(bean)) {
      const added = newRoast(bean);
      roasts.push(added);
      if (group) {
        byGroup.set(group, added);
      }
    } else {
      empty.push(bean);
    }
  }
  roasts.push(...withRests(empty, [...byGroup.values()]));
  roasts.sort(
    (a, b) =>
      b.time - a.time ||
      (b.beans[0].config?.unix_timestamp ?? 0) -
        (a.beans[0].config?.unix_timestamp ?? 0),
  );
  return {
    byGreenBean: groupedBy(roasts, (roast) => roast.greenBean),
    byMachine: groupedBy(roasts, (roast) => roast.machine),
  };
}

function isRoasted(bean: RoastedBean): boolean {
  const roast = bean.bean_roast_information;
  return !!(roast?.bean_uuid || roast?.roaster_machine);
}

function isEmpty(bean: RoastedBean): boolean {
  return (
    !grams(bean.bean_roast_information?.green_bean_weight) &&
    !grams(bean.weight)
  );
}

/**
 * Adds each empty bean to the frozen roast of its green bean and date as
 * its rest; the roasts of those without one.
 */
function withRests<B extends RoastedBean>(
  empty: readonly B[],
  frozen: readonly Building<B>[],
): Building<B>[] {
  const key = (greenBean: string, date: string) => `${greenBean}\n${date}`;
  const frozenOn = new Map(
    frozen.map((roast) => [key(roast.greenBean, roast.date), roast]),
  );
  const roasts: Building<B>[] = [];
  for (const bean of empty) {
    const roast = newRoast(bean);
    const host = roast.greenBean
      ? frozenOn.get(key(roast.greenBean, roast.date))
      : undefined;
    if (host) {
      host.rests.push(bean);
    } else {
      roasts.push(roast);
    }
  }
  return roasts;
}

function groupedBy<R>(
  roasts: readonly R[],
  key: (roast: R) => string,
): Map<string, R[]> {
  const grouped = new Map<string, R[]>();
  for (const roast of roasts) {
    const uuid = key(roast);
    const known = grouped.get(uuid);
    if (known) {
      known.push(roast);
    } else if (uuid) {
      grouped.set(uuid, [roast]);
    }
  }
  return grouped;
}

export interface RoastStats {
  /** The roasts; the frozen portions of a bag count once. */
  readonly count: number;
  /** The summed green bean weight in g. */
  readonly green: number;
  /** The roasts counted without a green bean weight, which add nothing. */
  readonly withoutGreen: number;
  /** The date of the newest roast as stored; null before the first. */
  readonly last: string | null;
}

/** The numbers of the roasts of one green bean or machine, newest first. */
export function roastStats(roasts: readonly Roast[]): RoastStats {
  return {
    count: roasts.length,
    green: roasts.reduce((sum, roast) => sum + roast.green, 0),
    withoutGreen: roasts.filter((roast) => !roast.green).length,
    last: roasts[0]?.date ?? null,
  };
}

/** A line of the roast history. */
export interface RoastRow<B extends RoastedBean = RoastedBean> {
  readonly date: string;
  /** In g; null when not recorded. */
  readonly green: number | null;
  /** In g; null when not recorded. */
  readonly roasted: number | null;
  /** The weight lost in roasting, in percent; null unless both are known. */
  readonly loss: number | null;
  readonly greenBean: string;
  readonly machine: string;
  /** The frozen portions of the roast, without the bag left open; 1 for a roast not frozen. */
  readonly portions: number;
  /** The bean a tap opens: the first portion, else the roasted bean. */
  readonly bean: B;
}

/** The history of a green bean or machine: at most `max` rows, newest first, and how many there are. */
export function roastHistory<B extends RoastedBean>(
  roasts: readonly Roast<B>[],
  max = 5,
): { readonly rows: RoastRow<B>[]; readonly total: number } {
  return {
    rows: roasts.slice(0, max).map((roast) => {
      const portions = frozenPortions(roast.beans);
      return {
        date: roast.date,
        green: roast.green || null,
        roasted: roast.roasted || null,
        loss:
          roast.green && roast.roasted && roast.roasted < roast.green
            ? ((roast.green - roast.roasted) / roast.green) * 100
            : null,
        greenBean: roast.greenBean,
        machine: roast.machine,
        portions: Math.max(portions.length, 1),
        bean: portions[0] ?? roast.beans[0],
      };
    }),
    total: roasts.length,
  };
}

/**
 * The roast `bean` was frozen from, with its other portions; none for a bean
 * roasted in one piece, whose roast is itself.
 */
export function portionRoastOf<B extends RoastedBean>(
  index: RoastIndex<B>,
  bean: B,
): Roast<B> | undefined {
  const uuid = bean.config?.uuid;
  const roasts =
    index.byGreenBean.get(bean.bean_roast_information?.bean_uuid ?? '') ?? [];
  const roast = roasts.find((one) =>
    one.beans.some((portion) => portion.config?.uuid === uuid),
  );
  return roast && roast.beans.length > 1 ? roast : undefined;
}

/** "250 g → 212 g" in the format of `language`, "? g" for a weight not recorded. */
export function roastAmountText(
  row: Pick<RoastRow, 'green' | 'roasted'>,
  language: string,
): string {
  const text = (value: number | null) =>
    `${value === null ? '?' : numberText(value, language, { max: 0 })}\u00a0g`;
  return `${text(row.green)} → ${text(row.roasted)}`;
}

/** The rows of a month, and its first day in unix seconds; null for rows without a date that can be read. */
export interface RoastMonth<R> {
  readonly at: number | null;
  readonly rows: R[];
}

/**
 * Rows by the month of their date in the time zone of the device, in the
 * order given; rows without a date that can be read share the last group.
 */
export function roastMonths<R extends { readonly date: string }>(
  rows: readonly R[],
): RoastMonth<R>[] {
  const months = new Map<number | null, R[]>();
  for (const row of rows) {
    const time = Date.parse(row.date);
    const day = new Date(time);
    const at = Number.isNaN(time)
      ? null
      : new Date(day.getFullYear(), day.getMonth(), 1).getTime() / 1000;
    const known = months.get(at);
    if (known) {
      known.push(row);
    } else {
      months.set(at, [row]);
    }
  }
  const dated = [...months].filter(([at]) => at !== null);
  const undated = months.get(null);
  return [
    ...dated.map(([at, monthRows]) => ({ at, rows: monthRows })),
    ...(undated ? [{ at: null, rows: undated }] : []),
  ];
}
