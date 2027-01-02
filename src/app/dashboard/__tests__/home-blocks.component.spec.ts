import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Settings } from '../../../classes/settings/settings';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { environment } from '../../../environments/environment';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { UnwrappedService } from '../../../services/unwrapped/unwrapped.service';
import {
  BeanUsage,
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { StoredBrew } from '../../../stores/brews/brew-overview-rules';
import {
  BrewOverview,
  BrewOverviewStore,
} from '../../../stores/brews/brew-overview.store';
import { AppClock } from '../../../stores/core/app-clock';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { WaterStore } from '../../../stores/waters/water.store';
import { BeanCardComponent } from '../../beans/bean-card/bean-card.component';
import { BeanMenu } from '../../beans/bean-menu';
import { BrewCardComponent } from '../../brew/brew-card/brew-card.component';
import { BrewMenu } from '../../brew/brew-menu';
import { HomeBlocksComponent } from '../home-blocks/home-blocks.component';
import { HomeRepeatSheetComponent } from '../home-repeat-sheet/home-repeat-sheet.component';

// Thursday, 17 December 2026, 14:40.
const NOW = new Date(2026, 11, 17, 14, 40).getTime();
const at = (hoursAgo: number) => Math.floor(NOW / 1000) - hoursAgo * 3600;

function bean(uuid: string, weight: number, extra: object = {}) {
  return {
    name: uuid,
    finished: false,
    weight,
    frozenDate: '',
    unfrozenDate: '',
    config: { uuid },
    ...extra,
  };
}

function brew(
  uuid: string,
  method: string,
  hoursAgo: number,
  beanUuid = 'guji',
): StoredBrew {
  return {
    bean: beanUuid,
    method_of_preparation: method,
    config: { uuid, unix_timestamp: at(hoursAgo) },
  };
}

const prep = (uuid: string, name: string, finished = false) => ({
  name,
  type: 'V60',
  finished,
  config: { uuid },
});

const TEXTS = {
  REPEAT: 'Repeat',
  PAGE_HOME_LAST_BREWS: 'Last brews',
  HOME_ALL: 'All',
  HOME_ALL_REPEAT: ' to repeat',
  HOME_ALL_BREWS: 'All {{count}} brews',
  HOME_ALMOST_EMPTY: 'Almost empty',
  NAV_BEANS: 'Beans',
  NAV_STATISTICS: 'Statistics',
  HOME_THIS_WEEK: 'This week',
  HOME_LAST_COFFEE: 'Last coffee',
  HOME_STOCK: 'Stock',
  HOME_FROZEN: '{{weight}} frozen',
  HOME_STATS_OPEN: 'Open statistics',
  HOME_RECAP_HIDE: 'Hide recap',
  HOME_RECAP_HIDDEN: 'Recap hidden',
  HOME_REPEAT_ARCHIVED: '{{bean}} archived',
  HOME_REPEAT_FROZEN: '{{bean}} frozen',
  HOME_REPEAT_CHOOSE: 'choose the bean anew',
  HOME_REPEAT_SAY: 'Repeat: {{row}}',
  TODAY: 'Today',
  YESTERDAY: 'Yesterday',
  PREPARATION_LIST_DATE: 'MMM\u00a0D',
  PREPARATION_LIST_DATE_YEAR: 'MMM\u00a0D, YYYY',
  STATISTIC_QTY_BREWS_ONE: '{{count}} brew',
  STATISTIC_QTY_BREWS_OTHER: '{{count}} brews',
  STATISTIC_QTY_BEANS_ONE: '{{count}} bean',
  STATISTIC_QTY_BEANS_OTHER: '{{count}} beans',
  STATISTIC_QTY_KILOGRAMS_ONE: '{{count}} kilogram',
  STATISTIC_QTY_KILOGRAMS_OTHER: '{{count}} kilograms',
  UNWRAPPED: { BUTTON: { TITLE: 'Unwrap your year!' } },
};

function setUp() {
  const overview = signal<BrewOverview>({
    count: 0,
    lastBrewAt: undefined,
    recent: [],
    week: 0,
    newestByMethod: new Map(),
  });
  const beans = signal<readonly unknown[]>([]);
  const usage = signal<ReadonlyMap<string, BeanUsage>>(new Map());
  const preparations = signal<readonly unknown[]>([]);
  const settings = signal(new Settings());
  const change = jasmine
    .createSpy('change')
    .and.callFake((patch: { statistics?: object }) => {
      settings.update((current) =>
        Object.assign(new Settings(), current, {
          statistics: { ...current.statistics, ...patch.statistics },
        }),
      );
      return Promise.resolve(true);
    });
  const hasData = signal(false);
  const unwrapped = {
    hasUnwrappedData: () => hasData(),
    getUnwrappedData: jasmine
      .createSpy('getUnwrappedData')
      .and.returnValue(null),
    getAvailableYears: () => [],
  };
  const brewMenu = {
    run: jasmine.createSpy('run').and.resolveTo(),
    pick: jasmine.createSpy('pick').and.resolveTo(undefined),
    nameOf: (shown: { bean: string }) => `Bean ${shown.bean}`,
  };
  const beanMenu = {
    run: jasmine.createSpy('run').and.resolveTo(),
    pick: jasmine.createSpy('pick').and.resolveTo('ARCHIVE'),
  };
  const undo = jasmine.createSpy('showUndoToast').and.resolveTo(false);
  const modal = jasmine.createSpyObj<ModalController>('ModalController', [
    'create',
    'dismiss',
  ]);
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      provideRouter([]),
      { provide: BrewOverviewStore, useValue: { overview } },
      { provide: BeanStore, useValue: { entries: beans } },
      { provide: BeanUsageStore, useValue: { usage } },
      { provide: MillStore, useValue: { entries: signal([]) } },
      { provide: WaterStore, useValue: { entries: signal([]) } },
      { provide: VesselStore, useValue: { entries: signal([]) } },
      { provide: BrewListStore, useValue: { references: signal({}) } },
      { provide: PreparationStore, useValue: { entries: preparations } },
      { provide: SettingsStore, useValue: { settings } },
      { provide: SettingsCommands, useValue: { change } },
      { provide: UIAlert, useValue: {} },
      { provide: UnwrappedService, useValue: unwrapped },
      { provide: UIToast, useValue: { showUndoToast: undo } },
      { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      { provide: BrewMenu, useValue: brewMenu },
      { provide: BeanMenu, useValue: beanMenu },
      { provide: ReducedMotion, useValue: { on: signal(true) } },
      { provide: ModalController, useValue: modal },
      {
        provide: AppClock,
        useValue: {
          now: signal(NOW),
          today: signal(new Date(NOW).setHours(0, 0, 0, 0)),
        },
      },
    ],
  });
  TestBed.overrideComponent(HomeBlocksComponent, {
    remove: { imports: [BrewCardComponent, BeanCardComponent] },
    add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', TEXTS);
  translate.use('en');
  const fixture = TestBed.createComponent(HomeBlocksComponent);
  const element = fixture.nativeElement as HTMLElement;
  const render = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const text = (selector: string) =>
    [...element.querySelectorAll(selector)].map((each) =>
      (each.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
  return {
    overview,
    beans,
    usage,
    preparations,
    settings,
    change,
    hasData,
    brewMenu,
    beanMenu,
    undo,
    fixture,
    element,
    render,
    text,
  };
}

/** Four methods, each with a newest brew; the AeroPress is archived. */
function withMethods(t: ReturnType<typeof setUp>): void {
  t.preparations.set([
    prep('v60', 'V60 02'),
    prep('esp', 'Espresso'),
    prep('aero', 'AeroPress', true),
    prep('chemex', 'Chemex'),
    prep('kalita', 'Kalita'),
  ]);
  t.beans.set([bean('guji', 250), bean('kiambu', 250, { finished: true })]);
  const newest = new Map([
    ['v60', brew('a', 'v60', 1, 'kiambu')],
    ['esp', brew('b', 'esp', 3)],
    ['aero', brew('c', 'aero', 2)],
    ['chemex', brew('d', 'chemex', 30)],
    ['kalita', brew('e', 'kalita', 50)],
  ]);
  t.overview.set({
    count: 6013,
    lastBrewAt: at(1),
    recent: [brew('a', 'v60', 1), brew('b', 'esp', 3), brew('c', 'aero', 2)],
    week: 17,
    newestByMethod: newest,
  });
}

describe('HomeBlocksComponent', () => {
  let flag: boolean;

  beforeEach(() => {
    flag = environment.SHOW_UNWRAPPED;
    environment.SHOW_UNWRAPPED = false;
  });

  afterEach(() => {
    environment.SHOW_UNWRAPPED = flag;
  });

  it('shows the blocks in the order of the app, each with its head', async () => {
    const t = setUp();
    withMethods(t);
    t.beans.update((beans) => [...beans, bean('low', 200), bean('lower', 100)]);
    t.usage.set(
      new Map([
        ['low', { ...NO_USAGE, grams: 160 }],
        ['lower', { ...NO_USAGE, grams: 95 }],
      ]),
    );
    await t.render();

    expect(t.text('h2')).toEqual([
      'Repeat',
      'Last brews',
      'Almost empty',
      'Statistics',
    ]);
    expect(t.element.querySelectorAll('app-brew-card').length).toBe(3);
    expect(t.text('.all')).toEqual(['All 6,013 brews']);
    expect([...t.element.querySelectorAll('app-bean-card')].length).toBe(2);
    // Two beans only: no way on to the bean list.
    expect(t.element.querySelector('[data-block="home.low"] .more')).toBeNull();
  });

  it('heads a block 18/650, with 10 to its card, however tall "All" beside it is', async () => {
    const t = setUp();
    withMethods(t);
    await t.render();
    for (const [name, value] of [
      ['--bq-type-state-head', '18px'],
      ['--bq-leading-subhead', '1.3'],
      ['--bq-group-before', '26px'],
      ['--bq-group-after', '10px'],
      ['--bq-gutter', '16px'],
      ['--bq-touch-target', '44px'],
      ['--bq-space-3', '12px'],
      ['--bq-text-primary', 'rgb(1, 2, 3)'],
    ]) {
      t.element.style.setProperty(name, value);
    }
    const section = t.element.querySelector('[data-block="home.repeat"]');
    const heading = getComputedStyle(section.querySelector('h2'));

    expect(heading.fontSize).toBe('18px');
    expect(heading.fontWeight).toBe('650');
    expect(heading.color).toBe('rgb(1, 2, 3)');
    expect(getComputedStyle(section).marginTop).toBe('26px');
    expect(section.querySelector('.more')).not.toBeNull();
    // 23.4 of the heading and 10 below it.
    expect(
      section.querySelector('.head').getBoundingClientRect().height,
    ).toBeCloseTo(33.4, 0);
  });

  it('repeats the newest brew of each open method, the last first, and names an archived bean', async () => {
    const t = setUp();
    withMethods(t);
    await t.render();

    const rows = [...t.element.querySelectorAll('[data-repeat]')];
    expect(rows.map((row) => row.getAttribute('data-repeat'))).toEqual([
      'a',
      'b',
      'd',
    ]);
    // Ionic hands the name of the row on to its inner button.
    expect(
      rows[0].getAttribute('aria-label') ??
        rows[0].shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
    ).toBe(
      'Repeat: V60 02, Today 13:40, Bean kiambu, kiambu archived, choose the bean anew',
    );
    expect(t.text('[data-repeat="a"] .note')).toEqual(['kiambu archived']);
    // The sign of repeating is that of the menu of a bean.
    expect(rows[0].querySelector('.sign').getAttribute('name')).toBe(
      'repeat-outline',
    );
    expect(t.text('[data-repeat] .when')).toEqual([
      'Today 13:40',
      'Today 11:40',
      'Yesterday 08:40',
    ]);

    (rows[1] as HTMLElement).click();
    await t.render();

    expect(t.brewMenu.run).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ method_of_preparation: 'esp' }),
      BREW_ACTION.REPEAT,
    );
  });

  it('offers all methods in a sheet from the fourth one on', async () => {
    const t = setUp();
    withMethods(t);
    const pick = spyOn(HomeRepeatSheetComponent, 'pick').and.resolveTo('e');
    await t.render();

    t.element
      .querySelector<HTMLElement>('[data-block="home.repeat"] .more')
      ?.click();
    await t.render();

    expect(pick).toHaveBeenCalledOnceWith(
      jasmine.anything(),
      false,
      'Repeat',
      jasmine.any(Array),
    );
    expect(pick.calls.mostRecent().args[3].length).toBe(4);
    expect(t.brewMenu.run).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ method_of_preparation: 'kalita' }),
      BREW_ACTION.REPEAT,
    );
  });

  it('says all figures of the statistics card and shows the frozen rest from a gram', async () => {
    const t = setUp();
    withMethods(t);
    t.beans.set([
      bean('guji', 1000),
      bean('ice', 500, { frozenDate: '2026-12-01' }),
    ]);
    t.usage.set(
      new Map([
        ['guji', { ...NO_USAGE, grams: 490 }],
        ['ice', { ...NO_USAGE, grams: 320 }],
      ]),
    );
    await t.render();

    const card = t.element.querySelector('.figures');
    expect(card?.getAttribute('href')).toBe('/home/dashboard/statistic');
    expect(card?.getAttribute('aria-label')).toBe(
      'Open statistics, This week 17 brews, Last coffee 1 hour ago, Stock 1 bean, 0.5 kilograms, 180 g frozen',
    );
    expect(t.text('.figures dd')).toEqual([
      '17 brews',
      '1 hr. ago',
      '1 bean · 0.5 kg',
      '180 g frozen',
    ]);

    t.usage.set(new Map([['ice', { ...NO_USAGE, grams: 499.6 }]]));
    await t.render();
    expect(t.text('.figures .frozen')).toEqual([]);
  });

  it('leaves out what is switched off and follows the order of the settings', async () => {
    const t = setUp();
    withMethods(t);
    t.settings.set(
      Object.assign(new Settings(), {
        statistics: {
          cards: {
            'home.stats': { pos: 1, on: true },
            'home.repeat': { pos: 2, on: false },
          },
        },
      }),
    );
    await t.render();

    expect(t.text('h2')).toEqual(['Statistics', 'Last brews']);
  });

  it('offers the recap of the year until it is opened or hidden, with undo', async () => {
    const t = setUp();
    withMethods(t);
    t.hasData.set(true);
    await t.render();

    expect(t.text('.recap .open')).toEqual(['Unwrap your year!']);
    t.undo.and.resolveTo(true);
    t.element.querySelector<HTMLElement>('.recap .hide')?.click();
    await t.render();
    await new Promise((resolve) => setTimeout(resolve));
    await t.render();

    expect(t.change.calls.allArgs()).toEqual([
      [{ statistics: { recap_hidden: 2026 } }],
      [{ statistics: { recap_hidden: 0 } }],
    ]);
    expect(t.undo).toHaveBeenCalledOnceWith('HOME_RECAP_HIDDEN');
    expect(t.element.querySelector('.recap')).not.toBeNull();

    t.element.querySelector<HTMLElement>('.recap .open')?.click();
    await t.render();
    expect(t.change).toHaveBeenCalledWith({
      statistics: { recap_hidden: 2026 },
    });
    expect(t.element.querySelector('.recap')).toBeNull();
  });

  it('moves the focus to the next block once the recap is hidden', async () => {
    const t = setUp();
    withMethods(t);
    t.hasData.set(true);
    document.body.appendChild(t.element);
    await t.render();

    t.element.querySelector<HTMLElement>('.recap .hide')?.click();
    await t.render();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(document.activeElement?.classList.contains('more')).toBeTrue();
    t.element.remove();
  });

  it('counts the bags of a coffee together before it is almost empty', async () => {
    const t = setUp();
    withMethods(t);
    const coffee = ['low', 'full'].map((uuid) => ({
      ...bean(uuid, 200),
      packGroupId: 'coffee',
    }));
    t.beans.set(coffee);
    t.usage.set(new Map([['low', { ...NO_USAGE, brews: 9, grams: 190 }]]));
    await t.render();
    expect(t.element.querySelector('[data-block="home.low"]')).toBeNull();

    t.beans.set([coffee[0], { ...coffee[1], finished: true }]);
    await t.render();
    expect(t.element.querySelectorAll('app-bean-card').length).toBe(1);
  });

  it('acts on a bean almost empty through its menu', async () => {
    const t = setUp();
    withMethods(t);
    t.beans.set([bean('low', 200)]);
    t.usage.set(new Map([['low', { ...NO_USAGE, grams: 190 }]]));
    await t.render();

    const card = t.element.querySelector('app-bean-card');
    card?.dispatchEvent(new CustomEvent('more'));
    await t.render();

    expect(t.beanMenu.pick).toHaveBeenCalledTimes(1);
    expect(t.beanMenu.run).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ config: { uuid: 'low' } }),
      'ARCHIVE',
    );
  });

  it('is out of reach as a preview, with heads one level down beside the list', async () => {
    const t = setUp();
    withMethods(t);
    t.fixture.componentRef.setInput('preview', true);
    t.fixture.componentRef.setInput('level', 3);
    await t.render();

    expect(t.element.hasAttribute('inert')).toBeTrue();
    expect(t.element.querySelector('h2')?.getAttribute('aria-level')).toBe('3');
  });
});
