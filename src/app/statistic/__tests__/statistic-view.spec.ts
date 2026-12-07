import moment from 'moment';

import en from '../../../assets/i18n/en.json';
import {
  BarsData,
  ColumnsData,
  HistoryData,
} from '../../../stores/statistics/statistic.store';
import {
  chartView,
  generalValue,
  rangeHint,
  StatisticTexts,
  ViewContext,
  words,
} from '../statistic-view';

const at = (date: string) => moment(date).unix();

/** The English texts, as the translate service fills them in. */
const texts: StatisticTexts = {
  language: 'en',
  dateFormat: 'DD.MM.YYYY',
  translate: (key, params = {}) => {
    const text = key
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)?.[part],
        en,
      );
    return typeof text === 'string'
      ? text.replace(
          /{{\s*(\w+)\s*}}/g,
          (_, name: string) => `${params[name] as string | number}`,
        )
      : key;
  },
};

function context(fields: Partial<ViewContext> = {}): ViewContext {
  return {
    texts,
    range: { mode: 'ALL', start: null, end: null },
    active: false,
    beans: () => 41,
    ratingMax: 5,
    brewDays: () => [],
    now: at('2026-03-15T12:00:00'),
    ...fields,
  };
}

const COUNTRIES: BarsData = {
  kind: 'bars',
  category: 'country',
  rows: [
    { label: 'Ethiopia', value: 11 },
    { label: 'Kenya', value: 8 },
    { label: 'Colombia', value: 7 },
    { label: 'Brazil', value: 5 },
    { label: 'Rwanda', value: 4 },
    { label: 'Peru', value: 3 },
    { label: 'Burundi', value: 2 },
    { label: 'Panama', value: 1 },
  ],
};

