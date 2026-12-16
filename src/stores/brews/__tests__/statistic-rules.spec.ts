import moment from 'moment';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { IBrew } from '../../../interfaces/brew/iBrew';
import {
  IStatisticDateRange,
  isUnixInRange,
} from '../../../services/statistic/statistic-date-range';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import {
  allTimeStart,
  brewTotals,
  calendarGroups,
  chartable,
  dayChartMonth,
  equipmentByUuid,
  equipmentName,
  factsInPeriod,
  firstBeanAt,
  groupByPeriod,
  photosInPeriod,
  ratingsByBean,
  shownEquipment,
  spentOnBeans,
  toBrewFacts,
  usageCounts,
  usageHistory,
  usedNewestFirst,
} from '../statistic-rules';

/** The period filter of the removed legacy statistics service. */
function filterByConfigTimestamp<
  T extends { config: { unix_timestamp: number } },
>(entries: T[], range: IStatisticDateRange): T[] {
  if (range.mode === 'ALL') {
    return entries;
  }
  return entries.filter((entry) =>
    isUnixInRange(entry.config.unix_timestamp, range),
  );
}

function storedBrew(at: string | number, fields: Partial<IBrew> = {}): object {
  const brew = new Brew();
  Object.assign(brew, fields);
  brew.config.unix_timestamp = typeof at === 'number' ? at : moment(at).unix();
  return JSON.parse(JSON.stringify(brew)) as object;
}

function legacyBrews(stored: readonly object[]): Brew[] {
  return stored.map((entry) => {
    const brew = new Brew();
    brew.initializeByObject(entry as IBrew);
    return brew;
  });
}

const stored = [
  storedBrew('2026-03-20T10:00:00', {
    mill: 'm1',
    method_of_preparation: 'p1',
    bean: 'a',
    grind_weight: 18,
    brew_quantity: 250,
    brew_time: 120,
    rating: 4,
  }),
  storedBrew('2026-02-10T10:00:00', {
    mill: 'm2',
    method_of_preparation: 'p2',
    bean: 'b',
    grind_weight: 15.5,
    bean_weight_in: 16,
    brew_quantity: 300,
    brew_beverage_quantity: 36,
    brew_time: 30,
    attachments: ['x', 'y'],
  }),
  storedBrew('2026-03-20T18:00:00', {
    mill: 'm2',
    method_of_preparation: 'p1',
    bean: 'a',
    grind_weight: 17,
    brew_quantity: 40,
    rating: 5,
  }),
  storedBrew('2026-03-02T08:00:00', {
    mill: 'm1',
    method_of_preparation: 'p3',
    bean: 'b',
    grind_weight: 0.5,
    brew_quantity: 200,
    rating: 2,
  }),
  // The same time as the one before: the one stored first stays first.
  storedBrew('2026-03-02T08:00:00', {
    mill: 'm3',
    method_of_preparation: 'p3',
    bean: 'c',
  }),
  storedBrew('2025-12-31T23:30:00', { mill: 'm1', grind_weight: 1 }),
];

