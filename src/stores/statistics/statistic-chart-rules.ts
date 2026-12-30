import { IStatisticDateRange } from '../../services/statistic/statistic-date-range';
import { isActiveBean } from '../beans/bean-list-rules';
import { countValues } from '../core/count-values';
import { pluralKey } from '../core/plural-key';
import { TranslatedText } from '../delete-rules';

/** A bar or a column of a chart, and a row of its table. */
export interface ChartRow {
  readonly label: string;
  readonly value: number;
}

/** What a chart of categories counts; it names the sentence and the rest line. */
export type CategoryKind =
  'country' | 'processing' | 'roaster' | 'rating' | 'preparation' | 'mill';

const SAY: Readonly<Record<CategoryKind, string>> = {
  country: 'STATISTIC_SAY_COUNTRY',
  processing: 'STATISTIC_SAY_PROCESSING',
  roaster: 'STATISTIC_SAY_ROASTER',
  rating: 'STATISTIC_SAY_RATING',
  preparation: 'STATISTIC_SAY_PREPARATION',
  mill: 'STATISTIC_SAY_MILL',
};

const REST: Readonly<Record<CategoryKind, string>> = {
  country: 'STATISTIC_REST_COUNTRY',
  processing: 'STATISTIC_REST_PROCESSING',
  roaster: 'STATISTIC_REST_ROASTER',
  rating: 'STATISTIC_REST_RATING',
  preparation: 'STATISTIC_REST_PREPARATION',
  mill: 'STATISTIC_REST_MILL',
};

const EMPTY: TranslatedText = { key: 'STATISTIC_SAY_EMPTY', params: {} };

/**
 * Whether a rating of a scale up to `max` stands as a star and its number;
 * above 5 it stands as points ("8.5/10"), as stars do not work there.
 */
export function ratingHasStar(max: number): boolean {
  return max <= 5;
}

/**
 * How many of `items` have each value, an item once per value; the most
 * first, of equal counts the one seen first. Blank values are left out;
 * `without` counts the items that have none but blank ones.
 */
export function countByValue<T>(
  items: readonly T[],
  valuesOf: (item: T) => readonly (string | null | undefined)[],
): { rows: ChartRow[]; without: number } {
  const { counts, without } = countValues(items, valuesOf);
  return {
    rows: byValue([...counts].map(([label, value]) => ({ label, value }))),
    without,
  };
}

/** The rows, the largest value first; equal values keep their order. */
export function byValue(rows: readonly ChartRow[]): ChartRow[] {
  return [...rows].sort((a, b) => b.value - a.value);
}

export interface TopRows {
  readonly top: readonly ChartRow[];
  /** The rows beyond the top, as one line: how many and their sum. */
  readonly rest: { readonly count: number; readonly sum: number } | undefined;
  readonly max: number;
}

/**
 * The length of a bar or the height of a column in percent of `max`; a value
 * over 0 at least 2, so it shows.
 */
export function barLength(value: number, max: number): number {
  return value > 0 && max > 0
    ? Math.max(2, Math.round((value / max) * 100))
    : 0;
}

/** The first `count` rows as bars and the rest as one line. */
export function topRows(rows: readonly ChartRow[], count = 5): TopRows {
  const top = rows.slice(0, count);
  const rest = rows.slice(count);
  return {
    top,
    rest:
      rest.length === 0
        ? undefined
        : {
            count: rest.length,
            sum: rest.reduce((sum, row) => sum + row.value, 0),
          },
    max: rows.reduce((max, row) => Math.max(max, row.value), 0),
  };
}

/**
 * "3 more countries, 6 beans together"; `total` says the sum with its unit.
 * Ratings add up to nothing, so their line names only the countries.
 */
export function restLine(
  kind: CategoryKind,
  rest: { readonly count: number; readonly sum?: number },
  total: TranslatedText | undefined,
  language: string,
): TranslatedText {
  return {
    key: pluralKey(REST[kind], rest.count, language),
    params:
      kind === 'rating' ? { count: rest.count } : { count: rest.count, total },
  };
}

/**
 * The sentence above a chart of categories, its text alternative: "41 beans
 * from 8 countries, most from Ethiopia (11)."; of several with the largest
 * value none is named. `rows` come the largest first; `total` says what they
 * count, `max` is the highest rating there is.
 */
