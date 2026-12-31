import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import moment from 'moment';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { resolveQuickRange } from '../../../services/statistic/statistic-date-range';
import { createEmptyBeanInformation } from '../../../test-utils/bean-test-helpers';
import { BeanUsage, BeanUsageStore } from '../../beans/bean-usage.store';
import { BeanStore, ingestBean } from '../../beans/bean.store';
import { BrewStatsStore } from '../../brews/brew-stats.store';
import { BrewFact, toBrewFacts } from '../../brews/statistic-rules';
import { GreenBeanStore } from '../../green-beans/green-bean.store';
import { ingestMill, MillStore } from '../../mills/mill.store';
import {
  ingestPreparation,
  PreparationStore,
} from '../../preparations/preparation.store';
import { RoastingMachineStore } from '../../roasting-machines/roasting-machine.store';
import { withPatch } from '../../settings/settings-rules';
import { SettingsStore } from '../../settings/settings.store';
import { StatisticRangeStore } from '../statistic-range.store';
import {
  BarsData,
  ColumnsData,
  HistoryData,
  StatisticStore,
} from '../statistic.store';

const at = (date: string) => moment(date).unix();

function brew(date: string, fields: Partial<Brew>): Brew {
  const entry = Object.assign(new Brew(), fields);
  entry.config.unix_timestamp = at(date);
  return entry;
}

function entry<T extends { config: { uuid: string; unix_timestamp: number } }>(
  created: T,
  uuid: string,
  fields: Partial<T>,
  added = '2026-03-01T10:00:00',
): T {
  Object.assign(created, fields);
  created.config.uuid = uuid;
  created.config.unix_timestamp = at(added);
  return created;
}

function bean(
  uuid: string,
  country: string,
  fields: Partial<Bean> = {},
  added?: string,
): Bean {
  const created = entry(new Bean(), uuid, fields, added);
  created.bean_information = [
    { ...createEmptyBeanInformation(), country, processing: 'Washed' },
  ];
  return created;
}