describe('statistic rules', () => {
  describe('toBrewFacts', () => {
    it('keeps what the statistics need, oldest first and stable', () => {
      const facts = toBrewFacts(stored);

      expect(facts.map((fact) => fact.mill)).toEqual([
        'm1',
        'm2',
        'm1',
        'm3',
        'm1',
        'm2',
      ]);
      expect(facts[1]).toEqual({
        at: moment('2026-02-10T10:00:00').unix(),
        bean: 'b',
        mill: 'm2',
        preparation: 'p2',
        grindWeight: 15.5,
        beanWeightIn: 16,
        quantity: 36,
        brewTime: 30,
        rating: 0,
        photos: 2,
      });
    });

    it('takes the defaults of a new brew for what a stored brew lacks', () => {
      // The brew without a time comes first.
      expect(toBrewFacts([null, { config: { uuid: 'x' } }, 'broken'])).toEqual(
        [0, 1, 2].map((index) => ({
          at: index === 0 ? NaN : 0,
          bean: '',
          mill: '',
          preparation: '',
          grindWeight: 0,
          beanWeightIn: 0,
          quantity: 0,
          brewTime: 0,
          rating: 0,
          photos: 0,
        })),
      );
    });

    it('survives a brew whose config or attachments are null', () => {
      const [fact] = toBrewFacts([{ config: null, attachments: null }]);

      expect(fact.at).toBeNaN();
      expect(fact.photos).toBe(0);
    });

    it('reads a time stored as text as its number', () => {
      const [fact] = toBrewFacts([
        { config: { unix_timestamp: '1700000000' } },
      ]);

      expect(fact.at).toBe(1700000000);
    });

    it('reads numbers stored as text, so that the totals add them up', () => {
      const facts = toBrewFacts([
        {
          grind_weight: '16',
          brew_quantity: '250',
          brew_time: '30',
          rating: '4',
        },
        {
          grind_weight: '15,5',
          bean_weight_in: '18',
          brew_beverage_quantity: '36.5',
          rating: '',
        },
      ]);

      expect(facts.map((fact) => fact.rating)).toEqual([4, 0]);
      expect(facts.map((fact) => fact.grindWeight)).toEqual([16, 15.5]);
      const totals = brewTotals(facts);
      // The bean weight in counts where it is set, else the grind weight.
      expect(totals.ground).toBe(34);
      expect(totals.brewTime).toBe(30);
      expect(totals.drunk).toBeCloseTo(0.2865, 4);
    });

    it('puts the brews without a time first, in stored order', () => {
      const facts = toBrewFacts([
        storedBrew(300, { mill: 'c' }),
        { config: {}, mill: 'none1' },
        storedBrew(100, { mill: 'a' }),
        { config: { unix_timestamp: 'never' }, mill: 'none2' },
        storedBrew(200, { mill: 'b' }),
      ]);

      expect(facts.map((fact) => fact.mill)).toEqual([
        'none1',
        'none2',
        'a',
        'b',
        'c',
      ]);
    });
  });

  describe('factsInPeriod', () => {
    const facts = toBrewFacts(stored);
    const times = [...new Set(facts.map((fact) => fact.at))];
    const bounds = [
      null,
      times[0] - 1,
      ...times,
      ...times.map((at) => at + 1),
      times[times.length - 1] + 100,
    ];

    it('gives all of all time', () => {
      expect(
        factsInPeriod(facts, { mode: 'ALL', start: null, end: null }),
      ).toBe(facts);
    });

    it('finds the same brews as the filter of legacy code for every bound', () => {
      for (const start of bounds) {
        for (const end of bounds) {
          const range: IStatisticDateRange = { mode: 'CUSTOM', start, end };
          expect(factsInPeriod(facts, range))
            .withContext(`${start} to ${end}`)
            .toEqual(
              filterByConfigTimestamp(
                facts.map((fact) => ({
                  fact,
                  config: { unix_timestamp: fact.at },
                })),
                range,
              ).map((entry) => entry.fact),
            );
        }
      }
    });

    it('is empty without brews', () => {
      expect(
        factsInPeriod([], { mode: 'THIS_MONTH', start: 1, end: 2 }),
      ).toEqual([]);
    });

    for (const place of ['start', 'middle'] as const) {
      it(`keeps a brew without a time stored at the ${place} in every period, as legacy code`, () => {
        const dated = Array.from({ length: 1000 }, (_, index) =>
          storedBrew(index * 10),
        );
        const undated = { config: {}, mill: 'none' };
        const storedBrews =
          place === 'start'
            ? [undated, ...dated]
            : [...dated.slice(0, 500), undated, ...dated.slice(500)];
        const legacy = legacyBrews(storedBrews);
        const range: IStatisticDateRange = {
          mode: 'CUSTOM',
          start: 8000,
          end: 9990,
        };

        const inPeriod = factsInPeriod(toBrewFacts(storedBrews), range);

        expect(inPeriod.length).toBe(
          filterByConfigTimestamp(legacy, range).length,
        );
        expect(inPeriod.length).toBe(201);
        expect(inPeriod[0].mill).toBe('none');
        expect(
          factsInPeriod(toBrewFacts(storedBrews), {
            mode: 'CUSTOM',
            start: null,
            end: 15,
          }).length,
        ).toBe(3);
      });
    }
  });

  describe('brewTotals', () => {
    it('adds up as the General tab of legacy code did', () => {
      expect(brewTotals(toBrewFacts(stored))).toEqual({
        brews: 6,
        // 18 + 16 (put in) + 17 + 0.5 + 0 + 1 g
        ground: 52.5,
        // 250 + 36 + 40 + 200 + 0 + 0
        drunk: 0.526,
        brewTime: 150,
        photos: 2,
      });
    });

    it('adds up without rounding, so the months add up to the whole', () => {
      const months = [424.9, 524.9, 494.9].map((grams, month) =>
        storedBrew(moment('2026-01-10').add(month, 'months').format(), {
          brew_quantity: grams,
          bean_weight_in: grams / 20,
        }),
      );
      const whole = brewTotals(toBrewFacts(months));
      const ofMonths = months.map((one) => brewTotals(toBrewFacts([one])));

      expect(whole.drunk).toBeCloseTo(1.4447, 10);
      expect(
        ofMonths.reduce((sum, totals) => sum + totals.drunk, 0),
      ).toBeCloseTo(whole.drunk, 10);
      expect(whole.ground).toBeCloseTo(72.235, 10);
      expect(
        ofMonths.reduce((sum, totals) => sum + totals.ground, 0),
      ).toBeCloseTo(whole.ground, 10);
    });

    it('is 0 without brews', () => {
      expect(brewTotals([])).toEqual({
        brews: 0,
        ground: 0,
        drunk: 0,
        brewTime: 0,
        photos: 0,
      });
    });
  });

  describe('groupByPeriod', () => {
    /** The groups of legacy code: one per formatted time, in brew order. */
    function legacyGroups(format: string) {
      const groups = new Map<string, number>();
      for (const brew of legacyBrews(stored).sort(
        (a, b) => a.config.unix_timestamp - b.config.unix_timestamp,
      )) {
        const title = moment.unix(brew.config.unix_timestamp).format(format);
        groups.set(title, (groups.get(title) ?? 0) + 1);
      }
      return [...groups];
    }

    for (const [unit, format] of [
      ['month', 'MMMM - YYYY'],
      ['day', 'DD.MM.YY'],
    ] as const) {
      it(`makes the ${unit} groups of legacy code`, () => {
        const groups = groupByPeriod(toBrewFacts(stored), unit);

        expect(
          groups.map((group) => [
            moment.unix(group.at).format(format),
            group.facts.length,
          ]),
        ).toEqual(legacyGroups(format));
      });
    }

    it('keeps the brews without a time in a group of their own', () => {
      for (const storedBrews of [
        [{ config: {} }, ...stored],
        [
          ...stored.slice(0, 3),
          { config: {} },
          { config: {} },
          ...stored.slice(3),
        ],
      ]) {
        const groups = groupByPeriod(toBrewFacts(storedBrews), 'month');

        expect(
          groups.map((group) => [
            moment.unix(group.at).format('MMMM - YYYY'),
            group.facts.length,
          ]),
        ).toEqual([
          ['Invalid date', storedBrews.length - stored.length],
          ...legacyGroups('MMMM - YYYY'),
        ]);
      }
    });

    it('starts a new day at midnight, not 24 hours later', () => {
      const late = moment('2026-03-02T23:59:59').unix();
      const groups = groupByPeriod(
        toBrewFacts([
          storedBrew(late - 0.5),
          storedBrew(late),
          storedBrew(late + 1),
        ]),
        'day',
      );

      expect(groups.map((group) => group.facts.length)).toEqual([2, 1]);
    });

    describe('calendarGroups', () => {
      const day = (date: string) => moment(date).unix();
      const groupsOf = (dates: readonly string[], unit: 'month' | 'day') =>
        groupByPeriod(
          toBrewFacts(dates.map((date) => storedBrew(day(date)))),
          unit,
        );
      const counts = (groups: readonly { facts: readonly unknown[] }[]) =>
        groups.map((group) => group.facts.length);
      const all: IStatisticDateRange = { mode: 'ALL', start: null, end: null };
      const now = day('2026-03-15T12:00:00');

      it('fills the months without a brew with empty ones, up to today', () => {
        const groups = groupsOf(
          ['2025-11-03T10:00:00', '2025-11-20T10:00:00', '2026-01-10T10:00:00'],
          'month',
        );
        const filled = calendarGroups(groups, 'month', all, now);

        expect(counts(filled)).toEqual([2, 0, 1, 0, 0]);
        expect(
          filled.map((group) => moment.unix(group.at).format('YYYY-MM')),
        ).toEqual(['2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
        expect(filled[0]).toBe(groups[0]);
      });

      it('shows of all time every month', () => {
        const dates = Array.from({ length: 14 }, (_, month) =>
          moment('2025-01-05T10:00:00').add(month, 'months').format(),
        );
        expect(
          calendarGroups(groupsOf(dates, 'month'), 'month', all, now).length,
        ).toBe(15);
      });

      it('leaves out a time in milliseconds or 0 of legacy data, so the series stays between 2015 and today', () => {
        const groups = groupByPeriod(
          toBrewFacts([
            storedBrew(0),
            storedBrew(day('2026-02-10T10:00:00')),
            storedBrew(day('2026-02-10T10:00:00') * 1000),
          ]),
          'month',
        );
        const filled = calendarGroups(groups, 'month', all, now);

        expect(
          filled.map((group) => moment.unix(group.at).format('YYYY-MM')),
        ).toEqual(['2026-02', '2026-03']);
        expect(counts(filled)).toEqual([1, 0]);
        expect(
          calendarGroups(
            groupsOf(['1970-01-02T10:00:00'], 'day'),
            'day',
            all,
            now,
          ),
        ).toEqual([]);
      });

      it('charts a time from 2015 to a month after today', () => {
        expect(chartable(day('2015-01-01T12:00:00'), now)).toBeTrue();
        expect(chartable(day('2014-12-30T12:00:00'), now)).toBeFalse();
        expect(chartable(day('2026-04-14T12:00:00'), now)).toBeTrue();
        expect(chartable(day('2026-04-16T12:00:00'), now)).toBeFalse();
        expect(chartable(NaN, now)).toBeFalse();
      });

      it('draws of the days of all time the last full month with brews, without one the running month', () => {
        const month = (dates: readonly string[]) => {
          const range = dayChartMonth(groupsOf(dates, 'day'), now);
          return (
            range &&
            [range.start, range.end].map((at) =>
              moment.unix(at ?? 0).format('YYYY-MM-DD HH:mm'),
            )
          );
        };
        expect(
          month([
            '2025-12-24T10:00:00',
            '2026-01-20T10:00:00',
            '2026-03-02T10:00:00',
          ]),
        ).toEqual(['2026-01-01 00:00', '2026-01-31 23:59']);
        expect(month(['2026-03-02T10:00:00'])).toEqual([
          '2026-03-01 00:00',
          '2026-03-31 23:59',
        ]);
        expect(dayChartMonth([], now)).toBeUndefined();

        const days = calendarGroups(
          groupsOf(['2026-01-20T10:00:00', '2026-03-02T10:00:00'], 'day'),
          'day',
          dayChartMonth(
            groupsOf(['2026-01-20T10:00:00', '2026-03-02T10:00:00'], 'day'),
            now,
          ) ?? all,
          now,
        );
        expect(days.length).toBe(31);
        expect(counts(days).filter((count) => count > 0)).toEqual([1]);
      });

      it('fills a period from its start, but not before the first brew, to its end, but not after today', () => {
        const year: IStatisticDateRange = {
          mode: 'THIS_YEAR',
          start: day('2026-01-01T00:00:00'),
          end: day('2026-12-31T23:59:59'),
        };
        const groups = groupsOf(['2026-02-10T10:00:00'], 'month');

        expect(counts(calendarGroups(groups, 'month', year, now))).toEqual([
          0, 1, 0,
        ]);
        expect(
          counts(
            calendarGroups(
              groups,
              'month',
              year,
              now,
              day('2026-02-10T10:00:00'),
            ),
          ),
        ).toEqual([1, 0]);

        const lastMonth: IStatisticDateRange = {
          mode: 'LAST_MONTH',
          start: day('2026-02-01T00:00:00'),
          end: day('2026-02-28T23:59:59'),
        };
        const days = calendarGroups(
          groupsOf(['2026-02-10T10:00:00'], 'day'),
          'day',
          lastMonth,
          now,
        );
        expect(days.length).toBe(28);
        expect(days[9].facts.length).toBe(1);
      });

      it('reaches a brew after today and has nothing without brews', () => {
        const groups = groupsOf(['2026-04-02T10:00:00'], 'month');
        expect(counts(calendarGroups(groups, 'month', all, now))).toEqual([1]);
        expect(calendarGroups([], 'month', all, now)).toEqual([]);
      });

      it('keeps days whole across a change of the clock', () => {
        const days = calendarGroups(
          groupsOf(['2026-03-28T10:00:00', '2026-03-30T10:00:00'], 'day'),
          'day',
          all,
          day('2026-03-30T12:00:00'),
        );
        expect(counts(days)).toEqual([1, 0, 1]);
      });
    });
  });

  describe('usage of grinders and preparation methods', () => {
    const facts = toBrewFacts(stored);

    it('lists them as they first come in the brews newest first', () => {
      const newestFirst = UIBrewHelper.sortBrews(legacyBrews(stored));

      expect(usedNewestFirst(facts, 'mill')).toEqual([
        ...new Set(newestFirst.map((brew) => brew.mill)),
      ]);
      expect(usedNewestFirst(facts, 'preparation')).toEqual([
        ...new Set(newestFirst.map((brew) => brew.method_of_preparation)),
      ]);
      // m1 and m3 at the same time: the one stored first comes first.
      expect(usedNewestFirst(facts.slice(0, 4), 'mill')).toEqual([
        'm1',
        'm3',
        'm2',
      ]);
    });

    it('counts the uses in the order asked for', () => {
      expect(usageCounts(facts, ['m3', 'm1', 'unused'], 'mill')).toEqual([
        1, 3, 0,
      ]);
    });

    it('counts the uses per group, nothing without groups', () => {
      const groups = groupByPeriod(facts, 'month');

      expect(usageHistory(groups, ['p1', 'p3'], 'preparation')).toEqual([
        { id: 'p1', counts: [0, 0, 2] },
        { id: 'p3', counts: [0, 0, 2] },
      ]);
      expect(usageHistory([], ['p1'], 'preparation')).toEqual([]);
    });
  });

  it('adds up the ratings above 0 per bean', () => {
    const ratings = ratingsByBean(toBrewFacts(stored));

    expect([...ratings]).toEqual([
      ['b', { sum: 2, count: 1 }],
      ['a', { sum: 9, count: 2 }],
    ]);
  });

  const period: IStatisticDateRange = { mode: 'CUSTOM', start: 100, end: 500 };
  const all: IStatisticDateRange = { mode: 'ALL', start: null, end: null };

  function entryAt(at: number) {
    return { config: { unix_timestamp: at } };
  }

  describe('photosInPeriod', () => {
    const withPhotos = (at: number, photos: number) => ({
      ...entryAt(at),
      attachments: Array.from({ length: photos }, (_, i) => `p${i}`),
    });
    const lists = [
      [withPhotos(100, 1), withPhotos(900, 10)],
      [withPhotos(200, 2), withPhotos(900, 20)],
      [],
      [withPhotos(500, 5), withPhotos(50, 50)],
    ];

    it('adds up the photos of all lists in the period', () => {
      expect(photosInPeriod(lists, period)).toBe(8);
    });

    it('adds up all photos of all time', () => {
      expect(photosInPeriod(lists, all)).toBe(88);
    });
  });

  describe('spentOnBeans', () => {
    function bean(cost: number, added: number, buyDate = ''): Bean {
      const entry = new Bean();
      entry.cost = cost;
      entry.buyDate = buyDate;
      entry.config.unix_timestamp = added;
      return entry;
    }
    const bought = moment.unix(300).toISOString();
    const beans = [
      bean(10.5, 200),
      bean(4, 900, bought),
      bean(7, 900),
      bean(0, 200),
      bean(undefined, 200),
      bean(-3, 200),
    ];

    it('adds up the prices of the beans bought in the period', () => {
      expect(spentOnBeans(beans, period)).toBe(14.5);
    });

    it('adds up all prices of all time', () => {
      expect(spentOnBeans(beans, all)).toBe(21.5);
      expect(spentOnBeans([], all)).toBe(0);
    });

    it('reads no buying date of all time', () => {
      const read = jasmine.createSpy('buyDate').and.returnValue(bought);
      const withDate = bean(4, 900);
      Object.defineProperty(withDate, 'buyDate', { get: read });

      expect(spentOnBeans([withDate], all)).toBe(4);
      expect(read).not.toHaveBeenCalled();
    });
  });
});

describe('since when all time counts', () => {
  function bean(added: number, roastingDate = ''): Bean {
    const entry = new Bean();
    entry.roastingDate = roastingDate;
    entry.config.unix_timestamp = added;
    return entry;
  }

  it('finds the first bean by the date the page Beans counts by, else by the date added', () => {
    const roasted = moment.unix(100).toISOString();
    const beans = [bean(500), bean(300, roasted), bean(200)];

    expect(firstBeanAt(beans, STATISTIC_BEAN_DATE_FIELD_ENUM.ADDED)).toBe(200);
    expect(firstBeanAt(beans, STATISTIC_BEAN_DATE_FIELD_ENUM.ROAST)).toBe(100);
    expect(
      firstBeanAt([bean(500, roasted)], STATISTIC_BEAN_DATE_FIELD_ENUM.BUY),
    ).toBe(500);
    expect(
      firstBeanAt([], STATISTIC_BEAN_DATE_FIELD_ENUM.ADDED),
    ).toBeUndefined();
  });

  it('starts each page with what it counts: Beans its first bean, brews, methods and grinders the first brew, the overview and General both', () => {
    // A bean roasted before the first brew does not move the brews back.
    expect(allTimeStart(900, 300)).toEqual({
      overview: 300,
      general: 300,
      brews: 900,
      preps: 900,
      mills: 900,
      beans: 300,
    });
    expect(allTimeStart(200, 300)).toEqual({
      overview: 200,
      general: 200,
      brews: 200,
      preps: 200,
      mills: 200,
      beans: 300,
    });
    expect(allTimeStart(200, undefined)).toEqual({
      overview: 200,
      general: 200,
      brews: 200,
      preps: 200,
      mills: 200,
      beans: undefined,
    });
    expect(allTimeStart(undefined, 300)).toEqual({
      overview: 300,
      general: 300,
      brews: undefined,
      preps: undefined,
      mills: undefined,
      beans: 300,
    });
    expect(Object.values(allTimeStart(undefined, undefined))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('grinders and preparation methods of the charts', () => {
  const grinder = (uuid: string, name: string, finished = false) => ({
    config: { uuid },
    name,
    finished,
  });
  const byUuid = equipmentByUuid([
    grinder('m1', 'Comandante'),
    grinder('m2', 'Niche', true),
    grinder('m1', 'Second with the same uuid'),
  ]);

  it('finds an entry by uuid, of several with one uuid the first', () => {
    expect(byUuid.get('m1')?.name).toBe('Comandante');
    expect(byUuid.size).toBe(2);
  });

  it('names an entry, the legacy default and an unknown id', () => {
    expect(equipmentName('m2', byUuid, 'Not found')).toBe('Niche');
    expect(equipmentName('Standard', byUuid, 'Not found')).toBe('Standard');
    expect(equipmentName('standard', byUuid, 'Not found')).toBe('Standard');
    expect(equipmentName('gone', byUuid, 'Not found')).toBe('Not found');
  });

  it('leaves out the archived ones only when they are not shown', () => {
    const ids = ['m2', 'gone', 'm1'];

    expect(shownEquipment(ids, byUuid, true)).toBe(ids);
    expect(shownEquipment(ids, byUuid, false)).toEqual(['gone', 'm1']);
  });
});
