import moment from 'moment';

import {
  AccuracyCounts,
  BaristaCardId,
  ProfileAverages,
  ProfileTimeline,
  ShotTotals,
  StatsSegment,
  WindowStats,
} from '../../../stores/baristamode/baristamode-stats-rules';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  amountValue,
  heldEmpty,
  ratioText,
  ValueText,
} from '../../../stores/core/value-text';
import {
  barLength,
  CHART_SCALES,
} from '../../../stores/statistics/statistic-chart-rules';
import {
  AxisLabel,
  axisOf,
  BarView,
  CardView,
  columnsOf,
  dayLabel,
  labelAxis,
  monthsOf,
  number,
  quantity,
  Said,
  StatisticTexts,
  words,
} from '../../statistic/statistic-view';

export type BaristaCard = CardView<BaristaCardId>;

const TITLES: Readonly<Record<BaristaCardId, string>> = {
  'barista.accuracy': 'BARISTAMODE_STATISTICS.ACCURACY_BREAKDOWN',
  'barista.timeline': 'BARISTAMODE_STATISTICS.BREWS_COUNT_BY_PROFILE',
  'barista.averages': 'BARISTAMODE_STATISTICS.WATER_BEVERAGE_CROSS_CHART',
};

const ACCURACY = [
  'BARISTAMODE_STATISTICS.PERFECT',
  'BARISTAMODE_STATISTICS.EXCELLENT',
  'BARISTAMODE_STATISTICS.GOOD',
  'BARISTAMODE_STATISTICS.MISS',
] as const;

function emptyCard(texts: StatisticTexts, id: BaristaCardId): BaristaCard {
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: texts.translate('STATISTIC_SAY_EMPTY'),
  };
}

function brews(texts: StatisticTexts, count: number): string {
  return words(texts, quantity('BREWS', count, texts.language));
}

/** The shots per accuracy as bars of their share of all shots. */
function accuracyCard(
  texts: StatisticTexts,
  accuracy: AccuracyCounts,
  total: number,
): BaristaCard {
  const id = 'barista.accuracy';
  if (total === 0) {
    return emptyCard(texts, id);
  }
  const labels = ACCURACY.map((key) => texts.translate(key));
  const [perfect, excellent, good, miss] = accuracy.map((count) =>
    number(texts, count),
  );
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: texts.translate('BARISTAMODE_STATISTICS.SAY_ACCURACY', {
      total: brews(texts, total),
      perfect,
      excellent,
      good,
      miss,
    }),
    bars: {
      rows: accuracy.map((count, index): BarView => ({
        key: ACCURACY[index],
        label: labels[index],
        shown: number(texts, count),
        star: false,
        say: `, ${brews(texts, count)}`,
        width: barLength(count, total),
      })),
    },
    table: {
      head: [
        texts.translate('BARISTAMODE_STATISTICS.COLUMN_ACCURACY'),
        texts.translate('STATISTIC_COLUMN_COUNT'),
      ],
      rows: accuracy.map((count, index) => ({
        label: labels[index],
        cells: [{ shown: number(texts, count) }],
      })),
    },
  };
}

/** The labels of the buckets: days and months in the app's format, weeks by number. */
function bucketLabels(
  texts: StatisticTexts,
  segment: StatsSegment,
  at: readonly number[],
): { labels: string[]; head: string; axis: AxisLabel[] } {
  if (segment === 'DAILY') {
    return {
      labels: at.map((time) => dayLabel(texts, time)),
      head: texts.translate('STATISTIC_COLUMN_DAY'),
      axis: axisOf(texts, 'day', at),
    };
  }
  if (segment === 'WEEKLY') {
    const labels = at.map((time) =>
      texts.translate('BARISTAMODE_STATISTICS.WEEK_LABEL', {
        week: moment.unix(time).format('WW'),
      }),
    );
    return {
      labels,
      head: texts.translate('BARISTAMODE_STATISTICS.COLUMN_WEEK'),
      axis: labelAxis(labels),
    };
  }
  const months = monthsOf(texts, at);
  return {
    labels: at.map(months.label),
    head: months.head,
    axis: axisOf(texts, 'month', at),
  };
}

/** The brews of each profile over the window, a small series each on one scale. */
function timelineCard(
  texts: StatisticTexts,
  timeline: ProfileTimeline,
  segment: StatsSegment,
): BaristaCard {
  const id = 'barista.timeline';
  const { at, profiles, total } = timeline;
  if (total === 0) {
    return emptyCard(texts, id);
  }
  const { labels, head, axis } = bucketLabels(texts, segment, at);
  const max = Math.max(...profiles.map((one) => one.counts[one.top]));
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: texts.translate(
      pluralKey(
        'BARISTAMODE_STATISTICS.SAY_TIMELINE',
        profiles.length,
        texts.language,
      ),
      {
        total: brews(texts, total),
        count: number(texts, profiles.length),
        first: labels[0],
        last: labels[labels.length - 1],
      },
    ),
    series: profiles.map((one) => ({
      name: one.profile,
      say: texts.translate('BARISTAMODE_STATISTICS.SAY_PROFILE_TOP', {
        name: one.profile,
        total: brews(texts, one.total),
        value: number(texts, one.counts[one.top]),
        top: labels[one.top],
      }),
      columns: columnsOf(one.counts, (value) => number(texts, value), max, [
        CHART_SCALES.smallNormal,
        CHART_SCALES.smallLarge,
      ]),
    })),
    axis,
    table: {
      head: [head, ...profiles.map((one) => one.profile)],
      rows: labels.map((label, index) => ({
        label,
        cells: profiles.map((one) => ({
          shown: number(texts, one.counts[index]),
        })),
      })),
    },
  };
}