export function chartSummary(
  rows: readonly ChartRow[],
  kind: CategoryKind,
  total: TranslatedText | undefined,
  language: string,
  max?: number,
): TranslatedText {
  if (rows.length === 0) {
    return EMPTY;
  }
  const tie = rows.length > 1 && rows[1].value === rows[0].value;
  const say =
    kind === 'rating' && max !== undefined && !ratingHasStar(max)
      ? `${SAY[kind]}_POINTS`
      : SAY[kind];
  return {
    key: tie ? `${say}_TIE` : pluralKey(say, rows.length, language),
    params: {
      total,
      count: rows.length,
      top: rows[0].label,
      value: rows[0].value,
      ...(kind === 'rating' ? { max } : {}),
    },
  };
}

/**
 * The sentence above a chart over time: the total, the highest and the last
 * value as `amount` says them; the last only once when it is the highest,
 * and "so far" when its month or day is still `running`. `points` are in
 * time order, labelled as the sentence says them; it counts those with a
 * value, so of one among empty ones it says that it has all.
 */
export function seriesSummary(
  points: readonly ChartRow[],
  unit: 'month' | 'day',
  total: TranslatedText,
  amount: (value: number) => TranslatedText | number,
  language: string,
  running = false,
): TranslatedText {
  const count = points.filter((point) => point.value > 0).length;
  if (count === 0) {
    return EMPTY;
  }
  const top = points.reduce((best, point) =>
    point.value > best.value ? point : best,
  );
  const last = points[points.length - 1];
  const prefix =
    unit === 'month' ? 'STATISTIC_SAY_MONTHS' : 'STATISTIC_SAY_DAYS';
  const said = {
    total,
    count,
    top: top.label,
    value: amount(top.value),
  };
  if (count > 1 && top === last) {
    return { key: `${prefix}_LAST`, params: said };
  }
  return {
    key:
      running && count > 1
        ? `${prefix}_NOW`
        : pluralKey(prefix, count, language),
    params: { ...said, last: last.label, lastValue: amount(last.value) },
  };
}

/**
 * The sentence above the small series of the grinders or methods, over
 * time: how many (`total`) and which one had the most brews in which month,
 * the first of equal ones.
 */
export function historySummary(
  series: readonly { label: string; values: readonly number[] }[],
  months: readonly string[],
  total: TranslatedText,
  language: string,
): TranslatedText {
  let top: { label: string; month: number; value: number } | undefined;
  for (const one of series) {
    one.values.forEach((value, month) => {
      if (value > (top?.value ?? 0)) {
        top = { label: one.label, month, value };
      }
    });
  }
  if (!top) {
    return EMPTY;
  }
  return {
    key: pluralKey('STATISTIC_SAY_HISTORY', series.length, language),
    params: {
      total,
      count: series.length,
      top: top.label,
      month: months[top.month],
      value: top.value,
    },
  };
}

/**
 * How a chart is drawn at normal and at large text: about so many characters
 * of its labels fit across it (at 320 pt and at twice the text size), and one
 * line of a value takes so many percent of the height of its columns.
 */
export interface ChartScale {
  readonly chars: number;
  readonly line: number;
}

export const CHART_SCALES = {
  normal: { chars: 28, line: 20 },
  large: { chars: 14, line: 32 },
  /** The small series of each grinder or method, 48 high. */
  smallNormal: { chars: 28, line: 46 },
  smallLarge: { chars: 14, line: 88 },
} as const satisfies Record<string, ChartScale>;

/** Where the value of a column stands. */
export interface MarkPlace {
  /** Height in percent the value stands on, above the columns it reaches over. */
  readonly at: number;
  /** Against its column: from its start, centred, or up to its end. */
  readonly align: 'start' | 'center' | 'end';
  /** One line higher, above the value before it, which it would run into. */
  readonly raised: boolean;
}

/** Whether a label of `length` characters from column `index` on stays in the chart. */
export function labelFits(
  index: number,
  length: number,
  count: number,
  scale: ChartScale,
): boolean {
  return index + (length * count) / scale.chars <= count;
}

