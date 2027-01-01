import moment from 'moment';

import { IStatisticDateRange } from '../../services/statistic/statistic-date-range';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import { costValue, monthText } from '../../stores/core/value-text';
import { TranslatedText } from '../../stores/delete-rules';
import { StatisticPageId } from '../../stores/statistics/statistic-card-rules';
import {
  barLength,
  CategoryKind,
  CHART_SCALES,
  ChartRow,
  ChartScale,
  chartSummary,
  DayCount,
  historySummary,
  labelFits,
  MarkPlace,
  markPlaces,
  monthDaysSummary,
  oneYear,
  perDayTable,
  ratingHasStar,
  restLine,
  seriesSummary,
  topRows,
} from '../../stores/statistics/statistic-chart-rules';
import {
  BarsData,
  ChartCardId,
  ChartData,
  ColumnsData,
  GeneralCardId,
  HistoryData,
  SeriesQuantity,
} from '../../stores/statistics/statistic.store';

/** What the views need to put the statistics into words. */
export interface StatisticTexts {
  readonly language: string;
  readonly dateFormat: string;
  translate(key: string, params?: Record<string, unknown>): string;
}

/** A value as shown, and in words for screen readers where they differ. */
export interface Said {
  readonly shown: string;
  readonly said?: string;
}

export interface BarView {
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  readonly star: boolean;
  /** Said after the label: ", 11 beans". */
  readonly say: string;
  /** Length of the bar in percent. */
  readonly width: number;
}

export interface ColumnView {
  /** Height in percent of the highest column. */
  readonly height: number;
  /** The value on the column: only the highest and the last. */
  readonly mark?: ColumnMark;
}

/** A value on a column and where it stands, at normal and at large text. */
export interface ColumnMark {
  readonly text: string;
  readonly normal: MarkPlace;
  readonly large: MarkPlace;
}

export interface SeriesView {
  readonly name: string;
  readonly say: string;
  readonly columns: readonly ColumnView[];
}

export interface TableView {
  readonly head: readonly string[];
  readonly rows: readonly {
    readonly label: string;
    readonly cells: readonly Said[];
  }[];
}

/** A label below the columns; a spare one is left out at large text. */
export interface AxisLabel {
  readonly text: string;
  readonly spare: boolean;
  /** Of the last column: it ends with the chart, instead of starting at its column. */
  readonly isEnd?: boolean;
}

/** A chart card: title, sentence, picture and table, all as text. */
export interface CardView<Id extends string = ChartCardId> {
  readonly id: Id;
  readonly title: string;
  readonly say: string;
  readonly bars?: { readonly rows: readonly BarView[]; readonly rest?: string };
  readonly columns?: readonly ColumnView[];
  /** So many columns that they stand without gaps, to fit the card. */
  readonly dense?: boolean;
  readonly series?: readonly SeriesView[];
  /** Labels below the columns, the others left empty. */
  readonly axis?: readonly AxisLabel[];
  readonly table?: TableView;
  /** "all 8 countries", after "As a table". */
  readonly tableMore?: string;
}

/** A number of the page General. */
export interface ValueView extends Said {
  readonly id: GeneralCardId;
  readonly label: string;
}

/** The title of each card by its id; the app names of the former charts. */
export const CARD_TITLES: Readonly<
  Record<ChartCardId | GeneralCardId, string>
