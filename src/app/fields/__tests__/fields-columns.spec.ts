import { provideZonelessChangeDetection, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { Settings } from '../../../classes/settings/settings';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { storedPreparation } from '../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { hardwareBack } from '../../../test-utils/hardware-back';
import { BrewMenu } from '../../brew/brew-menu';
import { CardViewsPage } from '../card-views.page';
import { FieldsPage } from '../fields.page';

/** The overview of the fields on a tablet: beside what it opens, or in its place. */
describe('the overview of the fields on a tablet', () => {
  let split: ReturnType<typeof signal<boolean>>;
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let editCustomParameters: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let create: jasmine.Spy;
  let navigate: jasmine.Spy;
  let back: ReturnType<typeof hardwareBack>;
  const shown: HTMLElement[] = [];

  beforeEach(() => {
    split = signal(true);
    entries = signal([
      storedPreparation('v', { name: 'V60', type: PREPARATION_TYPES.V60 }),
      storedPreparation('c', {
        name: 'Chemex',
        type: PREPARATION_TYPES.CHEMEX,
      }),
    ]);
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { data: {}, queryParamMap: convertToParamMap({}) },
          },
        },
        { provide: PreparationStore, useValue: { entries } },
        { provide: UIPreparationHelper, useValue: { editCustomParameters } },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        {
          provide: SettingsCommands,
          useValue: { change: () => Promise.resolve(true) },
        },
        { provide: PreparationCommands, useValue: {} },
        { provide: ModalController, useValue: { create } },
        { provide: BrewMenu, useValue: {} },
        { provide: BeanStore, useValue: { entries: signal([]) } },
        { provide: BeanUsageStore, useValue: { usage: signal(new Map()) } },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UIAlert, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent } },
        {
          provide: TabletLayoutService,
          useValue: { split, tablet: signal(true) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    back = hardwareBack();
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => shown.splice(0).forEach((element) => element.remove()));

  async function render(page: Type<unknown>) {
    const fixture: ComponentFixture<unknown> = TestBed.createComponent(page);
    const element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    shown.push(element);
    await fixture.whenStable();
    const rows = () => [
      ...element.querySelectorAll<HTMLElement>('app-fields-overview ion-item'),
    ];
    const choose = async (name: string) => {
      rows()
        .find((row) => row.textContent?.trim().startsWith(name))
        ?.click();
      await fixture.whenStable();
    };
    const turn = async (wide: boolean) => {
      split.set(wide);
      await fixture.whenStable();
    };
    /** The region beside the list, or alone. */
    const region = () => element.querySelector('section');
    return {
      fixture,
      element,
      choose,
      turn,
      region,
      // The styles of the app, which hide the list then, are not on the page of the tests.
      listShown: () =>
        element.querySelector('app-split-view.bq-split--detail') === null,
      current: () =>
        rows()
          .filter((row) => row.getAttribute('aria-current') === 'true')
          .map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
      name: () =>
        element
          .querySelector(`#${region()?.getAttribute('aria-labelledby')}`)
          ?.textContent?.trim(),
      tab: () =>
        region()
          ?.querySelector('[role=radio][aria-checked=true]')
          ?.textContent?.trim(),
      pressTab: async (label: string) => {
        [...region().querySelectorAll<HTMLElement>('[role=radio]')]
          .find((tab) => tab.textContent?.trim() === label)
          .click();
        await fixture.whenStable();
      },
      backKey: () =>
        region()?.querySelector<HTMLElement>('[header-slot=start]'),
    };
  }

  it('asks to choose while nothing is chosen, and marks no row', async () => {
    const { name, current } = await render(FieldsPage);

    expect(name()).toBe(de.FIELDS_CHOOSE_PANE);
    expect(current()).toEqual([]);
  });

  it('shows a method, the template and the two tabs of a bean beside the list, without a way back of their own', async () => {
    const page = await render(FieldsPage);
    for (const [row, name, tab] of [
      ['V60', 'V60', de.FIELDS_TAB_FORM],
      ['Chemex', 'Chemex', de.FIELDS_TAB_FORM],
      [de.FIELDS_TEMPLATE, de.FIELDS_TEMPLATE, de.FIELDS_TAB_FORM],
      [de.FIELDS_BEANS_FORM, de.BEAN_DETAIL_TITLE, de.FIELDS_TAB_FORM],
      [de.FIELDS_BEANS_CARD, de.BEAN_DETAIL_TITLE, de.FIELDS_TAB_CARD],
    ]) {
      await page.choose(row);

      expect(page.name()).withContext(row).toBe(name);
      expect(page.tab()).withContext(row).toBe(tab);
      expect(page.backKey()).withContext(row).toBeNull();
      // One heading of the page: the title of the list.
      expect(
        [...page.element.querySelectorAll('h1:not([aria-level])')].map((head) =>
          head.textContent?.trim(),
        ),
      )
        .withContext(row)
        .toEqual([de.FIELDS_TITLE]);
      expect(page.current().length).withContext(row).toBe(1);
      expect(page.current()[0])
        .withContext(row)
        .toMatch(
          new RegExp(
            `^${row} .*${de.FIELDS_OVERVIEW_ROW_SHOWN_SCREEN_READER}$`,
          ),
        );
    }
    expect(navigate).not.toHaveBeenCalled();
    expect(editCustomParameters).not.toHaveBeenCalled();
    // Counted as when it opens over the list.
    expect(trackEvent.calls.allArgs()).toEqual(
      Array.from({ length: 2 }, () => [
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.CUSTOM_PARAMETERS,
      ]),
    );
  });

  it('keeps the choice and the tab when the tablet is turned, there and back', async () => {
    const page = await render(FieldsPage);
    await page.choose('V60');
    await page.pressTab(de.FIELDS_TAB_PREFILL);

    await page.turn(false);
    expect(page.listShown()).toBeFalse();
    expect(page.name()).toBe('V60');
    expect(page.tab()).toBe(de.FIELDS_TAB_PREFILL);

    const reveals = spyOn(Element.prototype, 'scrollIntoView');
    await page.turn(true);
    expect(page.listShown()).toBeTrue();
    // Its row may have been left outside of the list.
    expect(reveals.calls.mostRecent().object).toBe(
      page.element.querySelector('app-fields-overview [data-fields="v"]'),
    );
    expect(page.name()).toBe('V60');
    expect(page.tab()).toBe(de.FIELDS_TAB_PREFILL);
    expect(page.current()[0]).toMatch(/^V60 /);
  });

  it('opens in the place of the list upright and is beside it once turned', async () => {
    split.set(false);
    const page = await render(FieldsPage);
    expect(page.region()).toBeNull();

    await page.choose('Chemex');
    expect(editCustomParameters).not.toHaveBeenCalled();
    expect(page.listShown()).toBeFalse();
    await page.pressTab(de.FIELDS_TAB_CARD);

    await page.turn(true);
    expect(page.listShown()).toBeTrue();
    expect(page.name()).toBe('Chemex');
    expect(page.tab()).toBe(de.FIELDS_TAB_CARD);
  });

  it('goes back from what stands alone to the list, by its button and by the key of Android, for each of them', async () => {
    split.set(false);
    const page = await render(FieldsPage);
    for (const row of [
      'V60',
      de.FIELDS_TEMPLATE,
      de.FIELDS_BEANS_FORM,
      de.FIELDS_BEANS_CARD,
    ]) {
      await page.choose(row);
      expect(page.listShown()).withContext(row).toBeFalse();
      expect(page.backKey()).withContext(row).not.toBeNull();
      page.backKey()?.click();
      await page.fixture.whenStable();
      expect(page.listShown()).withContext(row).toBeTrue();

      await page.choose(row);
      expect(back.press()).withContext(row).toBe('taken');
      await page.fixture.whenStable();
      expect(page.listShown()).withContext(row).toBeTrue();
      expect(page.region()).withContext(row).toBeNull();
    }
    // The list itself is left.
    expect(back.press()).toBe('passed on');
  });

  it('leaves the overview with Back while a page stands beside the list, not the column first', async () => {
    const page = await render(FieldsPage);
    await page.choose('V60');

    expect(back.press()).toBe('passed on');
  });

  it('leaves Back to the page that is shown while the overview lies hidden', async () => {
    split.set(false);
    const page = await render(FieldsPage);
    await page.choose('V60');
    page.element.style.display = 'none';

    expect(back.press()).toBe('passed on');
  });

  it('shows the template in the column at the tab of the method that asked for it', async () => {
    const page = await render(FieldsPage);
    await page.choose('V60');
    await page.pressTab(de.FIELDS_TAB_PREFILL);
    page.region().querySelector<HTMLElement>('.to-template').click();
    await page.fixture.whenStable();

    expect(create).not.toHaveBeenCalled();
    expect(page.name()).toBe(de.FIELDS_TEMPLATE);
    expect(page.tab()).toBe(de.FIELDS_TAB_PREFILL);
    // Another row opens at its first tab, as from the list.
    await page.choose('Chemex');
    expect(page.tab()).toBe(de.FIELDS_TAB_FORM);
  });

  it('opens the template over the method where that stands alone, so that Back returns to it', async () => {
    split.set(false);
    const page = await render(FieldsPage);
    await page.choose('V60');
    page.region().querySelector<HTMLElement>('.to-template').click();
    await page.fixture.whenStable();

    expect(create).toHaveBeenCalledTimes(1);
    expect(page.name()).toBe('V60');
  });

  it('marks the row of the tab of a bean that is shown, also once the tablet is turned', async () => {
    const page = await render(FieldsPage);
    await page.choose(de.FIELDS_BEANS_FORM);
    await page.pressTab(de.FIELDS_TAB_CARD);

    expect(page.current().length).toBe(1);
    expect(page.current()[0]).toMatch(new RegExp(`^${de.FIELDS_BEANS_CARD} `));
    await page.turn(false);
    expect(page.name()).toBe(de.BEAN_DETAIL_TITLE);
    expect(page.tab()).toBe(de.FIELDS_TAB_CARD);
    await page.turn(true);
    await page.choose(de.FIELDS_BEANS_FORM);
    expect(page.tab()).toBe(de.FIELDS_TAB_FORM);
  });

  it('asks to choose again once the method shown has left the list', async () => {
    const page = await render(FieldsPage);
    await page.choose('V60');
    entries.update((all) => all.filter(({ name }) => name !== 'V60'));
    await page.fixture.whenStable();
    expect(page.name()).toBe(de.FIELDS_CHOOSE_PANE);

    await page.turn(false);
    expect(page.listShown()).toBeTrue();
  });

  it('keeps a method in its group in the list while it changes beside it, until the page is opened again', async () => {
    const page = await render(FieldsPage);
    const order = () =>
      [
        ...page.element.querySelectorAll<HTMLElement>(
          'app-fields-overview [data-fields]',
        ),
      ].map((row) => row.dataset.fields);
    const groups = () =>
      page.element.querySelectorAll('app-fields-overview app-group-head')
        .length;
    const before = order();
    await page.choose('Chemex');
    entries.update((all) =>
      all.map((method) =>
        method.name === 'Chemex'
          ? { ...method, use_custom_parameters: true }
          : method,
      ),
    );
    await page.fixture.whenStable();
    expect(order()).toEqual(before);
    // Upright only what it shows is there; turned back, the row is where it was.
    await page.turn(false);
    await page.turn(true);
    expect(order()).toEqual(before);
    await page.choose('V60');
    expect(order()).toEqual(before);
    const shownGroups = groups();

    (page.fixture.componentInstance as FieldsPage).ionViewWillEnter();
    await page.fixture.whenStable();
    expect(groups()).toBe(shownGroups + 1);
    expect(order().indexOf('c')).toBeGreaterThan(order().indexOf('v'));
  });

  it('names each column by its own heading while both overviews are on the page', async () => {
    const fields = await render(FieldsPage);
    await fields.choose('V60');
    const views = await render(CardViewsPage);
    // The test bed takes the one before off the page.
    document.body.append(fields.element);
    for (const row of [de.FIELDS_TEMPLATE, 'Chemex']) {
      await views.choose(row);
      const id = views.region().getAttribute('aria-labelledby');

      expect(document.querySelectorAll(`#${id}`).length)
        .withContext(row)
        .toBe(1);
      expect(document.getElementById(id)?.textContent?.trim()).toBe(row);
    }
  });

  it('opens a row at its first tab again after the page of it was closed', async () => {
    const page = await render(FieldsPage);
    await page.choose('V60');
    await page.pressTab(de.FIELDS_TAB_PREFILL);
    page.region().querySelector<HTMLElement>('.to-template').click();
    await page.fixture.whenStable();
    await page.turn(false);
    expect(page.tab()).toBe(de.FIELDS_TAB_PREFILL);
    page.backKey().click();
    await page.fixture.whenStable();

    await page.choose(de.FIELDS_TEMPLATE);
    expect(page.tab()).toBe(de.FIELDS_TAB_FORM);
  });

  it('takes the focus from the row to the page beside it when the list goes', async () => {
    const page = await render(FieldsPage);
    await page.choose('V60');
    const row = page.element.querySelector<HTMLElement>('[data-fields=v]');
    row.tabIndex = -1;
    row.focus();
    expect(document.activeElement).toBe(row);

    await page.turn(false);
    await new Promise(requestAnimationFrame);
    expect(document.activeElement).toBe(page.region().querySelector('h1'));
  });

  it('opens at the card from the page of the views', async () => {
    const page = await render(CardViewsPage);
    expect(page.name()).toBe(de.FIELDS_CHOOSE_PANE_VIEWS);

    await page.choose('V60');
    expect(page.tab()).toBe(de.FIELDS_TAB_CARD);
    await page.choose(de.FIELDS_TEMPLATE);
    expect(page.tab()).toBe(de.FIELDS_TAB_CARD);
    expect(navigate).not.toHaveBeenCalled();
  });
});
