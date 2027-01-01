import moment from 'moment';

import 'moment/locale/de';
import 'moment/locale/fr';
import 'moment/locale/ja';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import fr from '../../../assets/i18n/fr.json';
import ja from '../../../assets/i18n/ja.json';
import {
  BarsData,
  ColumnsData,
  HistoryData,
} from '../../../stores/statistics/statistic.store';
import { fileTranslator } from '../../../test-utils/translator';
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
          // As ngx-translate does, a placeholder without a value stays.
          (match, name: string) =>
            params[name] === undefined
              ? match
              : `${params[name] as string | number}`,
        )
      : key;
  },
};

const german: StatisticTexts = {
  language: 'de',
  dateFormat: 'DD.MM.YYYY',
  translate: fileTranslator(de),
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

  it('counts only the beans with a value and names the others in a sentence of their own', () => {
    const three: BarsData = {
      kind: 'bars',
      category: 'country',
      rows: [
        { label: 'Ethiopia', value: 1 },
        { label: 'Kenya', value: 1 },
        { label: 'Colombia', value: 1 },
      ],
      without: 13,
    };
    const view = chartView(
      'beans.country',
      three,
      context({ beans: () => 16 }),
    );
    expect(view.say).toBe(
      '3 beans from 3 countries. 13 beans without a country.',
    );
    expect(view.table?.rows.map((row) => row.label)).toEqual([
      'Ethiopia',
      'Kenya',
      'Colombia',
    ]);
    expect(
      chartView(
        'beans.roaster',
        {
          kind: 'bars',
          category: 'roaster',
          rows: [{ label: 'North', value: 2 }],
          without: 1,
        },
        context({ active: true, beans: () => 3 }),
      ).say,
    ).toBe(
      '2 available beans from one roaster: North. 1 available bean without a roaster.',
    );
    expect(
      chartView(
        'beans.processing',
        { kind: 'bars', category: 'processing', rows: [], without: 16 },
        context({ beans: () => 16 }),
      ).say,
    ).toBe('16 beans without a processing method.');
    expect(
      chartView(
        'beans.processing',
        { kind: 'bars', category: 'processing', rows: [], without: 9 },
        context({ active: true, beans: () => 9 }),
      ).say,
    ).toBe('9 available beans without a processing method.');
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

  it('shows a rating of a scale above 5 as points without a star', () => {
    const view = chartView(
      'beans.ratingByCountry',
      {
        kind: 'bars',
        category: 'rating',
        rows: [
          { label: 'Kenya', value: 8.54 },
          { label: 'Peru', value: 6 },
        ],
      },
      context({ ratingMax: 10 }),
    );
    expect(view.say).toBe('Rated in 2 countries, best Kenya with 8.5 of 10.');
    expect(view.bars?.rows[0]).toEqual(
      jasmine.objectContaining({
        shown: '8.5/10',
        star: false,
        say: ', 8.5 of 10',
        width: 85,
      }),
    );
    expect(view.table?.head).toEqual(['Country', 'Rating (of 10)']);
  });

  it('gathers more than five rated countries without a sum', () => {
    const view = chartView(
      'beans.ratingByCountry',
      {
        kind: 'bars',
        category: 'rating',
        rows: COUNTRIES.rows.map((row) => ({ ...row, value: 4 })),
      },
      context(),
    );
    expect(view.bars?.rest).toBe('3 more countries');
    expect(view.tableMore).toBe('all 8 countries');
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
    expect(view.say).toBe('No data for this period.');
    expect(view.table).toBeUndefined();
  });

  it('says that the available beans have nothing, as the period does not count there', () => {
    const empty: BarsData = { kind: 'bars', category: 'country', rows: [] };
    expect(
      chartView('beans.country', empty, context({ active: true })).say,
    ).toBe('Nothing for this among the available beans.');
    expect(
      chartView(
        'preps.usage',
        { ...empty, category: 'preparation' },
        context({ active: true }),
      ).say,
    ).toBe('No data for this period.');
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
      total: 175,
    };

    it('marks only the highest and the last value and says the series, the running month "so far"', () => {
      const view = chartView('brews.total', months, context());
      expect(view.say).toBe(
        '175 brews of 2026, most in February (112); 2 so far in March.',
      );
      expect(view.dense).toBeFalse();
      expect(view.columns?.map((column) => column.height)).toEqual([
        54, 100, 2,
      ]);
      expect(
        view.columns?.map((column) => [
          column.mark?.text,
          column.mark?.normal.at,
        ]),
      ).toEqual([
        [undefined, undefined],
        ['112', 100],
        ['2', 2],
      ]);
      expect(view.axis?.map((label) => label.text)).toEqual([
        'Jan',
        'Feb',
        'Mar',
      ]);
      expect(view.table?.head).toEqual(['Month 2026', 'Count']);
      expect(view.table?.rows[1]).toEqual({
        label: 'February',
        cells: [{ shown: '112' }],
      });
    });

    it('names the year of each month across years', () => {
      const view = chartView(
        'brews.total',
        {
          ...months,
          points: [
            { at: at('2025-12-05T10:00:00'), value: 4 },
            { at: at('2026-01-05T10:00:00'), value: 1 },
          ],
          total: 5,
        },
        context(),
      );
      expect(view.say).toBe(
        '5 brews, most in December 2025 (4); 1 in January 2026.',
      );
      expect(view.table?.head).toEqual(['Month', 'Count']);
    });

    it('says the total of the whole period, of all time also of the months not shown', () => {
      const view = chartView(
        'brews.quantity',
        {
          ...months,
          quantity: 'litres',
          points: [
            { at: at('2025-12-05T10:00:00'), value: 0.5 },
            { at: at('2026-01-05T10:00:00'), value: 0.25 },
          ],
          total: 12.5,
        },
        context(),
      );
      expect(view.say).toBe(
        '12.5 litres, most in December 2025 (0.5 litres); 0.25 litres in January 2026.',
      );
    });

    it('says the last value once when it is the highest', () => {
      const view = chartView(
        'brews.total',
        { ...months, points: months.points.slice(0, 2), total: 173 },
        context(),
      );
      expect(view.say).toBe(
        '173 brews of 2026, most in February (112), the last month.',
      );
    });

    it('sets the value of a column above the neighbours its label reaches over', () => {
      const values = [
        400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1376.5, 950, 416,
      ];
      const view = chartView(
        'mills.ground',
        {
          ...months,
          quantity: 'grams',
          points: values.map((value, index) => ({
            at: moment('2026-01-05T10:00:00').add(index, 'months').unix(),
            value,
          })),
          total: values.reduce((sum, value) => sum + value, 0),
        },
        context(),
      );
      const marked = view.columns?.filter((column) => column.mark);
      expect(
        marked?.map((column) => [
          column.height,
          column.mark?.text,
          column.mark?.normal,
        ]),
      ).toEqual([
        [100, '1.38\u00a0kg', { at: 100, align: 'center', raised: false }],
        // It would run into the highest: one line above it.
        [30, '416\u00a0g', { at: 100, align: 'end', raised: true }],
      ]);
    });

    it('says grams from one kilogram on in kilograms, as General does', () => {
      const view = chartView(
        'mills.ground',
        {
          ...months,
          quantity: 'grams',
          points: [
            { at: months.points[0].at, value: 416 },
            { at: months.points[1].at, value: 1376.5 },
          ],
          total: 1792.5,
        },
        context(),
      );
      expect(view.say).toBe(
        '1.79 kilograms of 2026, most in February (1.38 kilograms), the last month.',
      );
      expect(view.columns?.[1].mark?.text).toBe('1.38\u00a0kg');
      expect(view.table?.rows.map((row) => row.cells[0])).toEqual([
        { shown: '416\u00a0g', said: '416 grams' },
        { shown: '1.38\u00a0kg', said: '1.38 kilograms' },
      ]);
    });

    it('draws many columns without gaps, so the last one stays in the card', () => {
      const days: ColumnsData = {
        kind: 'columns',
        unit: 'day',
        quantity: 'brews',
        points: Array.from({ length: 120 }, (_, day) => ({
          at: moment('2026-01-01T10:00:00').add(day, 'days').unix(),
          value: 1,
        })),
        total: 120,
      };
      const view = chartView('brews.perDay', days, context());
      expect(view.dense).toBeTrue();
      expect(view.columns?.length).toBe(120);
      expect(view.columns?.[119].mark?.text).toBe('1');
    });

    it('labels the days by their number and names the month where it changes, every other one spare', () => {
      const days: ColumnsData = {
        kind: 'columns',
        unit: 'day',
        quantity: 'brews',
        points: Array.from({ length: 10 }, (_, day) => ({
          at: moment('2026-01-27T10:00:00').add(day, 'days').unix(),
          value: 1,
        })),
        total: 10,
      };
      const axis = chartView('brews.perDay', days, context()).axis ?? [];
      expect(axis.filter((label) => label.text !== '')).toEqual([
        { text: 'Jan\u00a027', spare: false },
        { text: '30', spare: true },
        { text: 'Feb\u00a02', spare: false },
        { text: '5', spare: true },
      ]);
    });

    it('writes the days of a German chart as ordinals over the change of month', () => {
      const before = moment.locale();
      moment.locale('de');
      try {
        const days: ColumnsData = {
          kind: 'columns',
          unit: 'day',
          quantity: 'brews',
          points: Array.from({ length: 5 }, (_, day) => ({
            at: moment('2026-10-29T10:00:00').add(day, 'days').unix(),
            value: 1,
          })),
          total: 5,
        };
        const axis =
          chartView('brews.perDay', days, context({ texts: german })).axis ??
          [];
        expect(axis.map((label) => label.text)).toEqual([
          '29.\u00a0Okt.',
          '',
          '31.',
          '',
          '2.\u00a0Nov.',
        ]);
        const later = { ...days, points: days.points.slice(3) };
        expect(
          chartView(
            'brews.perDay',
            later,
            context({ texts: german }),
          ).axis?.map((label) => label.text),
        ).toEqual(['1.\u00a0Nov.', '2.']);
      } finally {
        moment.locale(before);
      }
    });

    it('writes the first day of a chart in the order of the other languages', () => {
      const before = moment.locale();
      try {
        for (const [language, file, first] of [
          ['fr', fr, '1\u00a0mars'],
          ['ja', ja, '3月1日'],
        ] as const) {
          moment.locale(language);
          const translate = fileTranslator({ ...en, ...file });
          const days: ColumnsData = {
            kind: 'columns',
            unit: 'day',
            quantity: 'brews',
            points: [
              { at: at('2026-03-01T10:00:00'), value: 1 },
              { at: at('2026-03-02T10:00:00'), value: 1 },
            ],
            total: 2,
          };
          expect(
            chartView(
              'brews.perDay',
              days,
              context({
                texts: { language, dateFormat: 'DD.MM.YYYY', translate },
              }),
            ).axis?.map((label) => label.text),
          )
            .withContext(language)
            .toEqual([first, '2']);
        }
      } finally {
        moment.locale(before);
      }
    });

    it('sets the months of several years as far apart as their labels need, none past the end', () => {
      const values = Array.from({ length: 72 }, (_, month): number =>
        month === 70 ? 300 : month % 10 === 0 ? 0 : month === 3 ? 1 : 100,
      );
      const view = chartView(
        'brews.total',
        {
          ...months,
          points: values.map((value, month) => ({
            at: moment('2020-12-05T10:00:00').add(month, 'months').unix(),
            value,
          })),
          total: values.reduce((sum, value) => sum + value, 0),
        },
        context(),
      );
      expect(
        view.axis?.flatMap((label, index) =>
          label.text === '' ? [] : [[index, label.text, label.spare]],
        ),
      ).toEqual([
        [0, 'Dec 2020', false],
        [24, 'Dec 2022', true],
        [48, 'Dec 2024', true],
      ]);
      // An empty month has no column, the smallest one at least 2.
      expect(view.columns?.[10].height).toBe(0);
      expect(view.columns?.[3].height).toBe(2);
    });

    it('names the last month up to the end where a label there would run past it', () => {
      const monthly = (count: number) =>
        chartView(
          'brews.total',
          {
            ...months,
            points: Array.from({ length: count }, (_, month) => ({
              at: moment('2022-01-05T10:00:00').add(month, 'months').unix(),
              value: 1,
            })),
            total: count,
          },
          context(),
        ).axis?.flatMap((label, index) =>
          label.text === '' ? [] : [{ index, ...label }],
        );

      expect(monthly(59)).toEqual([
        { index: 0, text: 'Jan 2022', spare: false },
        { index: 21, text: 'Oct 2023', spare: true },
        { index: 58, text: 'Nov 2026', spare: true, isEnd: true },
      ]);
      // No label reaches into the next one or past the end, however long the series is.
      for (let count = 2; count <= 180; count++) {
        const width = (text: string) => (text.length * count) / 28;
        let taken = 0;
        for (const { index, text, isEnd } of monthly(count) ?? []) {
          const from = isEnd ? count - width(text) : index;
          expect(from)
            .withContext(`${text} of ${count}`)
            .toBeGreaterThanOrEqual(taken - 1);
          taken = from + width(text);
        }
        expect(taken)
          .withContext(`${count}`)
          .toBeLessThanOrEqual(count + 0.001);
        expect(taken)
          .withContext(`${count}`)
          .toBeGreaterThan(count * 0.6);
      }
    });

    it('spreads the other days evenly before a short label at the end', () => {
      const before = moment.locale();
      moment.locale('de');
      try {
        const axis = chartView(
          'brews.perDay',
          {
            ...months,
            unit: 'day',
            points: Array.from({ length: 30 }, (_, day) => ({
              at: moment('2026-11-01T10:00:00').add(day, 'days').unix(),
              value: 1,
            })),
            total: 30,
          },
          context({ texts: german }),
        ).axis;
        expect(
          axis?.flatMap((label, index) => (label.text === '' ? [] : [index])),
        ).toEqual([0, 9, 18, 29]);
      } finally {
        moment.locale(before);
      }
    });

    it('writes litres and grams out for screen readers', () => {
      const view = chartView(
        'brews.quantity',
        {
          ...months,
          quantity: 'litres',
          points: [{ at: months.points[0].at, value: 0.25 }],
          total: 0.25,
        },
        context(),
      );
      expect(view.say).toBe('0.25 litres of 2026, all in January.');
      expect(view.table?.head).toEqual(['Month 2026', 'Quantity']);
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
        total: 6,
      };
      const view = chartView(
        'brews.perDay',
        perDay,
        context({ brewDays: () => days }),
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

    it('says of all time the mean and the highest day of the month drawn, of a period its days with brews', () => {
      const days = [
        { at: at('2025-06-01T10:00:00'), count: 5 },
        { at: at('2026-02-10T10:00:00'), count: 2 },
      ];
      const february = (start: string, length: number): ColumnsData => ({
        kind: 'columns',
        unit: 'day',
        quantity: 'brews',
        points: Array.from({ length }, (_, day) => ({
          at: moment(start).add(day, 'days').unix(),
          value: day === 9 ? 2 : day === 10 ? 1 : 0,
        })),
        total: 7,
      });
      const say = (data: ColumnsData, fields: Partial<ViewContext> = {}) =>
        chartView(
          'brews.perDay',
          data,
          context({ brewDays: () => days, ...fields }),
        ).say;

      expect(say(february('2026-02-01T00:00:00', 28))).toBe(
        'February 2026, the last full month: on average 0.1 brews a day, at most 2.',
      );
      expect(say(february('2026-03-01T00:00:00', 15))).toBe(
        'March 2026 so far: on average 0.2 brews a day, at most 2.',
      );
      expect(say(february('2026-01-01T00:00:00', 31))).toBe(
        'January 2026: on average 0.1 brews a day, at most 2.',
      );
      expect(
        say(february('2026-02-01T00:00:00', 28), {
          range: {
            mode: 'CUSTOM',
            start: at('2025-06-01T00:00:00'),
            end: null,
          },
        }),
      ).toBe(
        '7 brews on 2 days, most on 01.06.2025 (5); last 2 on 10.02.2026.',
      );
    });

    it('names the year below the months where it changes, across years', () => {
      const view = chartView(
        'brews.total',
        {
          ...months,
          points: Array.from({ length: 20 }, (_, month) => ({
            at: moment('2025-01-01T00:00:00').add(month, 'months').unix(),
            value: 1,
          })),
          total: 20,
        },
        context(),
      );
      expect(
        view.axis
          ?.filter((label) => label.text !== '')
          .map((label) => label.text),
      ).toEqual(['Jan 2025', 'Aug', 'Mar 2026']);
    });

    it('has no picture without data', () => {
      const view = chartView(
        'mills.ground',
        { ...months, quantity: 'grams', points: [], total: 0 },
        context(),
      );
      expect(view.columns).toBeUndefined();
      expect(view.table).toBeUndefined();
      expect(view.say).toBe('No data for this period.');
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
        '2 grinders of 2026, most with Comandante in February (3).',
      );
      expect(view.series?.map((one) => one.name)).toEqual([
        'Niche',
        'Comandante',
      ]);
      expect(view.series?.[0].columns[0].height).toBe(33);
      expect(view.series?.[1].say).toBe(
        'Comandante: 5 brews of 2026, most in February (3), the last month.',
      );
      expect(view.table?.head).toEqual(['Month 2026', 'Niche', 'Comandante']);
      expect(view.table?.rows[1]).toEqual({
        label: 'February',
        cells: [{ shown: '0' }, { shown: '3' }],
      });
    });

    it('says the month of one grinder by its name', () => {
      const view = chartView(
        'mills.timeline',
        { ...history, series: history.series.slice(1) },
        context(),
      );
      expect(view.say).toBe(
        '1 grinder of 2026: Comandante, most in February (3).',
      );
    });

    it('says that there is nothing without grinders', () => {
      const view = chartView(
        'mills.timeline',
        { ...history, series: [] },
        context(),
      );
      expect(view.series).toBeUndefined();
      expect(view.say).toBe('No data for this period.');
    });
  });

  describe('the numbers of General', () => {
    it('writes the units out for screen readers', () => {
      expect(generalValue(texts, 'general.ground', 0.15, 'EUR')).toEqual({
        id: 'general.ground',
        label: 'Total beans ground',
        shown: '0.15\u00a0kg',
        said: '0.15 kilograms',
      });
      expect(generalValue(texts, 'general.quantity', 1, 'EUR').said).toBe(
        '1 litre',
      );
      expect(generalValue(texts, 'general.quantity', 0.9996, 'EUR')).toEqual(
        jasmine.objectContaining({ shown: '1\u00a0l', said: '1 litre' }),
      );
      expect(generalValue(texts, 'general.ground', 1.4448, 'EUR')).toEqual(
        jasmine.objectContaining({
          shown: '1.44\u00a0kg',
          said: '1.44 kilograms',
        }),
      );
      expect(generalValue(texts, 'general.time', 3720, 'EUR')).toEqual(
        jasmine.objectContaining({
          shown: '1 h 2 min',
          said: '1 hour 2 minutes',
        }),
      );
      expect(generalValue(texts, 'general.money', 56.5, 'EUR')).toEqual(
        jasmine.objectContaining({ shown: '56.50\u00a0€' }),
      );
      expect(generalValue(german, 'general.money', 186.4, 'EUR').shown).toBe(
        '186,40\u00a0€',
      );
      expect(generalValue(german, 'general.money', 1500, 'JPY').shown).toBe(
        '1.500\u00a0¥',
      );
      expect(generalValue(texts, 'general.money', 0, 'EUR').shown).toBe(
        '0.00\u00a0€',
      );
      expect(generalValue(texts, 'general.cups', 1284, 'EUR').shown).toBe(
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
      ).toBe('01.11. to 30.11.2026');
    });

    it('names the year of a custom period once, unless it spans years or the format starts with it', () => {
      const span = (from: string, to: string) => ({
        mode: 'CUSTOM' as const,
        start: at(from),
        end: at(to),
      });
      expect(
        rangeHint(
          texts,
          span('2025-12-01T00:00:00', '2026-01-05T23:59:59'),
          now,
          undefined,
        ),
      ).toBe('01.12.2025 to 05.01.2026');
      expect(
        rangeHint(
          { ...texts, dateFormat: 'MM/DD/YYYY' },
          span('2026-11-01T00:00:00', '2026-11-30T23:59:59'),
          now,
          undefined,
        ),
      ).toBe('11/01 to 11/30/2026');
      expect(
        rangeHint(
          { ...texts, dateFormat: 'YYYY-MM-DD' },
          span('2026-11-01T00:00:00', '2026-11-30T23:59:59'),
          now,
          undefined,
        ),
      ).toBe('2026-11-01 to 2026-11-30');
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