> = {
  'general.mills': 'NAV_MILL',
  'general.preparations': 'PAGE_STATISTICS_DIFFERENT_PREPARATION_METHOD',
  'general.ground': 'PAGE_STATISTICS_TOTAL_GROUND_BEANS',
  'general.money': 'PAGE_STATISTICS_MONEY_SPENT_FOR_COFFEE',
  'general.cups': 'PAGE_STATISTICS_DRUNKEN_BREWS',
  'general.quantity': 'PAGE_STATISTICS_DRUNKEN_QUANTITY',
  'general.time': 'PAGE_STATISTICS_BREW_TIME',
  'general.photos': 'PAGE_STATISTICS_PHOTOS_TAKEN',
  'brews.total': 'PAGE_STATISTICS_BREW_PROCESSES',
  'brews.perDay': 'PAGE_STATISTICS_BREW_PER_DAYPROCESSES',
  'brews.quantity': 'PAGE_STATISTICS_DRUNKEN_QUANTITY',
  'beans.country': 'STATISTICS_BEANS_BY_COUNTRY',
  'beans.processing': 'STATISTICS_BEANS_BY_PROCESSING',
  'beans.roaster': 'STATISTICS_BEANS_BY_ROASTER',
  'beans.ratingByCountry': 'STATISTICS_BEANS_AVG_RATING_BY_COUNTRY',
  'preps.usage': 'STATISTICS_PREPARATION_USAGES',
  'preps.timeline': 'STATISTICS_PREPARATION_TIMELINE_USAGES',
  'mills.ground': 'PAGE_STATISTICS_BEAN_WEIGHT_USED',
  'mills.timeline': 'STATISTICS_GRINDER_TIMELINE_USAGES',
};

/** The name of each page, the app names of the former tabs. */
export const PAGE_TITLES: Readonly<Record<StatisticPageId, string>> = {
  general: 'STATISTIC_TAB_GENERAL',
  brews: 'STATISTIC_TAB_BREWS',
  beans: 'STATISTIC_TAB_BEANS',
  preps: 'STATISTIC_TAB_PREPARATIONS',
  mills: 'STATISTIC_TAB_GRINDERS',
};

export type Quantity =
  | 'BREWS'
  | 'BEANS'
  | 'ACTIVE_BEANS'
  | 'LITRES'
  | 'GRAMS'
  | 'KILOGRAMS'
  | 'KEY_FIGURES'
  | 'PREPARATIONS'
  | 'MILLS'
  | 'HOURS'
  | 'MINUTES';

const QUANTITY_KEYS: Readonly<Record<Quantity, string>> = {
  BREWS: 'STATISTIC_QTY_BREWS',
  BEANS: 'STATISTIC_QTY_BEANS',
  ACTIVE_BEANS: 'STATISTIC_QTY_ACTIVE_BEANS',
  LITRES: 'STATISTIC_QTY_LITRES',
  GRAMS: 'STATISTIC_QTY_GRAMS',
  KILOGRAMS: 'STATISTIC_QTY_KILOGRAMS',
  KEY_FIGURES: 'STATISTIC_QTY_KEY_FIGURES',
  PREPARATIONS: 'STATISTIC_QTY_PREPARATIONS',
  MILLS: 'STATISTIC_QTY_MILLS',
  HOURS: 'STATISTIC_QTY_HOURS',
  MINUTES: 'STATISTIC_QTY_MINUTES',
};

/** "41 beans", "1 brew", "72.8 litres". */
export function quantity(
  kind: Quantity,
  count: number,
  language: string,
): TranslatedText {
  return countKey(QUANTITY_KEYS[kind], count, language);
}

const SERIES_QUANTITY: Readonly<Record<SeriesQuantity, Quantity>> = {
  brews: 'BREWS',
  litres: 'LITRES',
  grams: 'GRAMS',
};

const SERIES_UNIT: Readonly<Record<SeriesQuantity, string>> = {
  brews: '',
  litres: '\u00a0l',
  grams: '\u00a0g',
};

/** "13 beans without a country.": the beans a chart of categories leaves out. */
const SAY_WITHOUT: Partial<Record<CategoryKind, string>> = {
  country: 'STATISTIC_SAY_WITHOUT_COUNTRY',
  processing: 'STATISTIC_SAY_WITHOUT_PROCESSING',
  roaster: 'STATISTIC_SAY_WITHOUT_ROASTER',
};

