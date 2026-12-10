import { computed, Provider, Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../assets/i18n/en.json';
import { Settings } from '../classes/settings/settings';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../enums/settings/statisticBeanDateField';
import { StatisticBeanScope } from '../interfaces/settings/iStatisticsSettings';
import { LIVE_REGION } from '../services/a11y/live-region';
import { CurrencyService } from '../services/currencyService/currency.service';
import { IStatisticDateRange } from '../services/statistic/statistic-date-range';
import { TabletLayoutService } from '../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../services/uiAlert';
import { SettingsCommands } from '../stores/settings/settings-commands';
import { withPatch } from '../stores/settings/settings-rules';
import { SettingsStore } from '../stores/settings/settings.store';
import {
  cardOrder,
  STATISTIC_CARDS,
} from '../stores/statistics/statistic-card-rules';
import { StatisticRangeStore } from '../stores/statistics/statistic-range.store';
import {
  ChartCardId,
  ChartData,
  GeneralCardId,
  StatisticStore,
} from '../stores/statistics/statistic.store';

export const at = (date: string) => moment(date).unix();

/** The data of every chart, as the store gives it. */
export const CHARTS: Record<ChartCardId, ChartData> = {
  'brews.total': {
    kind: 'columns',
    unit: 'month',
    quantity: 'brews',
    points: [
      { at: at('2026-02-05T10:00:00'), value: 2 },
      { at: at('2026-03-05T10:00:00'), value: 3 },
    ],
    total: 5,
  },
  'brews.perDay': {
    kind: 'columns',
    unit: 'day',
    quantity: 'brews',
    points: [{ at: at('2026-03-05T10:00:00'), value: 3 }],
    total: 3,
  },
  'brews.quantity': {
    kind: 'columns',
    unit: 'month',
    quantity: 'litres',
    points: [{ at: at('2026-03-05T10:00:00'), value: 0.7 }],
    total: 0.7,
  },
  'beans.country': {
    kind: 'bars',
    category: 'country',
    rows: [
      { label: 'Kenya', value: 2 },
      { label: 'Brazil', value: 1 },
    ],
  },
  'beans.processing': {
    kind: 'bars',
    category: 'processing',
    rows: [{ label: 'Washed', value: 3 }],
  },
  'beans.roaster': { kind: 'bars', category: 'roaster', rows: [] },
  'beans.ratingByCountry': {
    kind: 'bars',
    category: 'rating',
    rows: [{ label: 'Kenya', value: 4 }],
  },
  'preps.usage': {
    kind: 'bars',
    category: 'preparation',
    rows: [{ label: 'V60', value: 7 }],
  },
  'preps.timeline': {
    kind: 'history',
    category: 'preparation',
    at: [at('2026-03-05T10:00:00')],
    series: [{ label: 'V60', values: [7] }],
  },
  'mills.ground': {
    kind: 'columns',
    unit: 'month',
    quantity: 'grams',
    points: [{ at: at('2026-03-05T10:00:00'), value: 49 }],
    total: 49,
  },
  'mills.timeline': {
    kind: 'history',
    category: 'mill',
    at: [at('2026-03-05T10:00:00')],
    series: [{ label: 'Niche', values: [3] }],
  },
};

/** The numbers and charts, as spies that count how often they are read. */
function valueSpies() {
  return {
    charts: Object.fromEntries(
      Object.entries(CHARTS).map(([id, data]) => [
        id,
        jasmine.createSpy(id).and.callFake(() => data),
      ]),
    ) as Record<ChartCardId, jasmine.Spy<() => ChartData>>,
    general: Object.fromEntries(
      STATISTIC_CARDS.general.map((id, index) => [
        id,
        jasmine.createSpy(id).and.returnValue(index + 1),
      ]),
    ) as Record<GeneralCardId, jasmine.Spy<() => number>>,
  };
}

/** A statistics store whose charts count how often they are worked out. */
export function fakeStatisticStore(settings: () => Settings) {
  // Set to the range of the real range store once the test bed stands.
  let range: Signal<IStatisticDateRange> = signal({
    mode: 'ALL',
    start: null,
    end: null,
  });
  const { charts, general } = valueSpies();
  const statistics = computed(() => settings().statistics);
  const cards = computed(() => {
    const saved = statistics().cards;
    return {
      general: cardOrder(saved, STATISTIC_CARDS.general),
      brews: cardOrder(saved, STATISTIC_CARDS.brews),
      beans: cardOrder(saved, STATISTIC_CARDS.beans),
      preps: cardOrder(saved, STATISTIC_CARDS.preps),
      mills: cardOrder(saved, STATISTIC_CARDS.mills),
    };
  });
  return {
    get range() {
      return range;
    },
    set range(next: Signal<IStatisticDateRange>) {
      range = next;
    },
    beanScope: computed((): StatisticBeanScope =>
      statistics().bean_scope === 'active' ? 'active' : 'range',
    ),
    beanDateField: computed(() => statistics().bean_date_field),
    cards,
    since: signal({
      overview: at('2019-03-02T10:00:00'),
      general: at('2019-03-02T10:00:00'),
      brews: at('2020-06-02T10:00:00'),
      preps: at('2020-06-02T10:00:00'),
      mills: at('2020-06-02T10:00:00'),
      beans: at('2025-03-01T10:00:00'),
    }),
    overview: computed(() => ({
      general: cards().general.filter((card) => card.on).length,
      brews: 995,
      beans: statistics().bean_scope === 'active' ? 23 : 41,
      preps: 6,
      mills: 1,
    })),
    general,
    charts,
    scopedBeans: computed(() =>
      Array.from(
        { length: statistics().bean_scope === 'active' ? 23 : 41 },
        () => ({}),
      ),
    ),
    stock: signal({ beans: 23, grams: 3400 }),
    brewDays: signal([{ at: at('2026-03-05T10:00:00'), count: 3 }]),
    beanRatingMax: signal(5),
    now: signal(Math.floor(Date.now() / 1000)),
  };
}

export type FakeStatisticStore = ReturnType<typeof fakeStatisticStore>;

export interface StatisticTestBed {
  store: FakeStatisticStore;
  settings: ReturnType<typeof signal<Settings>>;
  change: jasmine.Spy;
  heard: string[];
  /** `ModalController.create`. */
  create: jasmine.Spy;
  /** `ModalController.dismiss`. */
  dismiss: jasmine.Spy;
  split: ReturnType<typeof signal<boolean>>;
}

/**
 * Months in English for the specs of a describe block, as the app has them
 * in English; the locale of moment is global, so it is set back afterwards.
 */
export function useEnglishMonths(): void {
  let before = 'en';
  beforeAll(() => {
    before = moment.locale();
    moment.locale('en');
  });
  afterAll(() => moment.locale(before));
}

/** The test bed of the statistics pages in English, with a fake store. */
export function configureStatistics(
  providers: Provider[] = [],
): StatisticTestBed {
  const initial = new Settings();
  initial.statistics.bean_date_field = STATISTIC_BEAN_DATE_FIELD_ENUM.ROAST;
  const settings = signal(initial);
  const store = fakeStatisticStore(() => settings());
  const heard: string[] = [];
  const change = jasmine
    .createSpy('change')
    .and.callFake((patch: Parameters<typeof withPatch>[1]) => {
      settings.set(withPatch(settings(), patch) as Settings);
      return Promise.resolve(true);
    });
  const create = jasmine.createSpy('create');
  const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
  const split = signal(false);
  TestBed.configureTestingModule({
    imports: [TranslateModule.forRoot()],
    providers: [
      { provide: StatisticStore, useValue: store },
      { provide: SettingsStore, useValue: { settings } },
      { provide: SettingsCommands, useValue: { change } },
      { provide: UIAlert, useValue: { showMessage: () => Promise.resolve() } },
      {
        provide: LIVE_REGION,
        useValue: { announce: (message: string) => heard.push(message) },
      },
      {
        provide: CurrencyService,
        useValue: { getActualCurrencySymbol: () => '€' },
      },
      { provide: ModalController, useValue: { create, dismiss } },
      {
        provide: TabletLayoutService,
        useValue: { tablet: split, split },
      },
      provideRouter([]),
      ...providers,
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', en);
  translate.use('en');
  // The real range store, so that the sheet and the store share the period.
  store.range = TestBed.inject(StatisticRangeStore).range;
  return { store, settings, change, heard, create, dismiss, split };
}
