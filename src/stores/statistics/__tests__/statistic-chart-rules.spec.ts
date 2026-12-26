import moment from 'moment';

import { IStatisticDateRange } from '../../../services/statistic/statistic-date-range';
import {
  barLength,
  beanStock,
  CHART_SCALES,
  chartSummary,
  countByValue,
  historySummary,
  labelFits,
  markPlaces,
  monthDaysSummary,
  oneYear,
  perDayTable,
  ratingHasStar,
  ratingsByCountry,
  restLine,
  seriesSummary,
  topRows,
} from '../statistic-chart-rules';

const at = (date: string) => moment(date).unix();

const COUNTRIES = [
  { label: 'Ethiopia', value: 11 },
  { label: 'Kenya', value: 8 },
  { label: 'Colombia', value: 7 },
  { label: 'Brazil', value: 5 },
  { label: 'Rwanda', value: 4 },
  { label: 'Peru', value: 3 },
  { label: 'Burundi', value: 2 },
  { label: 'Panama', value: 1 },
];

describe('statistic chart rules', () => {
  describe('countByValue', () => {
    it('counts each entry once per value, the most first, of equal counts the first seen first', () => {
      expect(
        countByValue(
          [['Kenya'], ['Brazil', 'Kenya'], ['Brazil'], ['Peru', 'Peru'], []],
          (values) => values,
        ),
      ).toEqual({
        rows: [
          { label: 'Kenya', value: 2 },
          { label: 'Brazil', value: 2 },
          { label: 'Peru', value: 1 },
        ],
        without: 1,
      });
    });

    it('leaves out empty values and counts the entries without any', () => {
      expect(
        countByValue(
          [
            ['', 'Kenya', ' '],
            ['', null, undefined, ' '],
          ],
          (values) => values,
        ),
      ).toEqual({ rows: [{ label: 'Kenya', value: 1 }], without: 1 });
    });
  });

  describe('barLength', () => {
    it('is the share of the largest in percent, a value over 0 at least 2 so it shows', () => {
      expect(barLength(11, 11)).toBe(100);
      expect(barLength(1, 4)).toBe(25);
      expect(barLength(1, 1000)).toBe(2);
      expect(barLength(0, 4)).toBe(0);
      expect(barLength(3, 0)).toBe(0);
    });
  });

  describe('topRows', () => {
    it('shows five rows and gathers the rest in one line', () => {
      const { top, rest, max } = topRows(COUNTRIES);
      expect(top.map((row) => row.label)).toEqual([
        'Ethiopia',
        'Kenya',
        'Colombia',
        'Brazil',
        'Rwanda',
      ]);
      expect(rest).toEqual({ count: 3, sum: 6 });
      expect(max).toBe(11);
    });

    it('has no rest line with five rows or fewer', () => {
      expect(topRows(COUNTRIES.slice(0, 5)).rest).toBeUndefined();
      expect(topRows([])).toEqual({ top: [], rest: undefined, max: 0 });
    });
  });

  describe('restLine', () => {
    it('names one more value in the singular and several in the plural', () => {
      const total = { key: 'STATISTIC_QTY_BEANS_OTHER', params: { count: 6 } };
      expect(restLine('country', { count: 1, sum: 2 }, total, 'en')).toEqual({
        key: 'STATISTIC_REST_COUNTRY_ONE',
        params: { count: 1, total },
      });
      expect(restLine('country', { count: 3, sum: 6 }, total, 'en')).toEqual({
        key: 'STATISTIC_REST_COUNTRY_OTHER',
        params: { count: 3, total },
      });
    });

    it('names the countries of the ratings without a sum, as ratings add up to nothing', () => {
      expect(restLine('rating', { count: 1 }, undefined, 'en')).toEqual({
        key: 'STATISTIC_REST_RATING_ONE',
        params: { count: 1 },
      });
      expect(restLine('rating', { count: 3 }, undefined, 'en').key).toBe(
        'STATISTIC_REST_RATING_OTHER',
      );
    });
  });

  describe('monthDaysSummary', () => {
    it('says the mean per day and the highest day of the month drawn', () => {
      expect(
        monthDaysSummary([3, 2, 4, 0, 5, 3], 'November 2026', 'last'),
      ).toEqual({
        key: 'STATISTIC_SAY_DAY_MEAN_LAST',
        params: { month: 'November 2026', mean: 2.8, max: 5 },
      });
      expect(monthDaysSummary([1, 0, 0], 'December 2026', 'running').key).toBe(
        'STATISTIC_SAY_DAY_MEAN_NOW',
      );
      expect(monthDaysSummary([1, 1], 'May 2025', 'other').key).toBe(
        'STATISTIC_SAY_DAY_MEAN',
      );
      expect(monthDaysSummary([0, 0], 'May 2025', 'other').key).toBe(
        'STATISTIC_SAY_EMPTY',
      );
    });
  });

  describe('chartSummary', () => {
    const total = { key: 'STATISTIC_QTY_BEANS_OTHER', params: { count: 41 } };

    it('says the whole in one sentence with the largest value', () => {
      expect(chartSummary(COUNTRIES, 'country', total, 'en')).toEqual({
        key: 'STATISTIC_SAY_COUNTRY_OTHER',
        params: { total, count: 8, top: 'Ethiopia', value: 11 },
      });
    });

    it('says a single value in the singular', () => {
      expect(
        chartSummary(
          [{ label: 'Washed', value: 3 }],
          'processing',
          total,
          'en',
        ),
      ).toEqual({
        key: 'STATISTIC_SAY_PROCESSING_ONE',
        params: { total, count: 1, top: 'Washed', value: 3 },
      });
    });

    it('names no largest value when several share it', () => {
      for (const kind of [
        'country',
        'processing',
        'roaster',
        'preparation',
        'mill',
      ] as const) {
        expect(
          chartSummary(
            [
              { label: 'Ethiopia', value: 1 },
              { label: 'Kenya', value: 1 },
              { label: 'Colombia', value: 1 },
            ],
            kind,
            total,
            'en',
          ),
        ).toEqual({
          key: `STATISTIC_SAY_${kind.toUpperCase()}_TIE`,
          params: { total, count: 3, top: 'Ethiopia', value: 1 },
        });
      }
      expect(
        chartSummary(
          [
            { label: 'Kenya', value: 4.4 },
            { label: 'Peru', value: 4.4 },
          ],
          'rating',
          undefined,
          'en',
          5,
        ).key,
      ).toBe('STATISTIC_SAY_RATING_TIE');
    });

    it('says a rating above a scale of 5 in points, of one country and of a tie too', () => {
      expect(ratingHasStar(5)).toBeTrue();
      expect(ratingHasStar(6)).toBeFalse();
      const rating = (rows: { label: string; value: number }[], max: number) =>
        chartSummary(rows, 'rating', undefined, 'en', max).key;

      expect(rating([{ label: 'Kenya', value: 8.5 }], 10)).toBe(
        'STATISTIC_SAY_RATING_POINTS_ONE',
      );
      expect(
        rating(
          [
            { label: 'Kenya', value: 8.5 },
            { label: 'Peru', value: 8.5 },
          ],
          10,
        ),
      ).toBe('STATISTIC_SAY_RATING_POINTS_TIE');
      expect(rating([{ label: 'Kenya', value: 4 }], 5)).toBe(
        'STATISTIC_SAY_RATING_ONE',
      );
      expect(rating([{ label: 'Kenya', value: 5.5 }], 6)).toBe(
        'STATISTIC_SAY_RATING_POINTS_ONE',
      );
    });

    it('says that there is nothing without rows', () => {
      expect(chartSummary([], 'roaster', total, 'en')).toEqual({
        key: 'STATISTIC_SAY_EMPTY',
        params: {},
      });
    });

    it('names the best rating with the highest rating there is', () => {
      expect(
        chartSummary(
          [
            { label: 'Kenya', value: 4.4 },
            { label: 'Peru', value: 3.5 },
          ],
          'rating',
          undefined,
          'en',
          5,
        ),
      ).toEqual({
        key: 'STATISTIC_SAY_RATING_OTHER',
        params: {
          total: undefined,
          count: 2,
          top: 'Kenya',
          value: 4.4,
          max: 5,
        },
      });
    });
  });

  describe('seriesSummary', () => {
    const total = { key: 'STATISTIC_QTY_BREWS_OTHER', params: { count: 995 } };
    const amount = (count: number) => ({
      key: 'STATISTIC_QTY_BREWS_OTHER',
      params: { count },
    });

    it('says the total, the highest and the last value of the months with their unit', () => {
      expect(
        seriesSummary(
          [
            { label: 'January', value: 61 },
            { label: 'October', value: 112 },
            { label: 'December', value: 2 },
          ],
          'month',
          total,
          amount,
          'en',
        ),
      ).toEqual({
        key: 'STATISTIC_SAY_MONTHS_OTHER',
        params: {
          total,
          count: 3,
          top: 'October',
          value: amount(112),
          last: 'December',
          lastValue: amount(2),
        },
      });
    });

    it('says the last value only once when it is the highest', () => {
      expect(
        seriesSummary(
          [
            { label: '1', value: 2 },
            { label: '2', value: 5 },
          ],
          'day',
          total,
          amount,
          'en',
        ),
      ).toEqual({
        key: 'STATISTIC_SAY_DAYS_LAST',
        params: { total, count: 2, top: '2', value: amount(5) },
      });
    });

    it('takes the first of several highest values', () => {
      expect(
        seriesSummary(
          [
            { label: '1', value: 2 },
            { label: '2', value: 2 },
          ],
          'day',
          total,
          amount,
          'en',
        ).params['top'],
      ).toBe('1');
    });

    it('says the last value "so far" when its month is still running', () => {
      const points = [
        { label: 'October', value: 112 },
        { label: 'December', value: 2 },
      ];
      expect(
        seriesSummary(points, 'month', total, amount, 'en', true).key,
      ).toBe('STATISTIC_SAY_MONTHS_NOW');
      expect(
        seriesSummary(points.slice(0, 1), 'month', total, amount, 'en', true)
          .key,
      ).toBe('STATISTIC_SAY_MONTHS_ONE');
    });

    it('counts only the months with a value, so one among empty ones has all', () => {
      const points = [
        { label: 'January', value: 0 },
        { label: 'February', value: 5 },
        { label: 'March', value: 0 },
      ];
      expect(seriesSummary(points, 'month', total, amount, 'en', true)).toEqual(
        {
          key: 'STATISTIC_SAY_MONTHS_ONE',
          params: {
            total,
            count: 1,
            top: 'February',
            value: amount(5),
            last: 'March',
            lastValue: amount(0),
          },
        },
      );
      expect(
        seriesSummary(
          points.map((point) => ({ ...point, value: 0 })),
          'month',
          total,
          amount,
          'en',
        ).key,
      ).toBe('STATISTIC_SAY_EMPTY');
    });

    it('says a single day or month in the singular and nothing as empty', () => {
      expect(
        seriesSummary(
          [{ label: '10.03.2026', value: 2 }],
          'day',
          total,
          amount,
          'en',
        ).key,
      ).toBe('STATISTIC_SAY_DAYS_ONE');
      expect(seriesSummary([], 'month', total, amount, 'en').key).toBe(
        'STATISTIC_SAY_EMPTY',
      );
    });
  });

  describe('historySummary', () => {
    const total = { key: 'STATISTIC_QTY_MILLS_OTHER', params: { count: 2 } };
    const months = ['January', 'February', 'March'];

    it('names the grinder and the month with the most brews', () => {
      expect(
        historySummary(
          [
            { label: 'Niche', values: [4, 1, 0] },
            { label: 'Comandante', values: [2, 6, 6] },
          ],
          months,
          total,
          'en',
        ),
      ).toEqual({
        key: 'STATISTIC_SAY_HISTORY_OTHER',
        params: {
          total,
          count: 2,
          top: 'Comandante',
          month: 'February',
          value: 6,
        },
      });
    });

    it('names a single one in the singular and nothing without brews', () => {
      expect(
        historySummary(
          [{ label: 'V60', values: [0, 3, 1] }],
          months,
          total,
          'en',
        ).key,
      ).toBe('STATISTIC_SAY_HISTORY_ONE');
      expect(historySummary([], months, total, 'en').key).toBe(
        'STATISTIC_SAY_EMPTY',
      );
      expect(
        historySummary(
          [{ label: 'V60', values: [0, 0, 0] }],
          months,
          total,
          'en',
        ).key,
      ).toBe('STATISTIC_SAY_EMPTY');
    });
  });

  describe('markPlaces', () => {
    const mark = (index: number, length: number) => ({ index, length });
    const heightsOf = (places: ReturnType<typeof markPlaces>) =>
      places.map((place) => place?.at);

    it('sets a label above the columns it reaches over by its length', () => {
      expect(
        heightsOf(
          markPlaces(
            [5, 80, 90, 100, 20, 60, 70, 75, 10],
            [mark(0, 7), mark(3, 3), mark(8, 7)],
            CHART_SCALES.normal,
          ),
        ),
      ).toEqual([
        90,
        undefined,
        undefined,
        100,
        undefined,
        undefined,
        undefined,
        undefined,
        75,
      ]);
    });

    it('keeps a label on its column when it fits there', () => {
      expect(
        markPlaces(
          [10, 100, 30],
          [mark(1, 3), mark(2, 5)],
          CHART_SCALES.normal,
        ),
      ).toEqual([
        undefined,
        { at: 100, align: 'center', raised: false },
        { at: 30, align: 'end', raised: false },
      ]);
      expect(
        heightsOf(markPlaces([10, 20, 30], [mark(2, 9)], CHART_SCALES.normal)),
      ).toEqual([undefined, undefined, 30]);
      expect(markPlaces([], [], CHART_SCALES.normal)).toEqual([]);
    });

    it('sets a value up to the end of its column where it would leave the chart', () => {
      const heights = Array.from({ length: 72 }, (_, index) =>
        index === 70 ? 100 : 50,
      );
      expect(
        markPlaces(heights, [mark(70, 7)], CHART_SCALES.normal)[70],
      ).toEqual({ at: 100, align: 'end', raised: false });
    });

    it('raises the last value above the highest where both would meet', () => {
      const heights = Array.from({ length: 72 }, (_, index) =>
        index === 70 ? 100 : index === 71 ? 22 : 50,
      );
      const places = markPlaces(
        heights,
        [mark(71, 2), mark(70, 2)],
        CHART_SCALES.normal,
      );
      expect(places[70]).toEqual({ at: 100, align: 'end', raised: false });
      expect(places[71]).toEqual({ at: 100, align: 'end', raised: true });
    });

    it('raises a value only where both stand at about one height, more of them at large text', () => {
      const heights = [40, 50, 60, 70, 80, 90, 100, 90, 69, 30];
      const marked = [mark(6, 10), mark(9, 5)];
      expect(markPlaces(heights, marked, CHART_SCALES.normal)[9]).toEqual({
        at: 69,
        align: 'end',
        raised: false,
      });
      expect(markPlaces(heights, marked, CHART_SCALES.large)[9]).toEqual({
        at: 100,
        align: 'end',
        raised: true,
      });
    });
  });

  describe('labelFits', () => {
    it('says whether a label stays in the chart, at normal and at large text', () => {
      expect(labelFits(48, 9, 72, CHART_SCALES.normal)).toBeTrue();
      expect(labelFits(60, 9, 72, CHART_SCALES.normal)).toBeFalse();
      expect(labelFits(48, 9, 72, CHART_SCALES.large)).toBeFalse();
      expect(labelFits(6, 4, 12, CHART_SCALES.large)).toBeTrue();
    });
  });

  describe('oneYear', () => {
    it('names the year when every time lies in it', () => {
      expect(
        oneYear([at('2026-01-01T00:00:00'), at('2026-12-31T23:59:59')]),
      ).toBe('2026');
    });

    it('names no year across years or without times', () => {
      expect(
        oneYear([at('2025-12-31T23:59:59'), at('2026-01-01T00:00:00')]),
      ).toBeUndefined();
      expect(oneYear([])).toBeUndefined();
    });
  });

  describe('perDayTable', () => {
    const days = [
      { at: at('2026-01-15T10:00:00'), count: 1 },
      { at: at('2026-02-05T10:00:00'), count: 1 },
      { at: at('2026-02-20T10:00:00'), count: 3 },
      { at: at('2026-03-10T10:00:00'), count: 2 },
    ];
    const now = at('2026-03-15T12:00:00');

    it('lists the days with brews of a period shorter than 62 days', () => {
      const range: IStatisticDateRange = {
        mode: 'CUSTOM',
        start: at('2026-02-01T00:00:00'),
        end: at('2026-03-15T23:59:59'),
      };
      expect(perDayTable(days.slice(1), range, now)).toEqual([
        { at: days[1].at, unit: 'day', sum: 1 },
        { at: days[2].at, unit: 'day', sum: 3 },
        { at: days[3].at, unit: 'day', sum: 2 },
      ]);
    });

    it('sums up the months of a period of 62 days and more, with the mean per day of the month', () => {
      const range: IStatisticDateRange = {
        mode: 'THIS_YEAR',
        start: at('2026-01-01T00:00:00'),
        end: at('2026-12-31T23:59:59'),
      };
      expect(perDayTable(days, range, now)).toEqual([
        { at: at('2026-01-01T00:00:00'), unit: 'month', sum: 1, mean: 1 / 31 },
        { at: at('2026-02-01T00:00:00'), unit: 'month', sum: 4, mean: 4 / 28 },
        // Only the 15 days of March up to today.
        { at: at('2026-03-01T00:00:00'), unit: 'month', sum: 2, mean: 2 / 15 },
      ]);
    });

    it('measures all time from the first day with brews', () => {
      const range: IStatisticDateRange = {
        mode: 'ALL',
        start: null,
        end: null,
      };
      // 15 January to 15 March: 60 days.
      expect(
        perDayTable(days, range, now).every((row) => row.unit === 'day'),
      ).toBeTrue();
      const earlier = [{ at: at('2025-12-01T10:00:00'), count: 4 }, ...days];
      const rows = perDayTable(earlier, range, now);
      expect(rows.map((row) => row.unit)).toEqual([
        'month',
        'month',
        'month',
        'month',
      ]);
      expect(rows[0]).toEqual({
        at: at('2025-12-01T00:00:00'),
        unit: 'month',
        sum: 4,
        mean: 4 / 31,
      });
    });

    it('names the months without brews with 0, as the chart and "Brews" do', () => {
      const range: IStatisticDateRange = {
        mode: 'THIS_YEAR',
        start: at('2026-01-01T00:00:00'),
        end: at('2026-12-31T23:59:59'),
      };
      const gap = [days[0], days[3]];
      expect(perDayTable(gap, range, now)).toEqual([
        { at: at('2026-01-01T00:00:00'), unit: 'month', sum: 1, mean: 1 / 31 },
        { at: at('2026-02-01T00:00:00'), unit: 'month', sum: 0, mean: 0 },
        { at: at('2026-03-01T00:00:00'), unit: 'month', sum: 2, mean: 2 / 15 },
      ]);
    });

    it('has no rows without brews', () => {
      expect(
        perDayTable([], { mode: 'ALL', start: null, end: null }, now),
      ).toEqual([]);
    });

    it('groups days and checks oneYear using native Date without moment allocations across DST months', () => {
      const unixSpy = spyOn(moment, 'unix').and.callThrough();
      const dstDays = [
        { at: at('2026-03-10T10:00:00'), count: 31 },
        { at: at('2026-10-20T10:00:00'), count: 62 },
      ];
      const range: IStatisticDateRange = {
        mode: 'THIS_YEAR',
        start: at('2026-03-01T00:00:00'),
        end: at('2026-10-31T23:59:59'),
      };
      const rows = perDayTable(dstDays, range, at('2026-11-05T12:00:00'));

      expect(oneYear(dstDays.map((d) => d.at))).toBe('2026');
      expect(rows[0]).toEqual({
        at: at('2026-03-01T00:00:00'),
        unit: 'month',
        sum: 31,
        mean: 1,
      });
      expect(rows[rows.length - 1]).toEqual({
        at: at('2026-10-01T00:00:00'),
        unit: 'month',
        sum: 62,
        mean: 2,
      });
      expect(unixSpy).not.toHaveBeenCalled();
    });
  });

  describe('ratingsByCountry', () => {
    const bean = (uuid: string, country: string, rating = 0) => ({
      config: { uuid },
      rating,
      bean_information: [{ country }],
    });

    it('averages the rating of the beans of a country, the best first', () => {
      expect(
        ratingsByCountry(
          [bean('a', 'Kenya', 4), bean('b', 'Kenya', 5), bean('c', 'Peru', 3)],
          new Map(),
          1,
        ),
      ).toEqual([
        { label: 'Kenya', value: 4.5 },
        { label: 'Peru', value: 3 },
      ]);
    });

    it('keeps the average unrounded, so it is rounded only once when shown', () => {
      const [kenya] = ratingsByCountry(
        [bean('a', 'Kenya', 4), bean('b', 'Kenya', 4.898)],
        new Map(),
        1,
      );
      expect(kenya.value).toBeCloseTo(4.449, 10);
    });

    it('takes the rated brews of a bean without a rating, on the scale of the beans', () => {
      expect(
        ratingsByCountry(
          [bean('a', 'Kenya')],
          new Map([['a', { sum: 6, count: 2 }]]),
          0.5,
        ),
      ).toEqual([{ label: 'Kenya', value: 1.5 }]);
    });

    it('leaves out countries without any rating and empty countries', () => {
      expect(
        ratingsByCountry(
          [bean('a', 'Kenya'), bean('b', ' ', 4), bean('c', '', 4)],
          new Map(),
          1,
        ),
      ).toEqual([]);
    });
  });

  describe('beanStock', () => {
    const bean = (uuid: string, weight: number, fields: object = {}) => ({
      config: { uuid },
      weight,
      finished: false,
      frozenDate: '',
      unfrozenDate: '',
      ...fields,
    });

    it('counts the available beans and what is left of them', () => {
      expect(
        beanStock(
          [
            bean('a', 250),
            bean('b', 1000),
            bean('c', 250, { finished: true }),
            bean('d', 250, { frozenDate: '2026-01-01T10:00:00.000Z' }),
            bean('e', 0),
          ],
          new Map([
            ['a', { grams: 50 }],
            ['b', { grams: 1200 }],
          ]),
        ),
      ).toEqual({ beans: 3, grams: 200 });
    });
  });
});