const TABLE_ALL: Partial<Record<CategoryKind, string>> = {
  country: 'STATISTIC_TABLE_ALL_COUNTRY',
  rating: 'STATISTIC_TABLE_ALL_COUNTRY',
  processing: 'STATISTIC_TABLE_ALL_PROCESSING',
  roaster: 'STATISTIC_TABLE_ALL_ROASTER',
  preparation: 'STATISTIC_TABLE_ALL_PREPARATION',
};

const CATEGORY_COLUMN: Readonly<Record<CategoryKind, string>> = {
  country: 'BEAN_DATA_COUNTRY',
  rating: 'BEAN_DATA_COUNTRY',
  processing: 'BEAN_DATA_PROCESSING',
  roaster: 'BEAN_DATA_ROASTER',
  preparation: 'BREW_DATA_PREPARATION_METHOD',
  mill: 'BREW_DATA_MILL',
};

/** A number in the format of the app's language. */
export function number(texts: StatisticTexts, value: number, max = 2): string {
  return numberText(value, texts.language, { max });
}

function isText(value: unknown): value is TranslatedText {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    'params' in value
  );
}

/** A text with its parameters in words: numbers formatted, texts translated. */
export function words(texts: StatisticTexts, text: TranslatedText): string {
  const params: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(text.params)) {
    params[name] = isText(value)
      ? words(texts, value)
      : typeof value === 'number'
        ? number(texts, value)
        : value;
  }
  return texts.translate(text.key, params);
}

/**
 * What the views need besides the data of a card. What only some cards need
 * is read through a function, so the other cards do not depend on it.
 */
export interface ViewContext {
  readonly texts: StatisticTexts;
  readonly range: IStatisticDateRange;
  /** Whether the page Beans counts the available beans. */
  readonly active: boolean;
  /** How many beans the page Beans counts. */
  readonly beans: () => number;
  readonly ratingMax: number;
  readonly brewDays: () => readonly DayCount[];
  readonly now: number;
}

/**
 * The months of a chart: within one year named without it, the year said
 * once with the total ("175 brews of 2026") and in the head of the table.
 */
export function monthsOf(texts: StatisticTexts, times: readonly number[]) {
  const year = oneYear(times);
  return {
    label: (at: number) =>
      year ? moment.unix(at).format('MMMM') : monthText(at),
    total: (total: TranslatedText): TranslatedText =>
      year
        ? { key: 'STATISTIC_TOTAL_OF_YEAR', params: { total, year } }
        : total,
    head: year
      ? texts.translate('STATISTIC_COLUMN_MONTH_OF', { year })
      : texts.translate('STATISTIC_COLUMN_MONTH'),
  };
}

export function dayLabel(texts: StatisticTexts, at: number): string {
  return moment.unix(at).format(texts.dateFormat);
}

/** Empty labels (a grinder or method that is gone) say "Not found". */
function named(texts: StatisticTexts, label: string): string {
  return label === '' ? texts.translate('NOT_FOUND') : label;
}

/** "41 beans", "41 available beans". */
function beansText(context: ViewContext, count: number): TranslatedText {
  return quantity(
    context.active ? 'ACTIVE_BEANS' : 'BEANS',
    count,
    context.texts.language,
  );
}

/** What a chart of categories counts: the brews, or the beans with a value. */
function categoryTotal(
  kind: CategoryKind,
  context: ViewContext,
  rows: readonly ChartRow[],
  without: number,
): TranslatedText | undefined {
  if (kind === 'rating') {
    return undefined;
  }
  if (kind === 'preparation' || kind === 'mill') {
    return quantity(
      'BREWS',
      rows.reduce((sum, row) => sum + row.value, 0),
      context.texts.language,
    );
  }
  return beansText(context, context.beans() - without);
}

