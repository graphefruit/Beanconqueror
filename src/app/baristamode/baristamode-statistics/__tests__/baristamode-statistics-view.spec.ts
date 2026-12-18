import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import {
  StatsSegment,
  WindowStats,
} from '../../../../stores/baristamode/baristamode-stats-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import { CardView, StatisticTexts } from '../../../statistic/statistic-view';
import { baristaCards } from '../baristamode-statistics-view';

function textsOf(file: object, language: string): StatisticTexts {
  return {
    language,
    dateFormat: 'DD.MM.YYYY',
    translate: fileTranslator(file),
  };
}

const EN = textsOf(en, 'en');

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
    labels: ['10.03', '11.03', '12.03'],
    profiles: [
      { profile: 'P1', counts: [1, 0, 2] },
      { profile: 'M', counts: [0, 1, 0] },
    ],
  },
  averages: {
    profiles: ['P1', 'M'],
    water: [50, 33],
    beverage: [36, 30.2],
    ratio: [1.39, 1.09],
  },
};

const EMPTY: WindowStats = {
  totals: STATS.totals,
  accuracy: [0, 0, 0, 0],
  timeline: { labels: ['10.03', '11.03'], profiles: [] },
  averages: { profiles: [], water: [], beverage: [], ratio: [] },
};

function cards(
  stats = STATS,
  segment: StatsSegment = 'DAILY',
  texts = EN,
): CardView[] {
  return baristaCards(texts, stats, segment);
}

describe('barista statistics views', () => {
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

  it('shows the brews of each profile over the window on one scale', () => {
    const timeline = cards()[1];
    expect(timeline.say).toBe(
      '4 brews with 2 brew profiles from 10.03 to 12.03.',
    );
    expect(timeline.series?.map((one) => one.name)).toEqual(['P1', 'M']);
    expect(timeline.series?.[0].say).toBe('P1: 3 brews, at most 2 (12.03).');
    expect(timeline.series?.[1].say).toBe('M: 1 brew, at most 1 (11.03).');
    expect(
      timeline.series?.map((one) => one.columns.map((c) => c.height)),
    ).toEqual([
      [50, 0, 100],
      [0, 50, 0],
    ]);
    expect(timeline.axis?.map((label) => label.text)).toEqual([
      '10.03',
      '11.03',
      '12.03',
    ]);
    expect(timeline.table).toEqual({
      head: ['Day', 'P1', 'M'],
      rows: [
        { label: '10.03', cells: [{ shown: '1' }, { shown: '0' }] },
        { label: '11.03', cells: [{ shown: '0' }, { shown: '1' }] },
        { label: '12.03', cells: [{ shown: '2' }, { shown: '0' }] },
      ],
    });
  });

  it('says a profile without brews in the window by its count only', () => {
    const stats: WindowStats = {
      ...STATS,
      timeline: {
        labels: STATS.timeline.labels,
        profiles: [
          ...STATS.timeline.profiles,
          { profile: 'P2', counts: [0, 0, 0] },
        ],
      },
    };
    expect(cards(stats)[1].series?.[2].say).toBe('P2: 0 brews.');
  });

  for (const [segment, head] of [
    ['DAILY', 'Day'],
    ['WEEKLY', 'Week'],
    ['MONTHLY', 'Month'],
    ['ALL_TIME', 'Month'],
  ] as const) {
    it(`names the time column of the ${segment} window ${head}`, () => {
      expect(cards(STATS, segment)[1].table?.head[0]).toBe(head);
    });
  }

  it('leaves out labels below many columns so they do not run into each other', () => {
    const labels = Array.from({ length: 19 }, (_, i) => `Mar ${10 + i}`);
    const stats: WindowStats = {
      ...STATS,
      timeline: {
        labels,
        profiles: [{ profile: 'P1', counts: labels.map(() => 1) }],
      },
    };
    const axis = cards(stats, 'ALL_TIME')[1].axis ?? [];
    expect(axis.length).toBe(19);
    const shown = axis.filter((label) => label.text !== '');
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.length).toBeLessThanOrEqual(5);
    expect(axis[0].text).toBe('Mar 10');
  });

  it('shows water against beverage per profile, the ratio in the sentence and the table', () => {
    const averages = cards()[2];
    expect(averages.say).toBe(
      '2 brew profiles, ratio from 1.09 (M) to 1.39 (P1).',
    );
    expect(
      averages.bars?.rows.map((bar) => [bar.label, bar.shown, bar.width]),
    ).toEqual([
      ['P1', '50\u00a0ml / 36\u00a0g', 72],
      ['M', '33\u00a0ml / 30.2\u00a0g', 92],
    ]);
    expect(averages.bars?.rows[0].say).toBe(
      ', 36 grams from 50\u00a0ml of water, ratio 1.39',
    );
    expect(averages.table).toEqual({
      head: [
        'Brew profile',
        'Avg Water Intake (mL)',
        'Avg Beverage Weight (g)',
        'Ratio (Water / Liquid)',
      ],
      rows: [
        {
          label: 'P1',
          cells: [{ shown: '50' }, { shown: '36' }, { shown: '1.39' }],
        },
        {
          label: 'M',
          cells: [{ shown: '33' }, { shown: '30.2' }, { shown: '1.09' }],
        },
      ],
    });
  });

  it('says the averages of a single profile in the sentence', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: {
        profiles: ['P1'],
        water: [50],
        beverage: [36],
        ratio: [1.39],
      },
    };
    expect(cards(stats)[2].say).toBe(
      'P1: on average 36 grams from 50\u00a0ml of water, ratio 1.39.',
    );
  });

  it('keeps an empty bar for a profile without water', () => {
    const stats: WindowStats = {
      ...STATS,
      averages: { profiles: ['P1'], water: [0], beverage: [36], ratio: [0] },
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
    expect(german[2].say).toBe(
      '2 Brühprofile, Verhältnis von 1,09 (M) bis 1,39 (P1).',
    );
    expect(german[2].bars?.rows[1].shown).toBe('33\u00a0ml / 30,2\u00a0g');
  });
});