describe('StatisticStore', () => {
  let store: StatisticStore;
  let facts: WritableSignal<readonly BrewFact[]>;
  let beans: WritableSignal<readonly Bean[]>;
  let mills: WritableSignal<readonly Mill[]>;
  let preparations: WritableSignal<readonly Preparation[]>;
  let settings: WritableSignal<Settings>;
  let usage: WritableSignal<ReadonlyMap<string, BeanUsage>>;
  let range: StatisticRangeStore;

  beforeEach(() => {
    // The charts follow the calendar up to today.
    jasmine.clock().install().mockDate(new Date('2026-03-15T12:00:00'));
    mills = signal([
      entry(new Mill(), 'm1', { name: 'Comandante' }),
      entry(new Mill(), 'm2', { name: 'Niche', finished: true }),
    ]);
    preparations = signal([
      entry(new Preparation(), 'p1', { name: 'V60' }),
      entry(new Preparation(), 'p2', { name: 'AeroPress', finished: true }),
    ]);
    beans = signal([
      bean('kenya', 'Kenya', { rating: 4, roaster: 'North', weight: 250 }),
      bean('peru', 'Peru', { roaster: 'South', weight: 250 }),
      bean(
        'brazil',
        'Brazil',
        { rating: 3, roaster: 'North', finished: true },
        '2025-05-01T10:00:00',
      ),
    ]);
    facts = signal(
      toBrewFacts([
        brew('2025-05-20T10:00:00', {
          mill: 'm1',
          method_of_preparation: 'p1',
          bean: 'brazil',
          grind_weight: 15,
        }),
        brew('2026-02-10T10:00:00', {
          mill: 'm2',
          method_of_preparation: 'p2',
          bean: 'peru',
          rating: 4,
          brew_quantity: 300,
        }),
        brew('2026-03-10T10:00:00', {
          mill: 'm1',
          method_of_preparation: 'p1',
          bean: 'peru',
          rating: 2,
          grind_weight: 18,
        }),
        brew('2026-03-10T18:00:00', {
          mill: 'm1',
          method_of_preparation: 'p1',
          bean: 'kenya',
          grind_weight: 17,
        }),
      ]),
    );
    const initial = new Settings();
    initial.bean_rating = 5;
    initial.brew_rating = 5;
    settings = signal(initial);
    usage = signal(new Map([['peru', { brews: 2, grams: 50, lastBrewAt: 0 }]]));

    TestBed.configureTestingModule({
      providers: [
        { provide: BrewStatsStore, useValue: { facts } },
        { provide: BeanStore, useValue: { entries: beans } },
        { provide: MillStore, useValue: { entries: mills } },
        { provide: PreparationStore, useValue: { entries: preparations } },
        { provide: GreenBeanStore, useValue: { entries: signal([]) } },
        { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    store = TestBed.inject(StatisticStore);
    range = TestBed.inject(StatisticRangeStore);
  });

  afterEach(() => jasmine.clock().uninstall());

  function changeStatistics(fields: Partial<Settings['statistics']>): void {
    settings.set(
      withPatch<Settings>(settings(), { statistics: fields }) as Settings,
    );
  }

  function thisYear(): void {
    range.set(resolveQuickRange('THIS_YEAR', at('2026-03-15T12:00:00')));
  }

  it('counts each page of the overview for the period', () => {
    expect(store.overview()).toEqual({
      general: 8,
      brews: 4,
      beans: 3,
      preps: 2,
      mills: 2,
    });
    thisYear();
    expect(store.overview()).toEqual({
      general: 8,
      brews: 3,
      beans: 2,
      preps: 2,
      mills: 2,
    });
  });

  it('counts on General the grinders and methods with brews in the period, as the overview does', () => {
    mills.set([
      ...mills(),
      entry(new Mill(), 'm3', { name: 'Ode' }, '2026-03-01T10:00:00'),
    ]);
    const generalCounts = () => [
      store.general['general.mills'](),
      store.general['general.preparations'](),
    ];
    const overviewCounts = () => [
      store.overview().mills,
      store.overview().preps,
    ];
    expect(generalCounts()).toEqual([2, 2]);
    range.set(resolveQuickRange('THIS_MONTH', at('2026-03-15T12:00:00')));
    expect(generalCounts()).toEqual([1, 1]);
    expect(generalCounts()).toEqual(overviewCounts());
    thisYear();
    changeStatistics({
      show_archived_mills: false,
      show_archived_preparations: false,
    });
    expect(generalCounts()).toEqual([1, 1]);
    expect(generalCounts()).toEqual(overviewCounts());
  });

  it('counts on the overview the grinders and methods its pages chart: those with brews in the period', () => {
    mills.set([
      ...mills(),
      entry(new Mill(), 'm3', { name: 'Ode' }, '2026-03-01T10:00:00'),
    ]);
    facts.set([
      ...facts(),
      ...toBrewFacts([brew('2026-03-11T10:00:00', { bean: 'kenya' })]),
    ]);
    thisYear();
    expect(store.overview().mills).toBe(2);
    expect(store.overview().preps).toBe(2);
    range.set(resolveQuickRange('THIS_MONTH', at('2026-03-15T12:00:00')));
    expect(store.overview().mills).toBe(1);
    expect(store.overview().preps).toBe(1);
    thisYear();
    changeStatistics({
      show_archived_mills: false,
      show_archived_preparations: false,
    });
    expect(store.overview().mills).toBe(1);
    expect(store.overview().preps).toBe(1);
  });

  it('works out the numbers of the page General', () => {
    thisYear();
    expect(store.general['general.cups']()).toBe(3);
    expect(store.general['general.ground']()).toBeCloseTo(0.035, 10);
    expect(store.general['general.time']()).toBe(0);
    expect(store.general['general.photos']()).toBe(0);
  });

  it('counts no photos for an entry stored without a photo list or with null', () => {
    const stored = (uuid: string, fields: object) =>
      JSON.stringify({
        config: { uuid, unix_timestamp: at('2026-03-01T10:00:00') },
        ...fields,
      });
    mills.set([
      ingestMill(stored('m1', { attachments: null })),
      ingestMill(stored('m2', { attachments: ['mill.jpg'] })),
    ] as Mill[]);
    preparations.set([
      ingestPreparation(stored('p1', { attachments: null })),
    ] as Preparation[]);
    beans.set([
      ingestBean(stored('kenya', { attachments: null })),
      ingestBean(stored('peru', {})),
      ingestBean(stored('brazil', { attachments: ['a.jpg', 'b.jpg'] })),
    ] as Bean[]);

    expect(store.general['general.photos']()).toBe(3);
  });

  it('counts the beans of the period by the chosen date, or the available ones', () => {
    thisYear();
    const countries = () =>
      (store.charts['beans.country']() as BarsData).rows.map(
        (row) => row.label,
      );
    expect(countries()).toEqual(['Kenya', 'Peru']);

    range.set(resolveQuickRange('LAST_MONTH', at('2026-03-15T12:00:00')));
    expect(countries()).toEqual([]);

    changeStatistics({ bean_scope: 'active' });
    expect(store.beanScope()).toBe('active');
    expect(countries()).toEqual(['Kenya', 'Peru']);
    expect(store.overview().beans).toBe(2);
    expect(store.stock()).toEqual({ beans: 2, grams: 450 });

    changeStatistics({
      bean_scope: 'range',
      bean_date_field: STATISTIC_BEAN_DATE_FIELD_ENUM.ADDED,
    });
    expect(countries()).toEqual([]);
  });

  it('counts roasters and processings, the most first, and the beans without one', () => {
    beans.set([...beans(), entry(new Bean(), 'blank', {})]);
    expect(store.charts['beans.roaster']()).toEqual({
      kind: 'bars',
      category: 'roaster',
      rows: [
        { label: 'North', value: 2 },
        { label: 'South', value: 1 },
      ],
      without: 1,
    });
    expect((store.charts['beans.country']() as BarsData).without).toBe(1);
    expect((store.charts['beans.processing']() as BarsData).rows).toEqual([
      { label: 'Washed', value: 3 },
    ]);
    expect((store.charts['beans.processing']() as BarsData).without).toBe(1);
  });

  it('rates a country by its beans, without a rating by the brews; of the available beans by all brews', () => {
    const ratings = () =>
      (store.charts['beans.ratingByCountry']() as BarsData).rows;
    expect(ratings()).toEqual([
      { label: 'Kenya', value: 4 },
      { label: 'Peru', value: 3 },
      { label: 'Brazil', value: 3 },
    ]);
    range.set(resolveQuickRange('THIS_MONTH', at('2026-03-15T12:00:00')));
    changeStatistics({ bean_scope: 'active' });
    expect(ratings()).toEqual([
      { label: 'Kenya', value: 4 },
      { label: 'Peru', value: 3 },
    ]);
  });

  it('counts the brews of every month up to today, those without a brew as 0, and of all time the days of the last full month', () => {
    const total = store.charts['brews.total']() as ColumnsData;
    expect(total.points.map((point) => point.value)).toEqual([
      1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2,
    ]);
    expect(total.unit).toBe('month');
    const perDay = store.charts['brews.perDay']() as ColumnsData;
    expect(perDay.points.length).toBe(28);
    expect(perDay.points.filter((point) => point.value > 0)).toEqual([
      { at: at('2026-02-10T10:00:00'), value: 1 },
    ]);
    expect(store.brewDays().map((day) => day.count)).toEqual([1, 1, 2]);

    thisYear();
    expect(
      (store.charts['brews.total']() as ColumnsData).points.map(
        (point) => point.value,
      ),
    ).toEqual([0, 1, 2]);
  });

  it('adds up the quantity and the beans ground per month, the weight put in where there is one, as General does', () => {
    facts.set(
      toBrewFacts([
        brew('2026-02-10T10:00:00', { brew_quantity: 300 }),
        brew('2026-03-10T10:00:00', { grind_weight: 18, bean_weight_in: 18.5 }),
        brew('2026-03-10T18:00:00', { grind_weight: 17 }),
      ]),
    );
    thisYear();
    expect(
      (store.charts['brews.quantity']() as ColumnsData).points.map(
        (point) => point.value,
      ),
    ).toEqual([0.3, 0]);
    expect(
      (store.charts['mills.ground']() as ColumnsData).points.map(
        (point) => point.value,
      ),
    ).toEqual([0, 35.5]);
    expect(store.general['general.ground']()).toBeCloseTo(0.0355, 10);
  });

  it('shows and says of all time every month, as General counts them', () => {
    const many = Array.from({ length: 14 }, (_, month) =>
      brew(moment('2025-01-05T10:00:00').add(month, 'months').format(), {
        brew_quantity: 100,
        grind_weight: 10,
        bean_weight_in: month === 0 ? 11 : 0,
      }),
    );
    facts.set([...toBrewFacts(many)]);
    const chart = (id: 'brews.total' | 'brews.quantity' | 'mills.ground') =>
      store.charts[id]() as ColumnsData;

    // 14 months with brews and the one up to today.
    expect(chart('brews.total').points.length).toBe(15);
    expect(chart('brews.total').total).toBe(store.general['general.cups']());
    expect(chart('brews.total').total).toBe(14);
    expect(chart('brews.quantity').total).toBeCloseTo(
      store.general['general.quantity'](),
      10,
    );
    expect(chart('brews.quantity').total).toBeCloseTo(1.4, 10);
    expect(chart('mills.ground').total).toBeCloseTo(
      store.general['general.ground']() * 1000,
      10,
    );
    expect(chart('mills.ground').total).toBeCloseTo(141, 10);

    // A period shows every month, its total is theirs.
    range.set(resolveQuickRange('THIS_YEAR', at('2026-02-15T12:00:00')));
    expect(chart('brews.total').total).toBe(2);
  });

  it('says of the brews per day the total of the period, as General counts them', () => {
    const many = Array.from({ length: 31 }, (_, day) =>
      brew(moment('2026-02-01T10:00:00').add(day, 'days').format(), {}),
    );
    facts.set(toBrewFacts(many));
    const perDay = store.charts['brews.perDay']() as ColumnsData;

    // February, the last full month.
    expect(perDay.points.length).toBe(28);
    expect(perDay.total).toBe(31);
    expect(perDay.total).toBe(store.general['general.cups']());
  });

  it('charts of all time from the first brew since 2015 to today, a time of legacy data in milliseconds or 0 only in the sums', () => {
    const legacy = (unix: number) => {
      const entry = new Brew();
      entry.config.unix_timestamp = unix;
      return entry;
    };
    facts.set(
      toBrewFacts([
        legacy(0),
        brew('2026-01-10T10:00:00', {}),
        legacy(at('2026-02-10T10:00:00') * 1000),
      ]),
    );
    const total = store.charts['brews.total']() as ColumnsData;

    expect(
      total.points.map((point) => moment.unix(point.at).format('YYYY-MM')),
    ).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(total.total).toBe(3);
    expect(store.since().brews).toBe(at('2026-01-10T10:00:00'));
    expect(store.brewDays().map((day) => day.at)).toEqual([
      at('2026-01-10T10:00:00'),
    ]);
  });

  it('adds the months up to the quantity of General, rounded only when shown', () => {
    facts.set(
      toBrewFacts(
        [424.9, 524.9, 494.9].map((grams, month) =>
          brew(moment('2026-01-10').add(month, 'months').format(), {
            brew_quantity: grams,
          }),
        ),
      ),
    );
    const months = (store.charts['brews.quantity']() as ColumnsData).points;

    expect(store.general['general.quantity']()).toBeCloseTo(1.4447, 10);
    expect(months.reduce((sum, point) => sum + point.value, 0)).toBeCloseTo(
      store.general['general.quantity'](),
      10,
    );
  });

  it('counts the uses of each method, and leaves out the archived ones when they are not counted in', () => {
    expect((store.charts['preps.usage']() as BarsData).rows).toEqual([
      { label: 'V60', value: 3 },
      { label: 'AeroPress', value: 1 },
    ]);
    changeStatistics({ show_archived_preparations: false });
    expect((store.charts['preps.usage']() as BarsData).rows).toEqual([
      { label: 'V60', value: 3 },
    ]);
  });

  it('keeps a history of the grinders and methods with a brew in the months shown', () => {
    // In time order, as the store of the facts keeps them.
    facts.set(
      [
        ...facts(),
        ...toBrewFacts([
          brew('2025-06-01T10:00:00', { mill: 'm3', bean: 'brazil' }),
        ]),
      ].sort((a, b) => a.at - b.at),
    );
    mills.set([...mills(), entry(new Mill(), 'm3', { name: 'Ode' })]);
    thisYear();
    const mills2026 = store.charts['mills.timeline']() as HistoryData;
    expect(mills2026.series).toEqual([
      { label: 'Comandante', values: [0, 0, 2] },
      { label: 'Niche', values: [0, 1, 0] },
    ]);
    expect(mills2026.at.length).toBe(3);
    changeStatistics({ show_archived_mills: false });
    expect(
      (store.charts['mills.timeline']() as HistoryData).series.map(
        (series) => series.label,
      ),
    ).toEqual(['Comandante']);
    expect(
      (store.charts['preps.timeline']() as HistoryData).series.map(
        (series) => series.label,
      ),
    ).toEqual(['V60', 'AeroPress']);
  });

  it('names a method or grinder that is gone with an empty label', () => {
    facts.set(
      toBrewFacts([
        brew('2026-03-01T10:00:00', { method_of_preparation: 'gone' }),
      ]),
    );
    expect((store.charts['preps.usage']() as BarsData).rows).toEqual([
      { label: '', value: 1 },
    ]);
  });

  it('follows the saved cards and counts the shown numbers of General', () => {
    changeStatistics({
      cards: {
        'general.money': { pos: 1, on: false },
        'beans.roaster': { pos: 1, on: true },
      },
    });
    expect(store.overview().general).toBe(7);
    expect(store.cards().beans[0]).toEqual({ id: 'beans.roaster', on: true });
  });

  it('works a chart out once until its data changes', () => {
    const first = store.charts['beans.country']();
    expect(store.charts['beans.country']()).toBe(first);
    changeStatistics({ show_archived_mills: false });
    expect(store.charts['beans.country']()).toBe(first);
    beans.set([...beans()]);
    expect(store.charts['beans.country']()).not.toBe(first);
  });

  it('groups the brews by day only once when a page is entered again', () => {
    store.brewDays();
    const unix = spyOn(moment, 'unix').and.callThrough();

    jasmine.clock().tick(60_000);
    range.enter('/statistic');
    store.brewDays();

    expect(store.now()).toBe(at('2026-03-15T12:01:00'));
    expect(unix).not.toHaveBeenCalledWith(at('2026-03-10T10:00:00'));
  });

  it('knows since when all time counts on each page, and the highest rating of a bean', () => {
    expect(store.since()).toEqual(
      jasmine.objectContaining({
        overview: at('2025-05-01T10:00:00'),
        general: at('2025-05-01T10:00:00'),
        brews: at('2025-05-20T10:00:00'),
        mills: at('2025-05-20T10:00:00'),
        beans: at('2025-05-01T10:00:00'),
      }),
    );
    beans.set(beans().filter((one) => one.config.uuid !== 'brazil'));
    expect(store.since()).toEqual(
      jasmine.objectContaining({
        overview: at('2025-05-20T10:00:00'),
        brews: at('2025-05-20T10:00:00'),
        beans: at('2026-03-01T10:00:00'),
      }),
    );
    changeStatistics({ bean_date_field: STATISTIC_BEAN_DATE_FIELD_ENUM.ROAST });
    beans.set([
      ...beans(),
      bean('old', 'Peru', { roastingDate: '2024-11-02T10:00:00' }),
    ]);
    expect(store.since()).toEqual(
      jasmine.objectContaining({
        overview: at('2024-11-02T10:00:00'),
        brews: at('2025-05-20T10:00:00'),
        preps: at('2025-05-20T10:00:00'),
        beans: at('2024-11-02T10:00:00'),
      }),
    );
    expect(store.beanRatingMax()).toBe(5);
    facts.set([]);
    beans.set([]);
    expect(Object.values(store.since()).every((one) => one === undefined)).toBe(
      true,
    );
  });

  it('counts a bag frozen in portions as one bean, but rates each portion', () => {
    const frozen = (uuid: string, rating: number) =>
      bean(uuid, 'Kenya', {
        rating,
        frozenGroupId: 'bag',
        frozenDate: '2026-03-02T10:00:00',
      });
    beans.set([
      bean('bag', 'Kenya', { rating: 5, frozenGroupId: 'bag' }),
      frozen('p1', 2),
      frozen('p2', 2),
      bean('other', 'Peru'),
    ]);

    expect(store.overview().beans).toBe(2);
    expect(
      (store.charts['beans.country']() as BarsData).rows.map(
        ({ label, value }) => [label, value],
      ),
    ).toEqual(
      jasmine.arrayWithExactContents([
        ['Kenya', 1],
        ['Peru', 1],
      ]),
    );
    expect(
      (store.charts['beans.ratingByCountry']() as BarsData).rows[0].value,
    ).toBe(3);
  });
});