/** The table of a chart of categories: every row, not only the top five. */
function categoryTable(
  kind: CategoryKind,
  rows: readonly ChartRow[],
  context: ViewContext,
): TableView | undefined {
  const { texts } = context;
  if (rows.length === 0) {
    return undefined;
  }
  return {
    head: [
      texts.translate(CATEGORY_COLUMN[kind]),
      kind === 'rating'
        ? texts.translate('STATISTIC_COLUMN_RATING', {
            max: number(texts, context.ratingMax),
          })
        : texts.translate('STATISTIC_COLUMN_COUNT'),
    ],
    rows: rows.map((row) => ({
      label: row.label,
      cells: [{ shown: number(texts, row.value, 1) }],
    })),
  };
}

/** The bars of the top five and the line of the rest. */
function barRows(
  kind: CategoryKind,
  rows: readonly ChartRow[],
  context: ViewContext,
): NonNullable<CardView['bars']> {
  const { texts } = context;
  const rating = kind === 'rating';
  const star = rating && ratingHasStar(context.ratingMax);
  const scale = number(texts, context.ratingMax);
  const { top, rest, max } = topRows(rows);
  const unit: Quantity =
    kind === 'preparation' || kind === 'mill' ? 'BREWS' : 'BEANS';
  const said = (value: number) =>
    rating
      ? texts.translate(
          star ? 'STATISTIC_RATING_SAY' : 'STATISTIC_RATING_SAY_POINTS',
          { value: number(texts, value, 1), max: scale },
        )
      : words(texts, quantity(unit, value, texts.language));
  return {
    rows: top.map((row, index) => ({
      key: `${index}`,
      label: row.label,
      shown: number(texts, row.value, 1) + (rating && !star ? `/${scale}` : ''),
      star,
      say: `, ${said(row.value)}`,
      width: barLength(row.value, rating ? context.ratingMax : max),
    })),
    rest:
      rest &&
      words(
        texts,
        restLine(
          kind,
          rest,
          rating ? undefined : quantity(unit, rest.sum, texts.language),
          texts.language,
        ),
      ),
  };
}

function barsView(
  id: ChartCardId,
  data: BarsData,
  context: ViewContext,
): CardView {
  const { texts } = context;
  const kind = data.category;
  const rows = data.rows.map((row) => ({
    label: named(texts, row.label),
    value: kind === 'rating' ? Math.round(row.value * 10) / 10 : row.value,
  }));
  const all = TABLE_ALL[kind];
  const without = data.without ?? 0;
  const sayWithout = SAY_WITHOUT[kind];
  const withoutSay =
    without > 0 && sayWithout
      ? texts.translate(sayWithout, {
          total: words(texts, beansText(context, without)),
        })
      : '';
  // The available beans do not depend on the period, so their nothing does not either.
  const stockEmpty =
    rows.length === 0 && context.active && id.startsWith('beans.');
  const summary = stockEmpty
    ? texts.translate('STATISTIC_SAY_EMPTY_STOCK')
    : words(
        texts,
        chartSummary(
          rows,
          kind,
          categoryTotal(kind, context, rows, without),
          texts.language,
          context.ratingMax,
        ),
      );
  return {
    id,
    title: texts.translate(CARD_TITLES[id]),
    // Of beans that all lack a value, only that they do.
    say:
      rows.length === 0 && withoutSay !== ''
        ? withoutSay
        : [summary, withoutSay].filter((part) => part !== '').join(' '),
    bars: barRows(kind, rows, context),
    tableMore:
      rows.length > 5 && all
        ? texts.translate(all, { count: rows.length })
        : undefined,
    table: categoryTable(kind, rows, context),
  };
}

/**
 * The columns of a series: heights, a value over 0 at least 2 high so it
 * shows, and values on the highest and the last.
 */
