import {
  AccuracyCounts,
  BaristaCardId,
  ProfileAverages,
  ProfileTimeline,
  StatsSegment,
  WindowStats,
} from '../../../stores/baristamode/baristamode-stats-rules';
import { pluralKey } from '../../../stores/core/plural-key';
import { CHART_SCALES } from '../../../stores/statistics/statistic-chart-rules';
import {
  BarView,
  CardView,
  columnsOf,
  labelAxis,
  number,
  quantity,
  StatisticTexts,
  words,
} from '../../statistic/statistic-view';

const KEY = 'BARISTAMODE_STATISTICS';

const TITLES: Readonly<Record<BaristaCardId, string>> = {
  'barista.accuracy': `${KEY}.ACCURACY_BREAKDOWN`,
  'barista.timeline': `${KEY}.BREWS_COUNT_BY_PROFILE`,
  'barista.averages': `${KEY}.WATER_BEVERAGE_CROSS_CHART`,
};

const ACCURACY = ['PERFECT', 'EXCELLENT', 'GOOD', 'MISS'] as const;

/** The column of the time buckets in the table of the brews per profile. */
const TIME_COLUMN: Readonly<Record<StatsSegment, string>> = {
  DAILY: 'STATISTIC_COLUMN_DAY',
  WEEKLY: `${KEY}.COLUMN_WEEK`,
  MONTHLY: 'STATISTIC_COLUMN_MONTH',
  ALL_TIME: 'STATISTIC_COLUMN_MONTH',
};

function emptyCard(texts: StatisticTexts, id: BaristaCardId): CardView {
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: texts.translate('STATISTIC_SAY_EMPTY'),
  };
}

function brews(texts: StatisticTexts, count: number): string {
  return words(texts, quantity('BREWS', count, texts.language));
}

/** The shots per accuracy as bars of their share, as the former doughnut showed it. */
function accuracyCard(
  texts: StatisticTexts,
  accuracy: AccuracyCounts,
): CardView {
  const id = 'barista.accuracy';
  const total = accuracy.reduce((sum, count) => sum + count, 0);
  if (total === 0) {
    return emptyCard(texts, id);
  }
  const labels = ACCURACY.map((name) => texts.translate(`${KEY}.${name}`));
  const [perfect, excellent, good, miss] = accuracy.map((count) =>
    number(texts, count),
  );
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: texts.translate(`${KEY}.SAY_ACCURACY`, {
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
        width: Math.round((count / total) * 100),
      })),
    },
    table: {
      head: [
        texts.translate(`${KEY}.COLUMN_ACCURACY`),
        texts.translate('STATISTIC_COLUMN_COUNT'),
      ],
      rows: accuracy.map((count, index) => ({
        label: labels[index],
        cells: [{ shown: number(texts, count) }],
      })),
    },
  };
}

/** "P1: 3 brews, at most 2 (12.03)." */
function profileSay(
  texts: StatisticTexts,
  name: string,
  counts: readonly number[],
  labels: readonly string[],
): string {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) {
    return `${name}: ${brews(texts, 0)}.`;
  }
  const top = counts.indexOf(Math.max(...counts));
  return texts.translate(`${KEY}.SAY_PROFILE_TOP`, {
    name,
    total: brews(texts, total),
    value: number(texts, counts[top]),
    top: labels[top],
  });
}

