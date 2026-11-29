import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { environment } from '../../../environments/environment';
import {
  getDefaultStatisticDateRange,
  IStatisticDateRange,
} from '../../../services/statistic/statistic-date-range';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import {
  UnwrappedService,
  UnwrappedStats,
} from '../../../services/unwrapped/unwrapped.service';
import {
  BeanUsage,
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { StoredBrew } from '../../../stores/brews/brew-overview-rules';
import {
  BrewOverview,
  BrewOverviewStore,
} from '../../../stores/brews/brew-overview.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { StatisticRangeStore } from '../../../stores/statistics/statistic-range.store';
import { DashboardPage } from '../dashboard.page';

interface FakeBean {
  finished: boolean;
  weight: number;
  frozenDate: string;
  unfrozenDate: string;
  frozenGroupId: string;
  roastingDate: string;
  buyDate: string;
  openDate: string;
  config: { uuid: string; unix_timestamp: number };
}

function bean(
  uuid: string,
  weight: number,
  extra: Partial<FakeBean> = {},
): FakeBean {
  return {
    finished: false,
    weight,
    frozenDate: '',
    unfrozenDate: '',
    frozenGroupId: '',
    roastingDate: '',
    buyDate: '',
    openDate: '',
    config: { uuid, unix_timestamp: 0 },
    ...extra,
  };
}

function storedBrew(uuid: string, at: number): StoredBrew {
  return { bean: 'open', config: { uuid, unix_timestamp: at }, rating: 3 };
}

const used = (grams: number): BeanUsage => ({ ...NO_USAGE, grams });

const NOW = new Date(2026, 2, 1, 12, 0, 0);
const nowUnix = () => moment(NOW).unix();

const freezing = () =>
  Object.assign(new Settings(), { freeze_coffee_beans: true });

/** The page on top of stores whose signals the tests set. */
function setUp(
  providers: { provide: unknown; useValue: unknown }[] = [],
  imports: unknown[] = [],
) {
  const overview = signal<BrewOverview>({
    count: 0,
    lastBrewAt: undefined,
    recent: [],
  });
  const beans = signal<readonly FakeBean[]>([]);
  const usage = signal<ReadonlyMap<string, BeanUsage>>(new Map());
  const mills = signal<readonly unknown[]>([]);
  const preparations = signal<readonly unknown[]>([]);
  const settings = signal(new Settings());
  const range = signal<IStatisticDateRange>(getDefaultStatisticDateRange());
  const countInPeriod = computed(() => overview().count);
  const getUnwrappedData = jasmine
    .createSpy('getUnwrappedData')
    .and.returnValue(null);
  const unwrapped = { getUnwrappedData, getAvailableYears: () => [] };

  TestBed.configureTestingModule({
    imports: [TranslateModule.forRoot(), ...imports],
    providers: [
      provideRouter([]),
      DashboardPage,
      { provide: BrewOverviewStore, useValue: { overview, countInPeriod } },
      { provide: BeanStore, useValue: { entries: beans } },
      { provide: BeanUsageStore, useValue: { usage } },
      { provide: MillStore, useValue: { entries: mills } },
      { provide: PreparationStore, useValue: { entries: preparations } },
      { provide: SettingsStore, useValue: { settings } },
      { provide: StatisticRangeStore, useValue: { range } },
      { provide: UnwrappedService, useValue: unwrapped },
      { provide: UIBrewHelper, useValue: {} },
      { provide: ModalController, useValue: {} },
      ...providers,
    ],
  });
  return {
    overview,
    beans,
    usage,
    mills,
    preparations,
    settings,
    range,
    countInPeriod,
    getUnwrappedData,
    page: () => TestBed.inject(DashboardPage),
  };
}

describe('DashboardPage', () => {
  let originalFlag: boolean;

  beforeEach(() => {
    originalFlag = environment.SHOW_UNWRAPPED;
    environment.SHOW_UNWRAPPED = false;
    jasmine.clock().install();
    jasmine.clock().mockDate(NOW);
  });

  afterEach(() => {
    environment.SHOW_UNWRAPPED = originalFlag;
    jasmine.clock().uninstall();
  });

  describe('counters', () => {
    it('counts all brews and the beans explored', () => {
      const t = setUp();
      t.overview.set({ count: 14, lastBrewAt: undefined, recent: [] });
      t.beans.set([
        bean('a', 0),
        bean('b', 0, { frozenGroupId: 'g' }),
        bean('c', 0, { frozenGroupId: 'g' }),
      ]);
      const page = t.page();
      page.ionViewWillEnter();

      expect(page.brewCount()).toBe(14);
      expect(page.beanCount()).toBe(2);
    });

    it('follows a brew added or removed', () => {
      const t = setUp();
      const page = t.page();

      expect(page.brewCount()).toBe(0);
      t.overview.set({ count: 1, lastBrewAt: 5, recent: [] });
      expect(page.brewCount()).toBe(1);
    });

    it('counts the brews in the period chosen in the statistics', () => {
      const t = setUp();
      const page = t.page();

      expect(page.brewCount).toBe(t.countInPeriod);
    });

    it('counts the beans by the date field of the statistics in the period', () => {
      const t = setUp();
      t.beans.set([
        bean('added', 0, { config: { uuid: 'added', unix_timestamp: 15 } }),
        bean('roasted', 0, { roastingDate: '2026-02-10T10:00:00.000Z' }),
        bean('old', 0, { config: { uuid: 'old', unix_timestamp: 5 } }),
      ]);
      const page = t.page();
      expect(page.beanCount()).toBe(3);

      t.range.set({ mode: 'CUSTOM', start: 10, end: 20 });
      expect(page.beanCount()).toBe(1);

      const roasted = moment('2026-02-10T10:00:00.000Z').unix();
      t.range.set({ mode: 'CUSTOM', start: roasted, end: roasted });
      expect(page.beanCount()).toBe(0);
      const settings = new Settings();
      settings.statistics.bean_date_field =
        STATISTIC_BEAN_DATE_FIELD_ENUM.ROAST;
      t.settings.set(settings);
      expect(page.beanCount()).toBe(1);
    });

    it('gives the time without coffee from the last brew', () => {
      const t = setUp();
      const page = t.page();

      expect(page.withoutCoffee()).toEqual({ amount: 0, unit: 'DAYS' });

      t.overview.set({
        count: 1,
        lastBrewAt: nowUnix() - 3 * 3600,
        recent: [],
      });
      expect(page.withoutCoffee()).toEqual({ amount: 3, unit: 'HOURS' });
    });

    it('reads the clock again on each visit', () => {
      const t = setUp();
      t.overview.set({ count: 1, lastBrewAt: nowUnix() - 60, recent: [] });
      const page = t.page();

      expect(page.withoutCoffee()).toEqual({ amount: 1, unit: 'ONE_MINUTE' });

      jasmine.clock().tick(2 * 3600 * 1000);
      page.ionViewWillEnter();
      expect(page.withoutCoffee()).toEqual({ amount: 2, unit: 'HOURS' });
    });

    it('sums what is left of the open and of the frozen beans', () => {
      const t = setUp();
      t.beans.set([
        bean('open', 250),
        bean('blend', 1000),
        bean('frozen', 40, { frozenDate: '2026-01-01' }),
        bean('finished', 500, { finished: true }),
      ]);
      t.usage.set(
        new Map([
          ['open', used(53.5)],
          ['frozen', used(15)],
          ['finished', used(18)],
        ]),
      );
      const page = t.page();

      expect(page.beansLeft()).toBe('1.2 kg');
      expect(page.frozenBeansLeft()).toBe('25 g');

      t.beans.update((beans) =>
        beans.filter((entry) => entry.config.uuid !== 'blend'),
      );
      expect(page.beansLeft()).toBe('196.5 g');
      t.usage.set(new Map());
      expect(page.beansLeft()).toBe('250 g');
    });

    it('knows whether beans are frozen', () => {
      const t = setUp();
      const page = t.page();
      expect(page.freezing()).toBeFalse();

      t.settings.set(freezing());
      expect(page.freezing()).toBeTrue();
    });
  });

  describe('newest brews', () => {
    it('gives a copy of each stored brew as a brew instance', () => {
      const t = setUp();
      const stored = storedBrew('a', 5);
      t.overview.set({ count: 1, lastBrewAt: 5, recent: [stored] });
      const page = t.page();

      const [brew] = page.brews();

      expect(brew).toBeInstanceOf(Brew);
      expect(brew.config.uuid).toBe('a');
      expect(brew.rating).toBe(3);
      brew.config.unix_timestamp = 9;
      expect((stored.config as { unix_timestamp: number }).unix_timestamp).toBe(
        5,
      );
    });

    it('builds new instances when a bean, grinder or method changes', () => {
      const t = setUp();
      t.overview.set({ count: 1, lastBrewAt: 5, recent: [storedBrew('a', 5)] });
      const page = t.page();
      const before = page.brews()[0];

      t.beans.set([bean('open', 0, { finished: true })]);
      const afterBean = page.brews()[0];
      t.mills.set([{}]);
      const afterMill = page.brews()[0];
      t.preparations.set([{}]);

      expect(afterBean).not.toBe(before);
      expect(afterMill).not.toBe(afterBean);
      expect(page.brews()[0]).not.toBe(afterMill);
    });
  });

  describe('Unwrapped', () => {
    const stats = { year: 2026 } as UnwrappedStats;

    for (let month = 0; month < 11; month++) {
      it(`is hidden in month ${month + 1} even with 2026 data`, () => {
        const t = setUp();
        t.getUnwrappedData.and.returnValue(stats);
        jasmine.clock().mockDate(new Date(2026, month, 15));

        expect(t.page().showUnwrappedButton()).toBeFalse();
        expect(t.getUnwrappedData).not.toHaveBeenCalled();
      });
    }

    for (const date of [
      new Date(2026, 11, 1),
      new Date(2027, 0, 1),
      new Date(2027, 0, 31, 23, 59, 59),
    ]) {
      it(`is shown on ${date.toISOString()} with 2026 data`, () => {
        const t = setUp();
        t.getUnwrappedData.and.returnValue(stats);
        jasmine.clock().mockDate(date);

        expect(t.page().showUnwrappedButton()).toBeTrue();
        expect(t.getUnwrappedData).toHaveBeenCalledWith(2026);
      });
    }

    for (const date of [new Date(2026, 11, 15), new Date(2027, 0, 15)]) {
      it(`is hidden on ${date.toISOString()} without 2026 data`, () => {
        const t = setUp();
        jasmine.clock().mockDate(date);

        expect(t.page().showUnwrappedButton()).toBeFalse();
      });
    }

    for (const date of [new Date(2027, 1, 1), new Date(2027, 11, 1)]) {
      it(`is hidden on ${date.toISOString()}`, () => {
        const t = setUp();
        t.getUnwrappedData.and.returnValue(stats);
        jasmine.clock().mockDate(date);

        expect(t.page().showUnwrappedButton()).toBeFalse();
      });
    }

    it('appears once there are 2026 brews', () => {
      const t = setUp();
      jasmine.clock().mockDate(new Date(2026, 11, 15));
      const page = t.page();
      expect(page.showUnwrappedButton()).toBeFalse();

      t.getUnwrappedData.and.returnValue(stats);
      t.overview.set({ count: 1, lastBrewAt: 5, recent: [] });
      expect(page.showUnwrappedButton()).toBeTrue();
    });

    it('appears on the first visit in December', () => {
      const t = setUp();
      t.getUnwrappedData.and.returnValue(stats);
      jasmine.clock().mockDate(new Date(2026, 10, 30, 23, 59));
      const page = t.page();
      expect(page.showUnwrappedButton()).toBeFalse();

      jasmine.clock().tick(2 * 60 * 1000);
      page.ionViewWillEnter();
      expect(page.showUnwrappedButton()).toBeTrue();
    });

    it('is shown with the flag whatever the date and data', () => {
      const t = setUp();
      jasmine.clock().mockDate(new Date(2026, 9, 26));
      environment.SHOW_UNWRAPPED = true;

      expect(t.page().showUnwrappedButton()).toBeTrue();
      expect(t.getUnwrappedData).not.toHaveBeenCalled();
    });
  });

  describe('adding a brew', () => {
    let addBrew: jasmine.Spy;
    let longPressAddBrew: jasmine.Spy;
    let navigate: jasmine.Spy;

    beforeEach(() => {
      addBrew = jasmine.createSpy('addBrew');
      longPressAddBrew = jasmine.createSpy('longPressAddBrew').and.resolveTo();
      navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    });

    function page() {
      return setUp([
        { provide: UIBrewHelper, useValue: { addBrew, longPressAddBrew } },
        { provide: Router, useValue: { navigate } },
      ]).page();
    }

    it('shows the brews once the brew form is closed', async () => {
      addBrew.and.resolveTo(true);

      await page().addBrew();

      expect(navigate).toHaveBeenCalledOnceWith(['/home/brews']);
    });

    it('stays on the dashboard when the brew form was not opened', async () => {
      addBrew.and.resolveTo(false);

      await page().addBrew();

      expect(navigate).not.toHaveBeenCalled();
    });

    it('opens the long press choice and then the brews', async () => {
      const event = new Event('long-press', { cancelable: true });

      await page().longPressAdd(event);

      expect(event.defaultPrevented).toBeTrue();
      expect(longPressAddBrew).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledOnceWith(['/home/brews']);
    });
  });
});

/** Headings a screen reader lists: role="none" takes the h4 out. */
function headings(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      '[role="heading"], h1, h2, h3, h4, h5, h6',
    ),
  ].filter((heading) => heading.getAttribute('role') !== 'none');
}

