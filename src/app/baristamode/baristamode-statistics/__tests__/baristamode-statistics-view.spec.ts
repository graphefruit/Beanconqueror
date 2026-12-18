import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import {
  ProfileAverages,
  ratioSpan,
  StatsSegment,
  WindowStats,
} from '../../../../stores/baristamode/baristamode-stats-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import { StatisticTexts } from '../../../statistic/statistic-view';
import {
  BaristaCard,
  baristaCards,
  shotTiles,
} from '../baristamode-statistics-view';

function textsOf(file: object, language: string): StatisticTexts {
  return {
    language,
    dateFormat: 'DD.MM.YYYY',
    translate: fileTranslator(file),
  };
}

const EN = textsOf(en, 'en');

const day = (date: string) => moment(date).unix();

function averages(
  profiles: string[],
  water: number[],
  beverage: number[],
  ratio: number[],
): ProfileAverages {
  return { profiles, water, beverage, ratio, span: ratioSpan(ratio) };
}

const STATS: WindowStats = {
  totals: {
    count: 4,
    averageOffset: 0.4,
    hitRate: 75,
    waterIntake: 183,
    liquidProduced: 138.4,
    averageTime: 26,
  },
  accuracy: [2, 1, 0, 1],
  timeline: {
    at: [day('2026-03-10'), day('2026-03-11'), day('2026-03-12')],
    profiles: [
      { profile: 'P1', counts: [1, 0, 2], total: 3, top: 2 },
      { profile: 'M', counts: [0, 1, 0], total: 1, top: 1 },
    ],
    total: 4,
  },
  averages: averages(['P1', 'M'], [50, 33], [36, 30.2], [1.39, 1.09]),
};

const EMPTY: WindowStats = {
  totals: { ...STATS.totals, count: 0 },
  accuracy: [0, 0, 0, 0],
  timeline: {
    at: [day('2026-03-10'), day('2026-03-11')],
    profiles: [],
    total: 0,
  },
  averages: averages([], [], [], []),
};

function cards(
  stats = STATS,
  segment: StatsSegment = 'DAILY',
  texts = EN,
): BaristaCard[] {
  return baristaCards(texts, stats, segment);
}