export function columnsOf(
  values: readonly number[],
  mark: (value: number) => string,
  max = Math.max(0, ...values),
  scales: readonly [ChartScale, ChartScale] = [
    CHART_SCALES.normal,
    CHART_SCALES.large,
  ],
): ColumnView[] {
  const highest = values.indexOf(Math.max(...values));
  const heights = values.map((value) => barLength(value, max));
  const marks = new Map(
    [highest, values.length - 1].map((index) => [index, mark(values[index])]),
  );
  const marked = [...marks].map(([index, text]) => ({
    index,
    length: text.length,
  }));
  const [normal, large] = scales.map((scale) =>
    markPlaces(heights, marked, scale),
  );
  return values.map((_, index) => {
    const text = marks.get(index);
    const [atNormal, atLarge] = [normal[index], large[index]];
    return {
      height: heights[index],
      mark:
        text === undefined || !atNormal || !atLarge
          ? undefined
          : { text, normal: atNormal, large: atLarge },
    };
  });
}

/** From this many columns on they stand without gaps. */
const DENSE_COLUMNS = 60;

/** Gives the text of a column and whether it is its first of a new month or year. */
type ColumnLabel = (
  index: number,
  last: string,
) => { text: string; changes: string };

/** The labels of some columns, from the first to the last of them. */
function labelsAt(indices: readonly number[], label: ColumnLabel) {
  let last = '';
  return indices.map((index) => {
    const { text, changes } = label(index, last);
    last = changes;
    return { index, text };
  });
}

/**
 * At most about five labels below the columns, as far apart as the longest
 * needs. Where the last of them would run past the end, the last column gets
 * it instead, up to the end, and the others spread before it, so the labels
 * span the whole chart. At large text every other one and those without room
 * are spare.
 */
function axisWith(
  count: number,
  longest: number,
  label: ColumnLabel,
): AxisLabel[] {
  const { normal, large } = CHART_SCALES;
  const step = Math.max(
    1,
    Math.ceil(count / 5),
    Math.ceil((longest * count) / normal.chars),
  );
  const spread = (length: number, by: number) =>
    Array.from({ length }, (_, at) => Math.round(at * by));
  const axis: AxisLabel[] = Array.from({ length: count }, () => ({
    text: '',
    spare: false,
  }));

  let labels = labelsAt(spread(Math.ceil(count / step), step), label);
  const past = labels.at(-1);
  if (past && !labelFits(past.index, past.text.length, count, normal)) {
    labels.pop();
    const room = count - (past.text.length * count) / normal.chars;
    const width = ((longest - 1) * count) / normal.chars;
    const before = Math.min(labels.length, Math.floor(room / width));
    if (before > 0) {
      const by = room / before;
      labels = labelsAt([...spread(before, by), count - 1], label);
      const { index, text } = labels.pop();
      // At large text it follows the last one that is not spare.
      const near = labels[Math.max(0, before - 2)];
      const taken = ((near.text.length + text.length) * count) / large.chars;
      const isOdd = before > 1 && before % 2 === 1;
      axis[index] = {
        text,
        spare: isOdd || near.index + taken > count,
        isEnd: true,
      };
    }
  }
  labels.forEach(({ index, text }, at) => {
    axis[index] = {
      text,
      spare: at % 2 === 1 || !labelFits(index, text.length, count, large),
    };
  });
  return axis;
}

/**
 * The labels below columns of days or months: days show their number, with
 * the month where it changes; months across years show the year where it
 * changes.
 */
export function axisOf(
  texts: StatisticTexts,
  unit: 'month' | 'day',
  times: readonly number[],
): AxisLabel[] {
  const years = !oneYear(times);
  const [short, whole] =
    unit === 'day'
      ? [
          texts.translate('STATISTIC_AXIS_DAY'),
          texts.translate('PREPARATION_LIST_DATE'),
        ]
      : ['MMM', years ? 'MMM YYYY' : 'MMM'];
  return axisWith(
    times.length,
    moment.unix(times[0]).format(whole).length + 1,
    (index, last) => {
      const date = moment.unix(times[index]);
      const changes = date.format(unit === 'day' ? 'MMM' : 'YYYY');
      return { text: date.format(changes === last ? short : whole), changes };
    },
  );
}