/**
 * Where the value of each `marked` column of `heights` stands: above the
 * columns its `length` characters reach over, so it never runs into a bar;
 * centred on its column, or towards it from the edge it would cross; and one
 * line above the value before it where both would meet.
 */
export function markPlaces(
  heights: readonly number[],
  marked: readonly { readonly index: number; readonly length: number }[],
  scale: ChartScale,
): (MarkPlace | undefined)[] {
  const count = heights.length;
  const gap = count / scale.chars;
  const result: (MarkPlace | undefined)[] = heights.map(() => undefined);
  let before: { readonly to: number; readonly at: number } | undefined;
  for (const { index, length } of [...marked].sort(
    (one, other) => one.index - other.index,
  )) {
    const width = (length * count) / scale.chars;
    let from = index + (1 - width) / 2;
    let align: MarkPlace['align'] = 'center';
    if (index === 0 || from < 0) {
      [from, align] = [index, 'start'];
    } else if (index === count - 1 || from + width > count) {
      [from, align] = [index + 1 - width, 'end'];
    }
    const to = from + width;
    let at = Math.max(
      ...heights.slice(Math.max(0, Math.floor(from)), Math.ceil(to)),
    );
    const raised =
      before !== undefined &&
      from < before.to + gap &&
      Math.abs(at - before.at) < scale.line;
    if (before && raised) {
      at = Math.max(at, before.at);
    }
    result[index] = { at, align, raised };
    before = { to, at };
  }
  return result;
}

/**
 * The sentence above the brews per day of one month, `values` its days up to
 * today: "November 2026, the last full month: on average 2.8 brews a day, at
 * most 5." `when` says whether it is the last full month or still running.
 */
export function monthDaysSummary(
  values: readonly number[],
  month: string,
  when: 'last' | 'running' | 'other',
): TranslatedText {
  const max = Math.max(0, ...values);
  if (max === 0) {
    return EMPTY;
  }
  const sum = values.reduce((all, value) => all + value, 0);
  return {
    key: {
      last: 'STATISTIC_SAY_DAY_MEAN_LAST',
      running: 'STATISTIC_SAY_DAY_MEAN_NOW',
      other: 'STATISTIC_SAY_DAY_MEAN',
    }[when],
    params: { month, mean: Math.round((sum / values.length) * 10) / 10, max },
  };
}

const MS_PER_DAY = 86_400_000;

function startOfLocalDay(unixSeconds: number): Date {
  const date = new Date(unixSeconds * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function calendarDaysBetween(start: Date, end: Date): number {
  const startUtc = Date.UTC(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
  );
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / MS_PER_DAY);
}

/** The year all `times` lie in, to name it once; undefined across years. */
export function oneYear(times: readonly number[]): string | undefined {
  let year: number | undefined;
  for (const time of times) {
    const current = new Date(time * 1000).getFullYear();
    if (year === undefined) {
      year = current;
    } else if (year !== current) {
      return undefined;
    }
  }
  return year === undefined ? undefined : String(year);
}

/** A day with brews: its time and how many. */
export interface DayCount {
  readonly at: number;
  readonly count: number;
}

/** A row of the table of the brews per day: a day, or a month with its mean per day. */
export interface DayTableRow {
  readonly at: number;
  readonly unit: 'day' | 'month';
  readonly sum: number;
  /** Of a month: the brews per day of its days in the period. */
  readonly mean?: number;
}

/** From this many days on the table sums up the months. */
export const DAYS_BY_MONTH = 62;

/**
 * The table of the brews per day: the days with brews, or from 62 days of
 * period on one row per month, those without brews with 0, with the sum and
 * the mean per day of its days in the period. The period ends today at the latest; all time
 * starts with the first day with brews. `days` come in time order.
 */
export function perDayTable(
  days: readonly DayCount[],
  range: IStatisticDateRange,
  now: number,
): DayTableRow[] {
  if (days.length === 0) {
    return [];
  }
  const start = startOfLocalDay(range.start ?? days[0].at);
  const last = days[days.length - 1].at;
  const end = startOfLocalDay(
    Math.min(range.end ?? Infinity, Math.max(now, last)),
  );
  if (calendarDaysBetween(start, end) + 1 < DAYS_BY_MONTH) {
    return days.map((day) => ({ at: day.at, unit: 'day', sum: day.count }));
  }
  const sums = new Map<number, number>();
  for (const day of days) {
    const date = new Date(day.at * 1000);
    const monthUnix = Math.floor(
      new Date(date.getFullYear(), date.getMonth(), 1).getTime() / 1000,
    );
    sums.set(monthUnix, (sums.get(monthUnix) ?? 0) + day.count);
  }
  const rows: DayTableRow[] = [];
  let year = start.getFullYear();
  let month = start.getMonth();
  const endYear = end.getFullYear();
  const endMonth = end.getMonth();
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const monthStart = new Date(year, month, 1);
    const monthUnix = Math.floor(monthStart.getTime() / 1000);
    const monthEnd = new Date(year, month + 1, 0);
    const first = monthStart.getTime() > start.getTime() ? monthStart : start;
    const lastDay = monthEnd.getTime() < end.getTime() ? monthEnd : end;
    const count = Math.max(1, calendarDaysBetween(first, lastDay) + 1);
    const sum = sums.get(monthUnix) ?? 0;
    rows.push({ at: monthUnix, unit: 'month', sum, mean: sum / count });
    month++;
    if (month === 12) {
      month = 0;
      year++;
    }
  }
  return rows;
}