describe('barista statistics views', () => {
  let before = 'en';
  beforeAll(() => {
    before = moment.locale();
    moment.locale('en');
  });
  afterAll(() => moment.locale(before));

  it('gives the three charts as cards with their titles', () => {
    expect(cards().map((card) => [card.id, card.title])).toEqual([
      ['barista.accuracy', 'Accuracy Breakdown'],
      ['barista.timeline', 'Brews by brew profile'],
      ['barista.averages', 'Average Water vs Liquid Output'],
    ]);
  });

  it('says the accuracy in one sentence, as bars of the share and as a table', () => {
    const [accuracy] = cards();
    expect(accuracy.say).toBe(
      '4 brews: 2 perfect, 1 excellent, 0 good, 1 missed.',
    );
    expect(
      accuracy.bars?.rows.map((bar) => [bar.label, bar.shown, bar.width]),
    ).toEqual([
      ['Perfect (≤0.2g)', '2', 50],
      ['Excellent (0.2g-0.5g)', '1', 25],
      ['Good (0.5g-1.0g)', '0', 0],
      ['Miss (>1.0g)', '1', 25],
    ]);
    expect(accuracy.bars?.rows[0].say).toBe(', 2 brews');
    expect(accuracy.bars?.rows[1].say).toBe(', 1 brew');
    expect(accuracy.table?.head).toEqual(['Accuracy', 'Count']);
    expect(accuracy.table?.rows[3]).toEqual({
      label: 'Miss (>1.0g)',
      cells: [{ shown: '1' }],
    });
  });

  it('keeps a bar of a few among many shots visible', () => {
    const stats: WindowStats = {
      ...STATS,
      totals: { ...STATS.totals, count: 1000 },
      accuracy: [997, 1, 1, 1],
    };
    expect(cards(stats)[0].bars?.rows.map((bar) => bar.width)).toEqual([
      100, 2, 2, 2,
    ]);
  });

  it('shows the brews of each profile over the days in the date format of the app', () => {
    const timeline = cards()[1];
    expect(timeline.say).toBe(
      '4 brews with 2 brew profiles from 10.03.2026 to 12.03.2026.',
    );
    expect(timeline.series?.map((one) => one.name)).toEqual(['P1', 'M']);
    expect(timeline.series?.[0].say).toBe(
      'P1: 3 brews, at most 2 (12.03.2026).',
    );
    expect(timeline.series?.[1].say).toBe('M: 1 brew, at most 1 (11.03.2026).');
    expect(
      timeline.series?.map((one) => one.columns.map((c) => c.height)),
    ).toEqual([
      [50, 0, 100],
      [0, 50, 0],
    ]);
    expect(timeline.axis?.map((label) => label.text)).toEqual([
      '10 Mar',
      '11',
      '12',
    ]);
    expect(timeline.table).toEqual({
      head: ['Day', 'P1', 'M'],
      rows: [
        { label: '10.03.2026', cells: [{ shown: '1' }, { shown: '0' }] },
        { label: '11.03.2026', cells: [{ shown: '0' }, { shown: '1' }] },
        { label: '12.03.2026', cells: [{ shown: '2' }, { shown: '0' }] },
      ],
    });
  });

  it('names the weeks by their number', () => {
    const weeks = [day('2026-03-02'), day('2026-03-09')];
    const stats: WindowStats = {
      ...STATS,
      timeline: {
        at: weeks,
        profiles: [{ profile: 'P1', counts: [1, 2], total: 3, top: 1 }],
        total: 3,
      },
    };
    const timeline = cards(stats, 'WEEKLY')[1];
    expect(timeline.table?.head[0]).toBe('Week');
    expect(timeline.table?.rows.map((row) => row.label)).toEqual([
      'W10',
      'W11',
    ]);
    expect(timeline.axis?.map((label) => label.text)).toEqual(['W10', 'W11']);
    expect(timeline.say).toBe('3 brews with one brew profile from W10 to W11.');
  });

  for (const segment of ['MONTHLY', 'ALL_TIME'] as const) {
    it(`names the months of the ${segment} window as the statistics do`, () => {
      const months = [day('2025-12-01'), day('2026-01-01'), day('2026-02-01')];
      const stats: WindowStats = {
        ...STATS,
        timeline: {
          at: months,
          profiles: [{ profile: 'P1', counts: [1, 0, 2], total: 3, top: 2 }],
          total: 3,
        },
      };
      const timeline = cards(stats, segment)[1];
      expect(timeline.table?.head[0]).toBe('Month');
      expect(timeline.table?.rows.map((row) => row.label)).toEqual([
        'December 2025',
        'January 2026',
        'February 2026',
      ]);
      expect(timeline.axis?.[0].text).toBe('Dec 2025');
    });
  }

  it('shows water against beverage per profile, the ratio in the sentence and the table', () => {
    const card = cards()[2];
    expect(card.say).toBe(
      '2 brew profiles, ratio between 1 to 1.09 (M) and 1 to 1.39 (P1).',
    );
    expect(
      card.bars?.rows.map((bar) => [bar.label, bar.shown, bar.width]),
    ).toEqual([
      ['P1', '50\u00a0ml / 36\u00a0g', 72],
      ['M', '33\u00a0ml / 30.2\u00a0g', 92],
    ]);
    expect(card.bars?.rows[0].say).toBe(
      ', water 50\u00a0ml, beverage 36\u00a0g, ratio 1 to 1.39',
    );
    expect(card.table).toEqual({
      head: [
        'Brew profile',
        'Avg Water Intake (mL)',
        'Avg Beverage Weight (g)',
        'Ratio (beverage : water)',
      ],
      rows: [
        {
          label: 'P1',
          cells: [
            { shown: '50\u00a0ml' },
            { shown: '36\u00a0g' },
            { shown: '1\u00a0:\u00a01.39', said: '1 to 1.39' },
          ],
        },
        {
          label: 'M',
          cells: [
            { shown: '33\u00a0ml' },
            { shown: '30.2\u00a0g' },
            { shown: '1\u00a0:\u00a01.09', said: '1 to 1.09' },
          ],
        },
      ],
    });
  });

  it('holds a missing beverage and ratio as not recorded and leaves them out of the span', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: averages(
        ['P1', 'P2', 'M'],
        [50, 40, 33],
        [36, 0, 30.2],
        [1.39, 0, 1.09],
      ),
    };
    const card = cards(stats)[2];
    expect(card.say).toBe(
      '3 brew profiles, ratio between 1 to 1.09 (M) and 1 to 1.39 (P1).',
    );
    expect(card.bars?.rows[1].shown).toBe('40\u00a0ml / –');
    expect(card.bars?.rows[1].width).toBe(0);
    expect(card.bars?.rows[1].say).toBe(
      ', water 40\u00a0ml, beverage not recorded, ratio not recorded',
    );
    expect(card.table?.rows[1].cells).toEqual([
      { shown: '40\u00a0ml' },
      { shown: '–', said: 'not recorded' },
      { shown: '–', said: 'not recorded' },
    ]);
  });

  it('says only how many profiles there are without two different ratios', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: averages(['P1', 'M'], [50, 33], [0, 30.2], [0, 1.09]),
    };
    expect(cards(stats)[2].say).toBe('2 brew profiles.');
  });

  it('says once when every profile has the same ratio', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: averages(['P1', 'M'], [50, 25], [36, 18], [1.39, 1.39]),
    };
    expect(cards(stats)[2].say).toBe(
      '2 brew profiles, all with ratio 1 to 1.39.',
    );
  });

  it('says the averages of a single profile in the sentence', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: averages(['P1'], [50], [36], [1.39]),
    };
    expect(cards(stats)[2].say).toBe(
      'P1: on average water 50\u00a0ml, beverage 36\u00a0g, ratio 1 to 1.39.',
    );
  });

  it('keeps an empty bar for a profile without water', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: averages(['P1'], [0], [36], [0]),
    };
    expect(cards(stats)[2].bars?.rows[0].width).toBe(0);
  });

  it('says that a window without brews has nothing to show, without a picture or table', () => {
    expect(cards(EMPTY).length).toBe(3);
    for (const card of cards(EMPTY)) {
      expect(card.say).toBe('No data for this period.');
      expect(card.bars).toBeUndefined();
      expect(card.series).toBeUndefined();
      expect(card.table).toBeUndefined();
    }
  });

  it('says the cards in German with German numbers', () => {
    const german = cards(STATS, 'WEEKLY', textsOf(de, 'de'));
    expect(german[0].say).toBe(
      '4 Brühungen: 2 perfekt, 1 exzellent, 0 gut, 1 daneben.',
    );
    expect(german[1].table?.head[0]).toBe('Woche');
    expect(german[1].table?.rows[0].label).toBe('KW 11');
    expect(german[2].say).toBe(
      '2 Brühprofile, Verhältnis zwischen 1 zu 1,09 (M) und 1 zu 1,39 (P1).',
    );
    expect(german[2].bars?.rows[1].shown).toBe('33\u00a0ml / 30,2\u00a0g');
  });

  it('writes the tiles with the decimals and grouping of the language', () => {
    const totals = {
      count: 12345,
      averageOffset: 0.4,
      hitRate: 75,
      waterIntake: 183,
      liquidProduced: 1384.5,
      averageTime: 26,
    };
    expect(shotTiles('en', totals)).toEqual({
      count: '12,345',
      averageOffset: '0.40g',
      hitRate: '75.0%',
      averageTime: '26.0s',
      water: '0.18 L',
      liquid: '1.38 kg',
    });
    expect(shotTiles('de', totals).count).toBe('12.345');
    expect(shotTiles('de', totals).liquid).toBe('1,38 kg');
  });
});