interface AverageTexts {
  readonly water: Said;
  readonly beverage: Said;
  readonly ratio: Said;
  /** "water 50 ml, beverage 36 g, ratio 1 to 1.39" */
  readonly say: string;
}

/** A value as shown and said; "–", said "not recorded", where it is missing. */
function said(value: ValueText | undefined, notRecorded: string): Said {
  const held = heldEmpty(value ?? { shown: '', spoken: '' }, notRecorded);
  return held.spoken === held.shown
    ? { shown: held.shown }
    : { shown: held.shown, said: held.spoken };
}

function spoken(value: Said): string {
  return value.said ?? value.shown;
}

function averageTexts(
  texts: StatisticTexts,
  averages: ProfileAverages,
): AverageTexts[] {
  const { language } = texts;
  const notRecorded = texts.translate('VALUE_NOT_RECORDED');
  return averages.profiles.map((_, index) => {
    const water = said(
      amountValue(averages.water[index], 'ml', language, 1),
      notRecorded,
    );
    const beverage = said(
      amountValue(averages.beverage[index], 'g', language, 1),
      notRecorded,
    );
    // The ratio is water per beverage: 1 g in the cup to so much water.
    const ratio = said(
      ratioText(1, averages.ratio[index], language, (key, params) =>
        texts.translate(key, params),
      ),
      notRecorded,
    );
    return {
      water,
      beverage,
      ratio,
      say: texts.translate('BARISTAMODE_STATISTICS.SAY_AVERAGE', {
        water: spoken(water),
        beverage: spoken(beverage),
        ratio: spoken(ratio),
      }),
    };
  });
}

/** One profile with its averages; several with the span of their ratios. */
function averagesSay(
  texts: StatisticTexts,
  averages: ProfileAverages,
  shown: readonly AverageTexts[],
): string {
  const { profiles, span } = averages;
  if (profiles.length === 1) {
    return texts.translate('BARISTAMODE_STATISTICS.SAY_AVERAGE_ONE_PROFILE', {
      profile: profiles[0],
      average: shown[0].say,
    });
  }
  const count = number(texts, profiles.length);
  const key = (group: string) =>
    pluralKey(group, profiles.length, texts.language);
  switch (span.kind) {
    case 'span':
      return texts.translate(key('BARISTAMODE_STATISTICS.SAY_AVERAGES'), {
        count,
        low: spoken(shown[span.low].ratio),
        lowProfile: profiles[span.low],
        high: spoken(shown[span.high].ratio),
        highProfile: profiles[span.high],
      });
    case 'same':
      return texts.translate(key('BARISTAMODE_STATISTICS.SAY_AVERAGES_TIE'), {
        count,
        ratio: spoken(shown[0].ratio),
      });
    default:
      return texts.translate(
        key('BARISTAMODE_STATISTICS.SAY_AVERAGES_PROFILES'),
        { count },
      );
  }
}

/**
 * Water against beverage per profile: the track is the water, the fill the
 * part of it that ended in the cup.
 */
function averagesCard(
  texts: StatisticTexts,
  averages: ProfileAverages,
): BaristaCard {
  const id = 'barista.averages';
  const { profiles, water, beverage } = averages;
  if (profiles.length === 0) {
    return emptyCard(texts, id);
  }
  const shown = averageTexts(texts, averages);
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: averagesSay(texts, averages, shown),
    bars: {
      rows: profiles.map((profile, index): BarView => ({
        key: profile,
        label: profile,
        shown: `${shown[index].water.shown} / ${shown[index].beverage.shown}`,
        star: false,
        say: `, ${shown[index].say}`,
        width: Math.min(100, barLength(beverage[index], water[index])),
      })),
    },
    table: {
      head: [
        texts.translate('BREW_DATA_PRESSURE_PROFILE'),
        texts.translate('BARISTAMODE_STATISTICS.COLUMN_WATER'),
        texts.translate('BARISTAMODE_STATISTICS.COLUMN_BEVERAGE'),
        texts.translate('BARISTAMODE_STATISTICS.COLUMN_RATIO'),
      ],
      rows: profiles.map((profile, index) => ({
        label: profile,
        cells: [shown[index].water, shown[index].beverage, shown[index].ratio],
      })),
    },
  };
}

/** The three charts of a time window as cards of the statistics, all in words. */
export function baristaCards(
  texts: StatisticTexts,
  stats: WindowStats,
  segment: StatsSegment,
): BaristaCard[] {
  return [
    accuracyCard(texts, stats.accuracy, stats.totals.count),
    timelineCard(texts, stats.timeline, segment),
    averagesCard(texts, stats.averages),
  ];
}

/** The numbers of the tiles as shown, in the format of the app's language. */
export interface ShotTiles {
  readonly count: string;
  readonly averageOffset: string;
  readonly hitRate: string;
  readonly averageTime: string;
  readonly water: string;
  readonly liquid: string;
}

export function shotTiles(language: string, totals: ShotTotals): ShotTiles {
  const digits = (value: number, decimals: number) =>
    numberText(value, language, { min: decimals, max: decimals });
  return {
    count: digits(totals.count, 0),
    averageOffset: `${digits(totals.averageOffset, 2)}g`,
    hitRate: `${digits(totals.hitRate, 1)}%`,
    averageTime: `${digits(totals.averageTime, 1)}s`,
    water: `${digits(totals.waterIntake / 1000, 2)} L`,
    liquid: `${digits(totals.liquidProduced / 1000, 2)} kg`,
  };
}