/** Labels below columns as they are given, thinned out as those of days and months. */
export function labelAxis(labels: readonly string[]): AxisLabel[] {
  return axisWith(
    labels.length,
    Math.max(0, ...labels.map((text) => text.length)) + 1,
    (index) => ({ text: labels[index], changes: '' }),
  );
}

/** Grams from one kilogram on in kilograms, as General says them. */
function amountOf(
  kind: SeriesQuantity,
  value: number,
): { unit: Quantity; value: number; short: string } {
  if (kind === 'grams' && value >= 1000) {
    return { unit: 'KILOGRAMS', value: value / 1000, short: '\u00a0kg' };
  }
  return { unit: SERIES_QUANTITY[kind], value, short: SERIES_UNIT[kind] };
}

/** A value rounded as shown, so "1 litre" is said in the singular. */
function asShown(value: number): number {
  return Math.round(value * 100) / 100;
}

/** An amount in words with its unit, rounded as shown. */
function amountText(
  kind: SeriesQuantity,
  value: number,
  language: string,
): TranslatedText {
  const amount = amountOf(kind, value);
  return quantity(amount.unit, asShown(amount.value), language);
}

function valueSaid(
  texts: StatisticTexts,
  value: number,
  kind: SeriesQuantity,
): Said {
  const amount = amountOf(kind, value);
  const shown = number(texts, amount.value) + amount.short;
  return kind === 'brews'
    ? { shown }
    : { shown, said: words(texts, amountText(kind, value, texts.language)) };
}

/** Brews in brackets as a bare count, as the sentences of the beans; amounts with their unit. */
function bracketed(
  kind: SeriesQuantity,
  language: string,
): (value: number) => TranslatedText | number {
  return kind === 'brews'
    ? (value) => value
    : (value) => amountText(kind, value, language);
}