/** What the average rating per country reads of a bean. */
export interface RatedBean {
  readonly config: { readonly uuid: string };
  readonly rating: number;
  readonly bean_information?: readonly {
    readonly country?: string | null;
  }[];
}

/**
 * The average rating of the beans of each country, the best first: a bean
 * by its own rating, without one by its rated brews (`ratio` brings them to
 * the scale of the beans). Countries without any rating are left out.
 */
export function ratingsByCountry(
  beans: readonly RatedBean[],
  brewRatings: ReadonlyMap<
    string,
    { readonly sum: number; readonly count: number }
  >,
  ratio: number,
): ChartRow[] {
  const ratings = new Map<string, number[]>();
  for (const bean of beans) {
    let rating: number | undefined;
    if (bean.rating > 0) {
      rating = bean.rating;
    } else {
      const rated = brewRatings.get(bean.config.uuid);
      rating = rated ? (rated.sum / rated.count) * ratio : undefined;
    }
    const countries = new Set(
      (bean.bean_information ?? []).map((info) => info.country),
    );
    for (const country of countries) {
      if (!country || country.trim() === '') {
        continue;
      }
      const list = ratings.get(country) ?? [];
      if (rating !== undefined) {
        list.push(rating);
      }
      ratings.set(country, list);
    }
  }
  const rows: ChartRow[] = [];
  for (const [label, list] of ratings) {
    if (list.length > 0) {
      // Rounded only when shown, so it is not rounded twice.
      rows.push({
        label,
        value: list.reduce((sum, r) => sum + r, 0) / list.length,
      });
    }
  }
  return byValue(rows);
}

/** What the stock reads of a bean. */
export interface StockBean {
  readonly config: { readonly uuid: string };
  readonly weight: number;
  readonly finished: boolean;
  readonly frozenDate: string;
  readonly unfrozenDate: string;
}

/** The first of each frozen group: a bag frozen in portions is still one bean. */
export function portionsAsOne<T extends { readonly frozenGroupId?: string }>(
  beans: readonly T[],
): T[] {
  const groups = new Set<string>();
  return beans.filter(({ frozenGroupId }) => {
    if (!frozenGroupId) {
      return true;
    }
    const isFirst = !groups.has(frozenGroupId);
    groups.add(frozenGroupId);
    return isFirst;
  });
}

/**
 * The available beans (not archived, not frozen) and the grams left of them:
 * of each bag its weight less what its brews used, never below nothing; a
 * bag without a weight adds nothing.
 */
export function beanStock(
  beans: readonly StockBean[],
  usage: ReadonlyMap<string, { readonly grams: number }>,
): { beans: number; grams: number } {
  let count = 0;
  let grams = 0;
  for (const bean of beans) {
    if (!isActiveBean(bean)) {
      continue;
    }
    count++;
    if (bean.weight > 0) {
      grams += Math.max(
        0,
        bean.weight - (usage.get(bean.config.uuid)?.grams ?? 0),
      );
    }
  }
  return { beans: count, grams };
}
