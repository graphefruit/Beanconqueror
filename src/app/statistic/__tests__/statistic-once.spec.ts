import {
  createEnvironmentInjector,
  EnvironmentInjector,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';
import { Chart, registerables } from 'chart.js';
import moment from 'moment';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { GreenBean } from '../../../classes/green-bean/green-bean';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { RoastingMachine } from '../../../classes/roasting-machine/roasting-machine';
import { Settings } from '../../../classes/settings/settings';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { UIHelper } from '../../../services/uiHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewStatsStore } from '../../../stores/brews/brew-stats.store';
import { BrewFact, toBrewFacts } from '../../../stores/brews/statistic-rules';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { StatisticRangeStore } from '../../../stores/statistics/statistic-range.store';
import { createMockTranslateService } from '../../../test-utils/mock-services';
import { StatisticPage, StatisticTab } from '../statistic.page';

function brew(date: string, fields: Partial<Brew>): Brew {
  const entry = new Brew();
  Object.assign(entry, fields);
  entry.config.unix_timestamp = moment(date).unix();
  return entry;
}

function added<T extends { config: { unix_timestamp: number } }>(
  entry: T,
  date: string,
  fields: Partial<T> = {},
): T {
  Object.assign(entry, fields);
  entry.config.unix_timestamp = moment(date).unix();
  return entry;
}

/** Grinders added in March 2026, the month of the tests. */
function marchMills(count: number): Mill[] {
  return Array.from({ length: count }, () =>
    added(new Mill(), '2026-03-05T10:00:00'),
  );
}

describe('StatisticPage - numbers and month groups are worked out once', () => {
  let page: StatisticPage;
  let mills: WritableSignal<readonly Mill[]>;
  let preparations: WritableSignal<readonly Preparation[]>;
  let beans: WritableSignal<readonly Bean[]>;
  let greenBeans: WritableSignal<readonly GreenBean[]>;
  let roastingMachines: WritableSignal<readonly RoastingMachine[]>;
  /** Called once each time the General numbers are worked out. */
  let currencySymbol: jasmine.Spy;
  let canvases: Record<string, HTMLCanvasElement>;
  let storedBrews: Brew[];
  let facts: WritableSignal<BrewFact[]>;

  function chartData(name: string) {
    const { labels, datasets } = Chart.getChart(canvases[name]).data;
    return { labels, data: datasets.map((dataset) => dataset.data) };
  }

  beforeEach(() => {
    jasmine.clock().install();
    mills = signal([
      added(new Mill(), '2026-03-05T10:00:00', { attachments: ['photo'] }),
      added(new Mill(), '2026-01-05T10:00:00'),
    ]);
    preparations = signal([
      added(new Preparation(), '2026-03-01T10:00:00'),
      added(new Preparation(), '2026-03-01T10:00:00', {
        attachments: ['a', 'b', 'c'],
      }),
      added(new Preparation(), '2026-03-01T10:00:00', { finished: true }),
    ]);
    beans = signal([added(new Bean(), '2026-03-01T10:00:00', { cost: 99.5 })]);
    greenBeans = signal([]);
    roastingMachines = signal([]);
    currencySymbol = jasmine.createSpy('symbol').and.returnValue('€');

    storedBrews = [
      brew('2026-03-20T10:00:00', {
        mill: 'm1',
        grind_weight: 18,
        brew_quantity: 250,
      }),
      brew('2026-02-10T10:00:00', {
        mill: 'm2',
        grind_weight: 15.5,
        brew_quantity: 300,
        brew_beverage_quantity: 36,
      }),
      brew('2026-03-20T18:00:00', {
        mill: 'm2',
        grind_weight: 17,
        brew_quantity: 40,
      }),
      brew('2026-03-02T08:00:00', {
        mill: 'm1',
        grind_weight: 0.5,
        brew_quantity: 200,
        brew_time: 90,
        attachments: ['photo'],
      }),
    ];

    facts = signal(toBrewFacts(storedBrews));

    TestBed.configureTestingModule({
      providers: [
        StatisticPage,
        { provide: GreenBeanStore, useValue: { entries: greenBeans } },
        {
          provide: RoastingMachineStore,
          useValue: { entries: roastingMachines },
        },
        {
          provide: BrewStatsStore,
          useValue: { facts },
        },
        {
          provide: UIHelper,
          useValue: {
            formateDate: (at: number, format: string) =>
              moment.unix(at).locale('en').format(format),
            getUnixTimestamp: () => moment('2026-03-25T12:00:00').unix(),
            formatSeconds: (seconds: number) => `${seconds} s`,
          },
        },
        { provide: BeanStore, useValue: { entries: beans } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: MillStore, useValue: { entries: mills } },
        { provide: PreparationStore, useValue: { entries: preparations } },
        { provide: TranslateService, useValue: createMockTranslateService({}) },
        {
          provide: CurrencyService,
          useValue: { getActualCurrencySymbol: currencySymbol },
        },
      ],
    });
    // The canvases of the Brews tab only, for drawing after render.
    TestBed.overrideComponent(StatisticPage, {
      set: {
        template: `@if (segment() === 'BREWS') {
          <canvas #brewChart></canvas>
          <canvas #brewsPerDayChart></canvas>
          <canvas #drinkingChart></canvas>
        }`,
        imports: [],
      },
    });
    page = TestBed.inject(StatisticPage);

    canvases = {};
    for (const name of [
      'drinkingChart',
      'brewChart',
      'brewsPerDayChart',
      'grindingChart',
      'grinderUsageTimelineChart',
    ] as const) {
      canvases[name] = document.createElement('canvas');
    }
  });

  /** Opens `tab` and draws its charts as the page does after rendering it. */
  function draw(tab: StatisticTab): void {
    page.segment.set(tab);
    page.drawCharts(page.charts(), canvases);
  }

  afterEach(() => {
    jasmine.clock().uninstall();
    for (const canvas of Object.values(canvases)) {
      Chart.getChart(canvas)?.destroy();
    }
  });

  describe('charts', () => {
    it('draws the brew charts by month and by day', () => {
      draw('BREWS');

      expect(chartData('drinkingChart')).toEqual({
        labels: ['February - 2026', 'March - 2026'],
        data: [[0.04, 0.49]],
      });
      expect(chartData('brewChart')).toEqual({
        labels: ['February - 2026', 'March - 2026'],
        data: [[1, 3]],
      });
      expect(chartData('brewsPerDayChart')).toEqual({
        labels: ['10.02.26', '02.03.26', '20.03.26'],
        data: [[1, 1, 2]],
      });
    });

    it('draws the grinder charts by month', () => {
      draw('GRINDERS');

      expect(chartData('grindingChart')).toEqual({
        labels: ['February - 2026', 'March - 2026'],
        data: [[15.5, 35.5]],
      });
      expect(chartData('grinderUsageTimelineChart')).toEqual({
        labels: ['February - 2026', 'March - 2026'],
        // The grinder used last first (m2), as legacy code drew it after the
        // Home tab had sorted the shared brew list newest first. Before that,
        // in stored order, legacy code drew m1 first: [[0, 2], [1, 1]]. The
        // order no longer depends on which tab was opened first.
        data: [
          [1, 1],
          [0, 2],
        ],
      });
    });

    it('draws the grinders in the same order whatever the stored order', () => {
      facts.set(toBrewFacts([...storedBrews].reverse()));

      draw('GRINDERS');

      expect(chartData('grinderUsageTimelineChart').data).toEqual([
        [1, 1],
        [0, 2],
      ]);
    });

    it('works the charts of a tab out once until the data changes', () => {
      page.segment.set('BREWS');
      const brews = page.charts();
      page.segment.set('GRINDERS');
      page.charts();
      page.segment.set('BREWS');

      expect(page.charts()).toBe(brews);

      facts.set(toBrewFacts(storedBrews.slice(1)));
      expect(page.charts()).not.toBe(brews);
      expect(page.charts().brewChart.data.datasets[0].data).toEqual([1, 2]);
    });

    it('works the charts out again for another range', () => {
      draw('BREWS');

      page.onRangeModeChange('LAST_MONTH');
      page.drawCharts(page.charts(), canvases);

      expect(chartData('brewChart')).toEqual({
        labels: ['February - 2026'],
        data: [[1]],
      });
    });

    it('has no charts on the General tab and destroys those of the tab before', () => {
      draw('BREWS');
      expect(Chart.getChart(canvases.brewChart)).toBeDefined();

      draw('GENERAL');

      expect(page.charts()).toEqual({});
      expect(Chart.getChart(canvases.brewChart)).toBeUndefined();
    });

    it('skips a chart whose canvas is not in the document', () => {
      page.segment.set('BREWS');
      page.drawCharts(page.charts(), { brewChart: canvases.brewChart });

      expect(Chart.getChart(canvases.brewChart)).toBeDefined();
      expect(Chart.getChart(canvases.drinkingChart)).toBeUndefined();
    });

    it('destroys its charts with the page', () => {
      const injector = createEnvironmentInjector(
        [StatisticPage],
        TestBed.inject(EnvironmentInjector),
      );
      const other = injector.get(StatisticPage);
      other.segment.set('BREWS');
      other.drawCharts(other.charts(), canvases);
      expect(Chart.getChart(canvases.brewChart)).toBeDefined();

      injector.destroy();

      expect(Chart.getChart(canvases.brewChart)).toBeUndefined();
    });
  });

  describe('drawing after render', () => {
    // The app registers them at start; a drawn chart needs them.
    beforeAll(() => Chart.register(...registerables));

    function render() {
      const fixture = TestBed.createComponent(StatisticPage);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const show = async (tab: StatisticTab) => {
        fixture.componentInstance.segment.set(tab);
        fixture.detectChanges();
        await fixture.whenStable();
      };
      return { fixture, element, show };
    }

    it('draws a tab once its canvases are rendered, without a fixed wait', async () => {
      const { fixture, element, show } = render();
      expect(element.querySelector('canvas')).toBeNull();

      await show('BREWS');

      const shown = Array.from(element.querySelectorAll('canvas'));
      expect(shown.length).toBe(3);
      expect(
        shown.map((canvas) => Chart.getChart(canvas)?.data.labels),
      ).toEqual([
        ['February - 2026', 'March - 2026'],
        ['10.02.26', '02.03.26', '20.03.26'],
        ['February - 2026', 'March - 2026'],
      ]);

      await show('GENERAL');
      expect(shown.map((canvas) => Chart.getChart(canvas))).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
      fixture.destroy();
    });

    it('does not draw a tab that was left before its cards were ready', async () => {
      const { fixture, element, show } = render();
      await fixture.whenStable();
      const draws = spyOn(
        fixture.componentInstance,
        'drawCharts',
      ).and.callThrough();
      fixture.componentInstance.segment.set('BREWS');
      fixture.detectChanges();
      expect(element.querySelectorAll('canvas').length).toBe(3);

      await show('GENERAL');

      expect(draws.calls.allArgs().map(([charts]) => charts)).toEqual([{}]);
      fixture.destroy();
    });
  });

  describe('numbers of the General tab', () => {
    const numbers = {
      mills: 2,
      preparations: 3,
      totalGround: 0.05,
      spentMoney: 99.5,
      brewsDrunk: 4,
      totalDrunk: 0.53,
      brewedTime: '90 s',
      photosTaken: 5,
      currencySymbol: '€',
    };
    // The three brews and the grinder of March 2026.
    const thisMonth = {
      ...numbers,
      mills: 1,
      totalGround: 0.04,
      brewsDrunk: 3,
      totalDrunk: 0.49,
    };

    it('are worked out once when the page is entered, for all time', () => {
      page.ionViewWillEnter();

      expect(page.general()).toEqual(numbers);
      expect(page.general()).toEqual(numbers);
      expect(currencySymbol.calls.count()).toBe(1);
    });

    it('leave out the archived grinders and preparation methods when they are not shown', () => {
      const settings = new Settings();
      settings.statistics.show_archived_preparations = false;
      settings.statistics.show_archived_mills = false;
      mills.update(([first, second]) => [
        first,
        Object.assign(second, { finished: true }),
      ]);
      (TestBed.inject(SettingsStore).settings as WritableSignal<Settings>).set(
        settings,
      );

      expect(page.general()).toEqual({ ...numbers, mills: 1, preparations: 2 });
    });

    it('are there for the first render, before the page is entered', () => {
      page.ngOnInit();

      expect(page.general()).toEqual(numbers);
    });

    it('are worked out once when the page is created and entered', () => {
      page.ngOnInit();
      page.general();
      page.ionViewWillEnter();

      expect(page.general()).toEqual(numbers);
      expect(currencySymbol.calls.count()).toBe(1);
    });

    it('are worked out again for another range, in the range store', () => {
      page.ionViewWillEnter();
      page.general();

      page.onRangeModeChange('THIS_MONTH');

      expect(page.general()).toEqual(thisMonth);
      expect(TestBed.inject(StatisticRangeStore).range().mode).toBe(
        'THIS_MONTH',
      );
    });

    it('are for all time again each time the page is entered', () => {
      page.ionViewWillEnter();
      page.onRangeModeChange('THIS_MONTH');
      mills.update((stored) => [...stored, ...marchMills(4)]);

      page.ionViewWillEnter();

      expect(page.general()).toEqual({ ...numbers, mills: 6 });
      expect(TestBed.inject(StatisticRangeStore).range().mode).toBe('ALL');
    });

    /** Opens the page for this month and reads the numbers once. */
    function openThisMonth(): void {
      page.ionViewWillEnter();
      page.onRangeModeChange('THIS_MONTH');
      page.general();
    }

    it('follow a change of the brews while the page stays open', () => {
      openThisMonth();

      facts.set(toBrewFacts(storedBrews.slice(1)));

      expect(page.general()).toEqual({
        ...thisMonth,
        totalGround: 0.02,
        brewsDrunk: 2,
        totalDrunk: 0.24,
      });
      expect(page.rangeMode()).toBe('THIS_MONTH');
    });

    it('follow a change of the beans while the page stays open', () => {
      openThisMonth();

      beans.update((stored) => [
        ...stored,
        added(new Bean(), '2026-03-02T10:00:00', { cost: 10 }),
      ]);

      expect(page.general()).toEqual({ ...thisMonth, spentMoney: 109.5 });
    });

    it('follow a change of the grinders while the page stays open', () => {
      openThisMonth();

      mills.update((stored) => [...stored, ...marchMills(5)]);

      expect(page.general()).toEqual({ ...thisMonth, mills: 6 });
    });

    it('follow a change of the preparation methods while the page stays open', () => {
      openThisMonth();

      preparations.update((stored) => stored.slice(1));

      expect(page.general()).toEqual({ ...thisMonth, preparations: 2 });
    });

    it('follow a change of the green beans while the page stays open', () => {
      openThisMonth();

      greenBeans.set([
        added(new GreenBean(), '2026-03-03T10:00:00', {
          attachments: ['a', 'b'],
        }),
      ]);

      expect(page.general()).toEqual({ ...thisMonth, photosTaken: 7 });
    });

    it('follow a change of the roasting machines while the page stays open', () => {
      openThisMonth();

      roastingMachines.set([
        added(new RoastingMachine(), '2026-03-03T10:00:00', {
          attachments: ['a'],
        }),
      ]);

      expect(page.general()).toEqual({ ...thisMonth, photosTaken: 6 });
    });
  });
});