/** Whether the time lies in the month that is still running. */
function runningMonth(at: number, now: number): boolean {
  const a = new Date(at * 1000);
  const b = new Date(now * 1000);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/** Whether the month of `at` is still running, the last full one or older. */
function monthWhen(at: number, now: number): 'running' | 'last' | 'other' {
  const a = new Date(at * 1000);
  const b = new Date(now * 1000);
  const diff =
    (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (diff === 0) {
    return 'running';
  }
  return diff === 1 ? 'last' : 'other';
}

function perDayTableView(context: ViewContext): TableView {
  const { texts } = context;
  const rows = perDayTable(context.brewDays(), context.range, context.now);
  const byMonth = rows[0]?.unit === 'month';
  return {
    head: [
      texts.translate(
        byMonth ? 'STATISTIC_COLUMN_MONTH' : 'STATISTIC_COLUMN_DAY',
      ),
      texts.translate('STATISTIC_COLUMN_COUNT'),
      ...(byMonth ? [texts.translate('STATISTIC_COLUMN_MEAN')] : []),
    ],
    rows: rows.map((row) => ({
      label: byMonth ? monthText(row.at) : dayLabel(texts, row.at),
      cells: [
        { shown: number(texts, row.sum) },
        ...(byMonth ? [{ shown: number(texts, row.mean ?? 0, 1) }] : []),
      ],
    })),
  };
}

/**
 * Of all time the days drawn are one month, and the sentence says it; of a
 * period it says the days with brews.
 */
function columnsSay(
  data: ColumnsData,
  context: ViewContext,
  months: ReturnType<typeof monthsOf>,
  label: (at: number) => string,
): TranslatedText {
  const values = data.points.map((point) => point.value);
  const times = data.points.map((point) => point.at);
  const empty = values.length === 0;
  if (data.unit === 'day' && context.range.mode === 'ALL' && !empty) {
    return monthDaysSummary(
      values,
      monthText(times[0]),
      monthWhen(times[0], context.now),
    );
  }
  return seriesSummary(
    (data.unit === 'day'
      ? context.brewDays().map((day) => ({ at: day.at, value: day.count }))
      : data.points
    ).map((point) => ({ label: label(point.at), value: point.value })),
    data.unit,
    months.total(amountText(data.quantity, data.total, context.texts.language)),
    bracketed(data.quantity, context.texts.language),
    context.texts.language,
    data.unit === 'month' &&
      !empty &&
      runningMonth(times[times.length - 1], context.now),
  );
}

function columnsView(
  id: ChartCardId,
  data: ColumnsData,
  context: ViewContext,
): CardView {
  const { texts } = context;
  const values = data.points.map((point) => point.value);
  const times = data.points.map((point) => point.at);
  const months = monthsOf(texts, data.unit === 'month' ? times : []);
  const label = (at: number) =>
    data.unit === 'month' ? months.label(at) : dayLabel(texts, at);
  const empty = values.length === 0;
  return {
    id,
    title: texts.translate(CARD_TITLES[id]),
    say: words(texts, columnsSay(data, context, months, label)),
    columns: empty
      ? undefined
      : columnsOf(
          values,
          (value) => valueSaid(texts, value, data.quantity).shown,
        ),
    dense: values.length >= DENSE_COLUMNS,
    axis: empty ? undefined : axisOf(texts, data.unit, times),
    table: empty
      ? undefined
      : id === 'brews.perDay'
        ? perDayTableView(context)
        : {
            head: [
              months.head,
              texts.translate(
                data.quantity === 'brews'
                  ? 'STATISTIC_COLUMN_COUNT'
                  : 'STATISTIC_COLUMN_QUANTITY',
              ),
            ],
            rows: data.points.map((point) => ({
              label: label(point.at),
              cells: [valueSaid(texts, point.value, data.quantity)],
            })),
          },
  };
}

/** The small series of each grinder or method, on one scale. */
function seriesViews(
  series: readonly { name: string; values: readonly number[]; total: number }[],
  months: readonly string[],
  texts: StatisticTexts,
  total: (total: TranslatedText) => TranslatedText,
  running: boolean,
): SeriesView[] {
  const max = Math.max(0, ...series.flatMap((one) => one.values));
  return series.map((one) => ({
    name: one.name,
    say: `${one.name}: ${words(
      texts,
      seriesSummary(
        one.values.map((value, index) => ({ label: months[index], value })),
        'month',
        total(quantity('BREWS', one.total, texts.language)),
        (value) => value,
        texts.language,
        running,
      ),
    )}`,
    columns: columnsOf(one.values, (value) => number(texts, value), max, [
      CHART_SCALES.smallNormal,
      CHART_SCALES.smallLarge,
    ]),
  }));
}

function historyView(
  id: ChartCardId,
  data: HistoryData,
  context: ViewContext,
): CardView {
  const { texts } = context;
  const ofMonths = monthsOf(texts, data.at);
  const months = data.at.map(ofMonths.label);
  const series = data.series.map((one) => ({
    name: named(texts, one.label),
    values: one.values,
    total: one.values.reduce((sum, value) => sum + value, 0),
  }));
  const title = texts.translate(CARD_TITLES[id]);
  if (months.length === 0 || series.length === 0) {
    return { id, title, say: texts.translate('STATISTIC_SAY_EMPTY') };
  }
  return {
    id,
    title,
    say: words(
      texts,
      historySummary(
        series.map((one) => ({ label: one.name, values: one.values })),
        months,
        ofMonths.total(
          quantity(
            data.category === 'mill' ? 'MILLS' : 'PREPARATIONS',
            series.length,
            texts.language,
          ),
        ),
        texts.language,
      ),
    ),
    series: seriesViews(
      series,
      months,
      texts,
      ofMonths.total,
      runningMonth(data.at[data.at.length - 1], context.now),
    ),
    axis: axisOf(texts, 'month', data.at),
    table: {
      head: [ofMonths.head, ...series.map((one) => one.name)],
      rows: months.map((month, index) => ({
        label: month,
        cells: series.map((one) => ({
          shown: number(texts, one.values[index]),
        })),
      })),
    },
  };
}

/** The view of a chart card, everything in words. */
export function chartView(
  id: ChartCardId,
  data: ChartData,
  context: ViewContext,
): CardView {
  switch (data.kind) {
    case 'bars':
      return barsView(id, data, context);
    case 'columns':
      return columnsView(id, data, context);
    default:
      return historyView(id, data, context);
  }
}

/** "21 h 30 min", said "21 hours 30 minutes". */
function duration(texts: StatisticTexts, seconds: number): Said {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return {
    shown: texts.translate('STATISTIC_HOURS_MINUTES', {
      hours: number(texts, hours),
      minutes: number(texts, minutes),
    }),
    said: `${words(texts, quantity('HOURS', hours, texts.language))} ${words(texts, quantity('MINUTES', minutes, texts.language))}`,
  };
}

/** A number of the page General as shown and said; `currency` as in the settings ('EUR'). */
export function generalValue(
  texts: StatisticTexts,
  id: GeneralCardId,
  value: number,
  currency: string,
): ValueView {
  const label = texts.translate(CARD_TITLES[id]);
  let shown: Said;
  switch (id) {
    case 'general.ground':
      shown = {
        shown: `${number(texts, value)}\u00a0kg`,
        said: words(
          texts,
          quantity('KILOGRAMS', asShown(value), texts.language),
        ),
      };
      break;
    case 'general.quantity':
      shown = {
        shown: `${number(texts, value)}\u00a0l`,
        said: words(texts, quantity('LITRES', asShown(value), texts.language)),
      };
      break;
    case 'general.money':
      shown = { shown: costValue(value, texts.language, currency).shown };
      break;
    case 'general.time':
      shown = duration(texts, value);
      break;
    default:
      shown = { shown: number(texts, value) };
  }
  return { id, label, ...shown };
}

/**
 * The words of the chosen period: "2026", "since March 2019", "1 Nov to 30 Nov
 * 2026"; all time since `since`, the start of the page (`allTimeStart`).
 */
export function rangeHint(
  texts: StatisticTexts,
  range: IStatisticDateRange,
  now: number,
  since: number | undefined,
): string {
  switch (range.mode) {
    case 'ALL':
      return since === undefined
        ? ''
        : texts.translate('STATISTIC_RANGE_SINCE', {
            date: monthText(since),
          });
    case 'THIS_MONTH':
      return monthText(now);
    case 'LAST_MONTH':
      return monthText(moment.unix(now).subtract(1, 'month').unix());
    case 'THIS_YEAR':
      return moment.unix(now).format('YYYY');
    default: {
      const from = range.start ?? now;
      const to = range.end ?? now;
      return texts.translate('STATISTIC_RANGE_SPAN', {
        from: moment
          .unix(from)
          .format(
            oneYear([from, to])
              ? withoutYear(texts.dateFormat)
              : texts.dateFormat,
          ),
        to: dayLabel(texts, to),
      });
    }
  }
}

/**
 * A date format without a year at its end, "DD.MM." for "DD.MM.YYYY"; a
 * format that starts with the year stays whole.
 */
function withoutYear(format: string): string {
  return /Y+$/.test(format)
    ? format.replace(/Y+$/, '').replace(/[^\w.]+$/, '')
    : format;
}

/** The app word of each period. */
export const RANGE_WORDS = {
  ALL: 'STATISTIC_RANGE_ALL_TIME',
  THIS_MONTH: 'STATISTIC_RANGE_THIS_MONTH',
  LAST_MONTH: 'STATISTIC_RANGE_LAST_MONTH',
  THIS_YEAR: 'STATISTIC_RANGE_THIS_YEAR',
  CUSTOM: 'STATISTIC_RANGE_CUSTOM',
} as const;