describe('DashboardPage - rendering', () => {
  let originalFlag: boolean;

  beforeEach(() => {
    originalFlag = environment.SHOW_UNWRAPPED;
    environment.SHOW_UNWRAPPED = false;
  });

  afterEach(() => {
    environment.SHOW_UNWRAPPED = originalFlag;
  });

  function render() {
    const t = setUp([], [DashboardPage]);
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    const content = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-content',
    );
    const titles = () =>
      [...content.querySelectorAll('.card-title-text')].map((title) =>
        title.textContent.replace(/\s+/g, ' ').trim(),
      );
    return { ...t, fixture, content, titles };
  }

  it('has "Last brews" as a level-2 heading and no figure as a heading', () => {
    const { content } = render();

    expect(
      headings(content).map((heading) => [
        heading.getAttribute('aria-level'),
        heading.textContent.trim(),
      ]),
    ).toEqual([['2', 'PAGE_HOME_LAST_BREWS']]);
    // The figures are shown, as text.
    expect(content.textContent).toContain('PAGE_HOME_TOTAL_BREWS');
    expect(content.textContent).toContain('PAGE_HOME_BEANS_EXPLORED');
    expect(content.textContent).toContain('PAGE_BREWS_NO_ENTRIES');
  });

  it('shows a change of the stores on the next check', () => {
    const t = render();
    expect(t.titles()).toEqual(['0', '0', '0', '0 g']);

    t.overview.set({ count: 1, lastBrewAt: undefined, recent: [] });
    t.beans.set([bean('a', 250)]);
    t.fixture.detectChanges();

    expect(t.titles()).toEqual(['1', '0', '1', '250 g']);
    expect(t.content.textContent).toMatch(/PAGE_HOME_TOTAL_BREW(?!S)/);
    expect(t.content.textContent).toMatch(/PAGE_HOME_BEAN_EXPLORED(?!S)/);
  });

  it('shows the frozen beans apart when freezing is on', () => {
    const t = render();
    t.settings.set(freezing());
    t.fixture.detectChanges();

    expect(t.titles()[3]).toBe('0 g 0 g');
  });
});