/** The brews of each profile over the window, a small series each on one scale. */
function timelineCard(
  texts: StatisticTexts,
  timeline: ProfileTimeline,
  segment: StatsSegment,
): CardView {
  const id = 'barista.timeline';
  const { labels, profiles } = timeline;
  const total = profiles.reduce(
    (sum, one) => sum + one.counts.reduce((a, b) => a + b, 0),
    0,
  );
  if (total === 0) {
    return emptyCard(texts, id);
  }
  const max = Math.max(0, ...profiles.flatMap((one) => one.counts));
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: texts.translate(
      pluralKey(`${KEY}.SAY_TIMELINE`, profiles.length, texts.language),
      {
        total: brews(texts, total),
        count: number(texts, profiles.length),
        first: labels[0],
        last: labels[labels.length - 1],
      },
    ),
    series: profiles.map((one) => ({
      name: one.profile,
      say: profileSay(texts, one.profile, one.counts, labels),
      columns: columnsOf(one.counts, (value) => number(texts, value), max, [
        CHART_SCALES.smallNormal,
        CHART_SCALES.smallLarge,
      ]),
    })),
    axis: labelAxis(labels),
    table: {
      head: [
        texts.translate(TIME_COLUMN[segment]),
        ...profiles.map((one) => one.profile),
      ],
      rows: labels.map((label, index) => ({
        label,
        cells: profiles.map((one) => ({
          shown: number(texts, one.counts[index]),
        })),
      })),
    },
  };
}

/** "36 grams from 50 ml of water, ratio 1.39" */
function averageSay(
  texts: StatisticTexts,
  averages: ProfileAverages,
  index: number,
): string {
  return texts.translate(`${KEY}.SAY_AVERAGE`, {
    beverage: words(
      texts,
      quantity('GRAMS', averages.beverage[index], texts.language),
    ),
    water: `${number(texts, averages.water[index], 1)}\u00a0ml`,
    ratio: number(texts, averages.ratio[index]),
  });
}

/** One profile with its averages; several with the range of their ratios. */
function averagesSay(texts: StatisticTexts, averages: ProfileAverages): string {
  const { profiles, ratio } = averages;
  if (profiles.length === 1) {
    return texts.translate(`${KEY}.SAY_AVERAGE_ONE_PROFILE`, {
      profile: profiles[0],
      average: averageSay(texts, averages, 0),
    });
  }
  const low = ratio.indexOf(Math.min(...ratio));
  const high = ratio.indexOf(Math.max(...ratio));
  return texts.translate(
    pluralKey(`${KEY}.SAY_AVERAGES`, profiles.length, texts.language),
    {
      count: number(texts, profiles.length),
      low: number(texts, ratio[low]),
      lowProfile: profiles[low],
      high: number(texts, ratio[high]),
      highProfile: profiles[high],
    },
  );
}

/**
 * Water against beverage per profile: the track is the water, the fill the
 * part of it that ended in the cup.
 */
function averagesCard(
  texts: StatisticTexts,
  averages: ProfileAverages,
): CardView {
  const id = 'barista.averages';
  const { profiles, water, beverage, ratio } = averages;
  if (profiles.length === 0) {
    return emptyCard(texts, id);
  }
  return {
    id,
    title: texts.translate(TITLES[id]),
    say: averagesSay(texts, averages),
    bars: {
      rows: profiles.map((profile, index): BarView => ({
        key: profile,
        label: profile,
        shown: `${number(texts, water[index], 1)}\u00a0ml / ${number(texts, beverage[index], 1)}\u00a0g`,
        star: false,
        say: `, ${averageSay(texts, averages, index)}`,
        width:
          water[index] > 0
            ? Math.min(100, Math.round((beverage[index] / water[index]) * 100))
            : 0,
      })),
    },
    table: {
      head: [
        texts.translate('BREW_DATA_PRESSURE_PROFILE'),
        texts.translate(`${KEY}.AVG_WATER`),
        texts.translate(`${KEY}.AVG_BEVERAGE`),
        texts.translate(`${KEY}.RATIO`),
      ],
      rows: profiles.map((profile, index) => ({
        label: profile,
        cells: [
          { shown: number(texts, water[index], 1) },
          { shown: number(texts, beverage[index], 1) },
          { shown: number(texts, ratio[index]) },
        ],
      })),
    },
  };
}

/** The three charts of a time window as cards of the statistics, all in words. */
export function baristaCards(
  texts: StatisticTexts,
  stats: WindowStats,
  segment: StatsSegment,
): CardView[] {
  return [
    accuracyCard(texts, stats.accuracy),
    timelineCard(texts, stats.timeline, segment),
    averagesCard(texts, stats.averages),
  ];
}