describe('statistic views', () => {
  let before = 'en';
  beforeAll(() => {
    before = moment.locale();
    moment.locale('en');
  });
  afterAll(() => moment.locale(before));

  it('says the bars in one sentence, shows five and gathers the rest', () => {
    const view = chartView('beans.country', COUNTRIES, context());

    expect(view.title).toBe('Beans by Country');
    expect(view.say).toBe(
      '41 beans from 8 countries, most from Ethiopia (11).',
    );
    expect(view.bars?.rows.length).toBe(5);
    expect(view.bars?.rows[0]).toEqual({
      key: '0',
      label: 'Ethiopia',
      shown: '11',
      star: false,
      say: ', 11 beans',
      width: 100,
    });
    expect(view.bars?.rest).toBe('3 more countries, 6 beans together');
    expect(view.tableMore).toBe('all 8 countries');
    expect(view.table?.head).toEqual(['Country', 'Count']);
    expect(view.table?.rows.length).toBe(8);
  });

  it('counts the available beans in the sentence when they are chosen', () => {
    const view = chartView(
      'beans.country',
      { ...COUNTRIES, rows: COUNTRIES.rows.slice(0, 1) },
      context({ active: true, beans: () => 1 }),
    );
    expect(view.say).toBe('1 available bean from one country: Ethiopia.');
    expect(view.bars?.rest).toBeUndefined();
    expect(view.tableMore).toBeUndefined();
  });

  it('shows a rating as a star and its number, said only once with its scale', () => {
    const view = chartView(
      'beans.ratingByCountry',
      {
        kind: 'bars',
        category: 'rating',
        rows: [
          { label: 'Kenya', value: 4.44 },
          { label: 'Peru', value: 2.5 },
        ],
      },
      context(),
    );
    expect(view.say).toBe(
      'Rated in 2 countries, best Kenya with 4.4 of 5 stars.',
    );
    expect(view.bars?.rows[0]).toEqual(
      jasmine.objectContaining({
        shown: '4.4',
        star: true,
        say: ', 4.4 of 5 stars',
        width: 88,
      }),
    );
    expect(view.table?.head).toEqual(['Country', 'Rating (of 5)']);
  });

  it('names a method that is gone "Not found" and counts its brews', () => {
    const view = chartView(
      'preps.usage',
      {
        kind: 'bars',
        category: 'preparation',
        rows: [
          { label: 'V60', value: 7 },
          { label: '', value: 2 },
        ],
      },
      context(),
    );
    expect(view.say).toBe('9 brews with 2 preparations, most with V60 (7).');
    expect(view.bars?.rows[1].label).toBe('Not found');
    expect(view.bars?.rows[1].say).toBe(', 2 brews');
  });

  it('says that there is nothing, without picture and table', () => {
    const view = chartView(
      'beans.roaster',
      { kind: 'bars', category: 'roaster', rows: [] },
      context(),
    );
    expect(view.say).toBe('Nothing for this in the period.');
    expect(view.table).toBeUndefined();
  });

  describe('columns', () => {
    const months: ColumnsData = {
      kind: 'columns',
      unit: 'month',
      quantity: 'brews',
      points: [
        { at: at('2026-01-05T10:00:00'), value: 61 },
        { at: at('2026-02-05T10:00:00'), value: 112 },
        { at: at('2026-03-05T10:00:00'), value: 2 },
      ],
    };

    it('marks only the highest and the last value and says the series', () => {
      const view = chartView('brews.total', months, context());
      expect(view.say).toBe(
        '175 brews in 3 months, most in February 2026 (112); last in March 2026 2.',
      );
      expect(view.columns).toEqual([
        { height: 54, mark: undefined },
        { height: 100, mark: '112' },
        { height: 2, mark: '2' },
      ]);
      expect(view.axis).toEqual(['Jan', 'Feb', 'Mar']);
      expect(view.table?.rows[1]).toEqual({
        label: 'February 2026',
        cells: [{ shown: '112' }],
      });
    });

    it('writes litres and grams out for screen readers', () => {
      const view = chartView(
        'brews.quantity',
        {
          ...months,
          quantity: 'litres',
          points: [{ at: months.points[0].at, value: 0.25 }],
        },
        context(),
      );
      expect(view.say).toBe('0.25 litres, all in January 2026.');
      expect(view.table?.head).toEqual(['Month', 'Quantity']);
      expect(view.table?.rows[0].cells[0]).toEqual({
        shown: '0.25\u00a0l',
        said: '0.25 litres',
      });
    });

    it('lists the brews per day in the table, by month from 62 days on', () => {
      const days = [
        { at: at('2025-12-01T10:00:00'), count: 4 },
        { at: at('2026-03-10T10:00:00'), count: 2 },
      ];
      const perDay: ColumnsData = {
        kind: 'columns',
        unit: 'day',
        quantity: 'brews',
        points: days.map((day) => ({ at: day.at, value: day.count })),
      };
      const view = chartView(
        'brews.perDay',
        perDay,
        context({ brewDays: () => days }),
      );
      expect(view.say).toBe(
        '6 brews on 2 days, most on 01.12.2025 (4); last on 10.03.2026 2.',
      );
      expect(view.table?.head).toEqual(['Month', 'Count', 'Mean per day']);
      expect(view.table?.rows[0]).toEqual({
        label: 'December 2025',
        cells: [{ shown: '4' }, { shown: '0.1' }],
      });

      const short = chartView(
        'brews.perDay',
        perDay,
        context({ brewDays: () => days.slice(1) }),
      );
      expect(short.table?.head).toEqual(['Day', 'Count']);
      expect(short.table?.rows[0].label).toBe('10.03.2026');
    });

    it('has no picture without data', () => {
      const view = chartView(
        'mills.ground',
        { ...months, quantity: 'grams', points: [] },
        context(),
      );
      expect(view.columns).toBeUndefined();
      expect(view.table).toBeUndefined();
      expect(view.say).toBe('Nothing for this in the period.');
    });
  });

  describe('history', () => {
    const history: HistoryData = {
      kind: 'history',
      category: 'mill',
      at: [at('2026-01-05T10:00:00'), at('2026-02-05T10:00:00')],
      series: [
        { label: 'Niche', values: [1, 0] },
        { label: 'Comandante', values: [2, 3] },
      ],
    };

    it('shows a small series per grinder on one scale, with a table of all', () => {
      const view = chartView('mills.timeline', history, context());
      expect(view.say).toBe(
        '6 brews with 2 grinders, most with Comandante (5).',
      );
      expect(view.series?.map((one) => one.name)).toEqual([
        'Niche',
        'Comandante',
      ]);
      expect(view.series?.[0].columns[0].height).toBe(33);
      expect(view.series?.[1].say).toBe(
        'Comandante: 5 brews in 2 months, most in February 2026 (3); last in February 2026 3.',
      );
      expect(view.table?.head).toEqual(['Month', 'Niche', 'Comandante']);
      expect(view.table?.rows[1]).toEqual({
        label: 'February 2026',
        cells: [{ shown: '0' }, { shown: '3' }],
      });
    });

    it('says that there is nothing without grinders', () => {
      const view = chartView(
        'mills.timeline',
        { ...history, series: [] },
        context(),
      );
      expect(view.series).toBeUndefined();
      expect(view.say).toBe('Nothing for this in the period.');
    });
  });

  describe('the numbers of General', () => {
    it('writes the units out for screen readers', () => {
      expect(generalValue(texts, 'general.ground', 0.15, '€')).toEqual({
        id: 'general.ground',
        label: 'Total beans ground',
        shown: '0.15\u00a0kg',
        said: '0.15 kilograms',
      });
      expect(generalValue(texts, 'general.quantity', 1, '€').said).toBe(
        '1 litre',
      );
      expect(generalValue(texts, 'general.time', 3720, '€')).toEqual(
        jasmine.objectContaining({
          shown: '1 h 2 min',
          said: '1 hour 2 minutes',
        }),
      );
      expect(generalValue(texts, 'general.money', 56.5, '€')).toEqual(
        jasmine.objectContaining({ shown: '56.5\u00a0€' }),
      );
      expect(generalValue(texts, 'general.cups', 1284, '€').shown).toBe(
        '1,284',
      );
    });
  });

  describe('rangeHint', () => {
    const now = at('2026-03-15T12:00:00');

    it('says what each period means today', () => {
      expect(
        rangeHint(
          texts,
          { mode: 'ALL', start: null, end: null },
          now,
          at('2019-03-02T10:00:00'),
        ),
      ).toBe('since March 2019');
      expect(
        rangeHint(
          texts,
          { mode: 'ALL', start: null, end: null },
          now,
          undefined,
        ),
      ).toBe('');
      expect(
        rangeHint(
          texts,
          { mode: 'THIS_MONTH', start: 0, end: 0 },
          now,
          undefined,
        ),
      ).toBe('March 2026');
      expect(
        rangeHint(
          texts,
          { mode: 'LAST_MONTH', start: 0, end: 0 },
          now,
          undefined,
        ),
      ).toBe('February 2026');
      expect(
        rangeHint(
          texts,
          { mode: 'THIS_YEAR', start: 0, end: 0 },
          now,
          undefined,
        ),
      ).toBe('2026');
      expect(
        rangeHint(
          texts,
          {
            mode: 'CUSTOM',
            start: at('2026-11-01T00:00:00'),
            end: at('2026-11-30T23:59:59'),
          },
          now,
          undefined,
        ),
      ).toBe('01.11.2026 to 30.11.2026');
    });
  });

  it('fills in texts within texts and formats their numbers', () => {
    expect(
      words(texts, {
        key: 'STATISTIC_REST_COUNTRY_OTHER',
        params: {
          count: 1200,
          total: { key: 'STATISTIC_QTY_BEANS_OTHER', params: { count: 2.5 } },
        },
      }),
    ).toBe('1,200 more countries, 2.5 beans together');
  });
});
