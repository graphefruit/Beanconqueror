import {
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  output,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { cloneDeep } from 'lodash';

import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { AddButtonComponent } from '../../../components/ui/add-button/add-button.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../../components/ui/filter-sheet/filter-sheet.component';
import { VirtualListComponent } from '../../../components/virtual-list/virtual-list.component';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { IBean } from '../../../interfaces/bean/iBean';
import { ISettings } from '../../../interfaces/settings/iSettings';
import type { ServerBean } from '../../../models/bean/serverBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { IntentHandlerService } from '../../../services/intentHandler/intent-handler.service';
import { NFC_PORT } from '../../../services/ports/nfc-port';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { BeanRole, ShowBean } from '../../../stores/beans/bean-action-rules';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import {
  DeepReadonly,
  freezeInDev,
  toPlainData,
} from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeNfcPort } from '../../../test-utils/fake-nfc-port';
import { hardwareBack } from '../../../test-utils/hardware-back';
import { AiImportFlow } from '../ai-import/ai-import-flow';
import { BeanFormComponent } from '../bean-form/bean-form.component';
import { BeanJoinFlow } from '../bean-join/bean-join-flow';
import { BeanMenu } from '../bean-menu';
import {
  BeanPacksComponent,
  PackTarget,
} from '../bean-packs/bean-packs.component';
import {
  BeanScanComponent,
  BeanScanResult,
} from '../bean-scan/bean-scan.component';
import { BeansDetailComponent } from '../beans-detail/beans-detail.component';
import { BeansPage } from '../beans.page';

const FROZEN = '2025-08-13T08:00:00.000Z';

function storedBean(name: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name, ...fields });
  bean.config.uuid = name;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const BEANS: IBean[] = [
  storedBean('Alpha', { favourite: true, roaster: 'The Barn' }),
  storedBean('Beta', {
    roaster: 'Coffee Collective',
    bean_roast_information: { bean_uuid: 'green' } as never,
  }),
  storedBean('Gamma Frozen', { frozenDate: FROZEN, frozenId: 'G1' }),
  ...['P1', 'P2'].map((frozenId) =>
    storedBean(`Bag ${frozenId}`, {
      frozenDate: FROZEN,
      frozenId,
      frozenGroupId: 'bag',
    }),
  ),
  storedBean('Delta Archive', { finished: true, roaster: 'The Barn' }),
];

/** The form in the right column, with changes while `changed`. */
@Component({
  selector: 'app-bean-form',
  template: '<h2 id="bean-form-title" tabindex="-1">Form</h2><input />',
})
class FormDouble {
  public static changed = false;
  public static answer = true;
  public static asked = 0;
  public readonly bean = input<DeepReadonly<IBean>>();
  public readonly quickStart = input(false);
  public readonly aiImport = input(false);
  public readonly closed = output<boolean>();
  public readonly startedFrom = output<string>();

  public confirmLeave(): Promise<boolean> {
    if (!FormDouble.changed) {
      return Promise.resolve(true);
    }
    FormDouble.asked++;
    return Promise.resolve(FormDouble.answer);
  }
}

@Component({
  selector: 'app-beans-detail',
  template: `<app-detail-bar><button class="edit">Edit</button></app-detail-bar>
    <h3 [id]="titleId()">{{ bean().name }}</h3>`,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class DetailDouble {
  public readonly bean = input.required<DeepReadonly<IBean>>();
  public readonly inPane = input<unknown>(false);
  public readonly titleId = input<string>();
  public readonly sheetOpen = input(false);
  public readonly acted = output<string>();
  public readonly moreAsked = output<void>();
}

@Component({
  selector: 'app-bean-packs',
  template: `<h3 [id]="titleId()">Bags {{ packs() }}</h3>
    <app-bean-pack-rows><button class="open">Row</button></app-bean-pack-rows>`,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class PacksDouble {
  public readonly packs = input.required<string>();
  public readonly menu = input.required<BeanMenu>();
  public readonly target = input<PackTarget>();
  public readonly inPane = input<unknown>(false);
  public readonly titleId = input<string>();
  public readonly showInList = input<ShowBean>();
  public readonly undoneInList = input<() => void>();
  public readonly acted = output<{
    bean: DeepReadonly<IBean>;
    role: BeanRole;
  }>();
  public readonly leads = output<string>();
  public readonly reached = output<void>();
}

describe('BeansPage', () => {
  const split = signal(false);
  const entries = signal<readonly DeepReadonly<IBean>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(
    toPlainData<ISettings>(new Settings()),
  );
  let update: jasmine.Spy;
  let menu: jasmine.SpyObj<BeanMenu>;
  let toast: jasmine.SpyObj<UIToast>;
  let helper: jasmine.SpyObj<UIBeanHelper>;
  let announce: jasmine.Spy;
  let nfc: FakeNfcPort;
  let trackEvent: jasmine.Spy;
  let intentHandler: {
    handleQRCodeLink: jasmine.Spy;
    openLink: jasmine.Spy;
    addRoasterBean: jasmine.Spy;
  };
  let fixture: ComponentFixture<BeansPage>;

  beforeEach(() => {
    split.set(false);
    entries.set(BEANS);
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      freeze_coffee_beans: true,
      show_roasting_section: true,
      show_archived_beans: true,
    });
    update = jasmine
      .createSpy('update')
      .and.callFake((change: (draft: ISettings) => void) => {
        const draft = JSON.parse(JSON.stringify(settings())) as ISettings;
        change(draft);
        settings.set(draft);
        return Promise.resolve(true);
      });
    menu = jasmine.createSpyObj<BeanMenu>('BeanMenu', [
      'pick',
      'pickPacks',
      'run',
    ]);
    menu.pick.and.resolveTo(BEAN_ACTION.BEANS_CONSUMED);
    menu.run.and.callFake((_bean, _role, gone) => {
      gone?.();
      return Promise.resolve();
    });
    toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    helper = jasmine.createSpyObj<UIBeanHelper>('UIBeanHelper', [
      'addBean',
      'openBeanForm',
      'getUsedWeightPerBean',
      'showPacks',
    ]);
    helper.showPacks.and.resolveTo();
    helper.addBean.and.resolveTo();
    helper.openBeanForm.and.resolveTo(undefined);
    announce = jasmine.createSpy('announce');
    nfc = new FakeNfcPort();
    nfc.current = 'none';
    trackEvent = jasmine.createSpy('trackEvent');
    intentHandler = {
      handleQRCodeLink: jasmine.createSpy('handleQRCodeLink').and.resolveTo(),
      openLink: jasmine.createSpy('openLink'),
      addRoasterBean: jasmine.createSpy('addRoasterBean').and.resolveTo(),
    };
    const byUuid = computed(
      () => new Map(entries().map((bean) => [bean.config.uuid, bean])),
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: BeanStore, useValue: { entries, byUuid } },
        { provide: SettingsStore, useValue: { settings, update } },
        { provide: BeanMenu, useValue: menu },
        { provide: UIToast, useValue: toast },
        { provide: UIBeanHelper, useValue: helper },
        {
          provide: UIHelper,
          useValue: { cloneData: <T>(value: T): T => cloneDeep(value) },
        },
        { provide: BeanUsageStore, useValue: { usage: signal(new Map()) } },
        {
          provide: Platform,
          useValue: {
            is: () => false,
            backButton: { subscribeWithPriority: () => undefined },
          },
        },
        { provide: AppClock, useValue: { today: signal(Date.now()) } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
        { provide: Announcer, useValue: { announce } },
        { provide: NFC_PORT, useValue: nfc },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: IntentHandlerService, useValue: intentHandler },
        {
          provide: UILog,
          useValue: {
            log: () => undefined,
            warn: () => undefined,
            error: () => undefined,
          },
        },
        ...[ModalController, AiImportFlow, UIAlert, UIImage].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });
    TestBed.overrideComponent(BeansPage, {
      remove: {
        imports: [BeansDetailComponent, BeanFormComponent, BeanPacksComponent],
      },
      add: { imports: [DetailDouble, FormDouble, PacksDouble] },
    });
    fixture = TestBed.createComponent(BeansPage);
  });

  function page(): BeansPage {
    return fixture.componentInstance;
  }

  const keys = () =>
    page()
      .rows()
      .rows.map((row) => row.key);

  /** Opens the sheet, keeps its model and closes it with `chosen`. */
  function sheet(
    chosen: (state: FilterState) => FilterState | undefined,
  ): () => { model: FilterSheetModel; state: FilterState } {
    let opened: { model: FilterSheetModel; state: FilterState };
    spyOn(FilterSheetComponent, 'open').and.callFake(
      async (_modals, _tablet, model, state) => {
        opened = { model, state };
        return chosen(state);
      },
    );
    return () => opened;
  }

  it('lists the beans in stock by name, without a filter line', () => {
    expect(keys()).toEqual(['Alpha', 'Beta']);
    expect(page().narrowed()).toBeFalse();
    expect(page().filters()).toBe(0);
    expect(page().empty()).toBeUndefined();
  });

  it('finds over all states while searching and says the count once typing pauses', () => {
    jasmine.clock().install();
    try {
      page().search('a');
      fixture.detectChanges();

      expect(keys()).toEqual([
        'Alpha',
        'Beta',
        'group-bag-frozen',
        'Gamma Frozen',
        'Delta Archive',
      ]);
      expect(
        page()
          .rows()
          .rows.filter((row) => row.head)
          .map((row) => [row.key, row.head]),
      ).toEqual([
        ['Alpha', { state: 'open', count: 2 }],
        ['group-bag-frozen', { state: 'frozen', count: 2 }],
        ['Delta Archive', { state: 'archive', count: 1 }],
      ]);
      expect(page().stateHeads().frozen).toEqual({
        label: 'FROZEN_BEANS',
        say: 'FROZEN_BEANS, BEAN_LIST_COUNT_OTHER',
      });
      expect(page().narrowed()).toBeTrue();
      expect(page().chips()).toEqual([]);
      expect(page().status()).toBe('BEAN_LIST_STATUS_OTHER');

      jasmine.clock().tick(600);
      expect(announce).toHaveBeenCalledWith(
        'BEAN_LIST_STATUS_OTHER',
        'polite',
        'bean-list-status',
      );
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('leaves out the archive where the settings hide it, also from a search', () => {
    settings.update((value) => ({ ...value, show_archived_beans: false }));
    page().search('a');

    expect(keys()).toEqual([
      'Alpha',
      'Beta',
      'group-bag-frozen',
      'Gamma Frozen',
    ]);
  });

  it('still finds and offers frozen beans with freezing switched off, as long as there are some', async () => {
    settings.update((value) => ({ ...value, freeze_coffee_beans: false }));
    page().search('gamma');
    expect(keys()).toEqual(['Gamma Frozen']);

    page().search('');
    let choice: FilterState['show'] = ['frozen'];
    const opened = sheet((state) => ({ ...state, show: choice }));
    await page().openFilter();
    expect(keys()).toEqual(['group-bag-frozen', 'Gamma Frozen']);

    // An archived one is found in the archive, and is none to offer "Frozen" for.
    entries.set(
      BEANS.filter((bean) => !bean.frozenDate).concat(
        storedBean('Old Frozen', { frozenDate: FROZEN, finished: true }),
      ),
    );
    choice = ['open'];
    await page().openFilter();
    expect(opened().model.show.options.map(({ value }) => value)).toEqual([
      'open',
      'archive',
    ]);
  });

  it('offers the states under "Show" and favourites under "Filter", with their counts, and the properties', async () => {
    const opened = sheet(() => undefined);

    await page().openFilter();

    const { model, state } = opened();
    expect(model.only).toEqual([
      { value: 'favourite', label: 'LIST_ONLY_FAVOURITES', count: 1 },
      { value: 'self_roasted', label: 'LIST_ONLY_SELF_ROASTED', count: 1 },
    ]);
    expect(model.show).toEqual({
      options: [
        { value: 'open', label: 'PAGE_BEANS_LIST_OBTAINABLE', count: 2 },
        // As the head over the cards counts: the bag as one.
        { value: 'frozen', label: 'FROZEN_BEANS', count: 2 },
        { value: 'archive', label: 'ARCHIVED', count: 1 },
      ],
      start: ['open'],
    });
    expect(model.groups.map((group) => group.title)).toEqual([
      'BEAN_DATA_ROASTING_TYPE',
      'BEAN_DATA_ROASTER',
    ]);
    expect(model.groups[1].options.map((option) => option.label)).toEqual([
      'Coffee Collective',
      'The Barn',
    ]);
    expect(model.sorts[0]).toEqual({
      value: BEAN_SORT_AFTER.NAME,
      label: 'BEAN_SORT_NAME_OF_BEAN',
    });
    expect(state).toEqual({
      sort: BEAN_SORT_AFTER.NAME,
      reversed: false,
      only: [],
      show: ['open'],
      picked: [],
      range: { lower: 0, upper: 5 },
      facets: { roast: [] },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('offers no choice of states while the settings show only the stock', async () => {
    settings.update((value) => ({
      ...value,
      freeze_coffee_beans: false,
      show_archived_beans: false,
    }));
    entries.set(BEANS.filter((bean) => !bean.frozenDate));
    const opened = sheet(() => undefined);

    await page().openFilter();

    expect(opened().model.show).toBeUndefined();
  });

  it('shows the stock again once the settings hide the only state chosen', async () => {
    sheet((state) => ({ ...state, show: ['archive'] }));
    await page().openFilter();
    expect(keys()).toEqual(['Delta Archive']);

    settings.update((value) => ({ ...value, show_archived_beans: false }));

    expect(keys()).toEqual(['Alpha', 'Beta']);
    expect(page().chips()).toEqual([]);
  });

  it('shows the stock and the frozen beans together, each under its head', async () => {
    sheet((state) => ({ ...state, show: ['open', 'frozen'] }));

    await page().openFilter();

    expect(keys()).toEqual([
      'Alpha',
      'Beta',
      'group-bag-frozen',
      'Gamma Frozen',
    ]);
    expect(page().rows().rows[0].head).toEqual({ state: 'open', count: 2 });
    expect(page().rows().rows[2].head).toEqual({ state: 'frozen', count: 2 });
    expect(page().chips()).toEqual([
      { key: 'state:open', label: 'PAGE_BEANS_LIST_OBTAINABLE' },
      { key: 'state:frozen', label: 'FROZEN_BEANS' },
    ]);

    await page().removeChip('state:open');
    expect(keys()).toEqual(['group-bag-frozen', 'Gamma Frozen']);
    await page().removeChip('state:frozen');
    expect(keys()).toEqual(['Alpha', 'Beta']);
    expect(page().filters()).toBe(0);
  });

  it('shows the states ticked, stores the filter and the sort, and counts the filters', async () => {
    sheet((state) => ({
      ...state,
      sort: BEAN_SORT_AFTER.NAME,
      reversed: true,
      show: ['frozen', 'archive'],
      picked: ['roaster:The Barn'],
    }));

    await page().openFilter();

    expect(keys()).toEqual(['Delta Archive']);
    expect(page().filters()).toBe(3);
    expect(page().chips()).toEqual([
      { key: 'state:frozen', label: 'FROZEN_BEANS' },
      { key: 'state:archive', label: 'ARCHIVED' },
      { key: 'roaster:The Barn', label: 'The Barn' },
    ]);
    expect(settings().bean_filter.OPEN.bean_roaster).toEqual(['The Barn']);
    expect(settings().bean_sort.OPEN).toEqual({
      sort_after: BEAN_SORT_AFTER.NAME,
      sort_order: BEAN_SORT_ORDER.DESCENDING,
    });
  });

  it('offers the roasting types by their stored keys, so they are translated and match', async () => {
    // A bean stores the key ("ESPRESSO"), not the value of the enum ("Espresso").
    entries.set([
      ...BEANS,
      storedBean('Espresso Roast', {
        bean_roasting_type: 'ESPRESSO' as BEAN_ROASTING_TYPE_ENUM,
      }),
    ]);
    const opened = sheet((state) => ({ ...state, picked: ['type:ESPRESSO'] }));

    await page().openFilter();

    expect(opened().model.groups[0].options).toEqual([
      { value: 'type:FILTER', label: 'BEAN_ROASTING_TYPE_FILTER' },
      { value: 'type:ESPRESSO', label: 'BEAN_ROASTING_TYPE_ESPRESSO' },
      { value: 'type:OMNI', label: 'BEAN_ROASTING_TYPE_OMNI' },
      // The others have none.
      { value: 'type:UNKNOWN', label: 'BEAN_ROASTING_TYPE_UNKNOWN' },
    ]);
    expect(keys()).toEqual(['Espresso Roast']);
  });

  describe('by roast, rating and an unknown type', () => {
    const DARK = { roast_range: 4, roastingDate: '2026-11-10T09:00:00.000Z' };
    const OMNI = { bean_roasting_type: 'OMNI' as BEAN_ROASTING_TYPE_ENUM };
    const ROASTED: Record<string, Partial<IBean>> = {
      Dark: { ...OMNI, ...DARK, rating: 3 },
      Early: { ...OMNI, ...DARK, roastingDate: '2026-11-01T09:00:00.000Z' },
      Light: { ...OMNI, ...DARK, roast_range: 1.5, rating: 5 },
      Undated: { ...OMNI, roast_range: 2, rating: 4 },
      Untyped: { bean_roasting_type: '' as never },
    };
    const roast = (...values: string[]) => ({ facets: { roast: values } });
    const FROM = '2026-11-10T20:00:00.000Z';
    const TO = '2026-11-01T01:00:00.000Z';

    beforeEach(() =>
      entries.set(
        Object.entries(ROASTED).map(([name, fields]) =>
          storedBean(name, fields),
        ),
      ),
    );

    const CASES: [string, Partial<FilterState>, string[], string[]][] = [
      [
        'the degree, its ends included',
        roast('1.5', '2', '', ''),
        ['Light', 'Undated'],
        ['LIST_CHIP_ROAST_RANGE'],
      ],
      [
        'the first day, which counts',
        roast('0', '5', FROM, ''),
        ['Dark', 'Light'],
        ['LIST_CHIP_ROASTED_FROM'],
      ],
      [
        'the last day, which counts',
        roast('0', '5', '', TO),
        ['Early'],
        ['LIST_CHIP_ROASTED_TO'],
      ],
      [
        'the rating, its ends included',
        { range: { lower: 3, upper: 4 } },
        ['Dark', 'Undated'],
        ['LIST_CHIP_RATING_RANGE'],
      ],
      [
        'an unknown type',
        { picked: ['type:UNKNOWN'] },
        ['Untyped'],
        ['BEAN_ROASTING_TYPE_UNKNOWN'],
      ],
      [
        'all of them',
        {
          ...roast('2', '5', FROM, FROM),
          range: { lower: 3, upper: 5 },
          picked: ['type:OMNI'],
        },
        ['Dark'],
        [
          'BEAN_ROASTING_TYPE_OMNI',
          'LIST_CHIP_RATING_FROM',
          'LIST_CHIP_ROAST_RANGE',
          'LIST_CHIP_ROASTED_FROM',
          'LIST_CHIP_ROASTED_TO',
        ],
      ],
    ];
    for (const [what, chosen, names, chips] of CASES) {
      it(`narrows by ${what}, and its chips take it back`, async () => {
        const opened = sheet((state) => ({ ...state, ...chosen }));
        const shown = spyOn(TestBed.inject(TranslateService), 'instant');
        shown.and.callFake((key: string) => key);

        await page().openFilter();

        expect(keys()).toEqual(names);
        const { model, state } = opened();
        shown.calls.reset();
        model.result({ ...state, ...chosen });
        expect(shown.calls.mostRecent().args[1]).toEqual(
          jasmine.objectContaining({ count: names.length }),
        );
        expect(
          page()
            .chips()
            .map(({ label }) => label),
        ).toEqual(chips);
        expect(page().filters()).toBe(chips.length);

        for (const { key } of page().chips()) {
          await page().removeChip(key);
        }
        expect(keys()).toEqual(Object.keys(ROASTED));
        expect(page().filters()).toBe(0);
      });
    }

    it('reaches up to a rating given before the scale was made smaller', async () => {
      entries.update((beans) => [...beans, storedBean('Ten', { rating: 9 })]);
      const choices = [
        { lower: 5, upper: 9 },
        { lower: 3, upper: 5 },
      ];
      const opened = sheet((state) => ({ ...state, range: choices.shift() }));

      await page().openFilter();
      expect(opened().model.range?.max).toBe(9);
      expect(opened().state.range).toEqual({ lower: 0, upper: 9 });
      expect(keys()).toEqual(['Light', 'Ten']);
      expect(page().chips()[0].label).toBe('LIST_CHIP_RATING_FROM');

      await page().openFilter();
      expect(opened().state.range).toEqual({ lower: 5, upper: 9 });
      expect(keys()).toEqual(['Dark', 'Light', 'Undated']);
      // "From 3" would promise the bean rated 9 as well.
      expect(page().chips()[0].label).toBe('LIST_CHIP_RATING_RANGE');
    });

    for (const upper of [7, 5]) {
      it(`leaves out a bean rated above 0 to ${upper}, and opens again with that`, async () => {
        entries.update((beans) => [...beans, storedBean('Ten', { rating: 9 })]);
        const range = { lower: 0, upper };
        const opened = sheet((state) => ({ ...state, range }));

        await page().openFilter();
        expect(keys()).toEqual(Object.keys(ROASTED));
        expect(
          page()
            .chips()
            .map(({ label }) => label),
        ).toEqual(['LIST_CHIP_RATING_RANGE']);
        expect(page().filters()).toBe(1);

        await page().openFilter();
        expect(opened().state.range).toEqual(range);
        expect(keys()).toEqual(Object.keys(ROASTED));
      });
    }

    it('has no chip for a stored rating that leaves no bean out', () => {
      entries.update((beans) => [...beans, storedBean('Ten', { rating: 9 })]);
      settings.update((value) => ({
        ...value,
        bean_filter: {
          ...value.bean_filter,
          OPEN: { ...value.bean_filter.OPEN, rating: { lower: 0, upper: 9 } },
        },
      }));

      expect(keys()).toContain('Ten');
      expect(page().chips()).toEqual([]);
    });

    it('opens with a filter that 8.8.2 has stored, and leaves it as it was', async () => {
      const stored = {
        favourite: false,
        rating: { lower: 2, upper: 4 },
        roast_range: { lower: 1, upper: 3.5 },
        bean_roasting_type: ['OMNI', 'UNKNOWN'] as never,
        roastingDateStart: TO,
        roastingDateEnd: FROM,
        // Its list of roasters left one where the last was unticked.
        bean_roaster: [],
      };
      settings.update((value) => ({
        ...value,
        bean_filter: { ...value.bean_filter, OPEN: stored },
      }));
      const opened = sheet((state) => state);

      await page().openFilter();

      const { model, state } = opened();
      expect(state.range).toEqual(stored.rating);
      expect(state.facets).toEqual({ roast: ['1', '3.5', TO, FROM] });
      expect(state.picked).toEqual(['type:OMNI', 'type:UNKNOWN']);
      expect(model.facets?.[0].text?.(state.facets?.roast ?? [])).toBe(
        'LIST_CHIP_ROAST_RANGE, LIST_CHIP_ROASTED_FROM, LIST_CHIP_ROASTED_TO',
      );
      expect(settings().bean_filter.OPEN).toEqual({
        ...stored,
        bean_roaster: undefined,
        self_roasted: false,
      } as never);
    });

    for (const [what, filter] of Object.entries({
      'no roaster left': { bean_roaster: [] },
      'less in it than one has today': { favourite: false },
    })) {
      it(`leaves no bean out for a stored filter with ${what}`, () => {
        settings.update((value) => ({
          ...value,
          bean_filter: { ...value.bean_filter, OPEN: filter as never },
        }));

        expect(keys()).toEqual(Object.keys(ROASTED));
        expect(page().chips()).toEqual([]);
      });
    }

    it('keeps "Unknown" on offer while it is chosen, and not without such a bean', async () => {
      const opened = sheet((state) => ({ ...state, picked: ['type:UNKNOWN'] }));
      const types = () =>
        opened().model.groups[0].options.map(({ value }) => value);
      await page().openFilter();
      entries.update((beans) => beans.filter(({ name }) => name !== 'Untyped'));

      await page().openFilter();
      expect(types()).toContain('type:UNKNOWN');

      await page().removeChip('type:UNKNOWN');
      await page().openFilter();
      expect(types()).not.toContain('type:UNKNOWN');
    });
  });

  it('counts the beans of each roaster in the states the result counts, old beans without one left out', async () => {
    entries.set([...BEANS, storedBean('No Roaster', { roaster: '' })]);
    const opened = sheet(() => undefined);

    await page().openFilter();

    const { model, state } = opened();
    expect(model.groups[1].options).toEqual([
      { value: 'roaster:Coffee Collective', label: 'Coffee Collective' },
      { value: 'roaster:The Barn', label: 'The Barn' },
    ]);
    const counts = (show: string[]) =>
      Object.fromEntries(model.counts?.({ ...state, show }) ?? []);
    expect(counts(['open'])).toEqual(
      jasmine.objectContaining({
        'roaster:Coffee Collective': 1,
        'roaster:The Barn': 1,
      }),
    );
    expect(counts(['archive'])).toEqual({
      'roaster:The Barn': 1,
      favourite: 0,
      self_roasted: 0,
    });
  });

  it('says below the result that the beans picked are in the archive', async () => {
    entries.set([
      ...BEANS,
      storedBean('Epsilon Archive', { finished: true, roaster: 'Bonanza' }),
    ]);
    const opened = sheet(() => undefined);

    await page().openFilter();

    const { model, state } = opened();
    const picked = { ...state, picked: ['roaster:Bonanza'] };
    expect(model.result(picked)).toBe('BEAN_LIST_COUNT_OTHER');
    expect(model.note?.(picked)).toBe('BEAN_LIST_ARCHIVE_MATCHES_ONE');
    expect(model.note?.({ ...picked, show: ['open', 'archive'] })).toBe('');
    expect(model.note?.({ ...state, picked: ['roaster:The Barn'] })).toBe('');
  });

  it('keeps the sort by the language when only a box was ticked', async () => {
    sheet((state) => ({ ...state, show: ['frozen'] }));

    await page().openFilter();

    // The sheet shows "Bean name, ascending" for the start; storing that
    // would sort "Ä" after "Z".
    expect(settings().bean_sort.OPEN).toEqual({
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    });
  });

  it('puts the portions of a frozen bag on one card', async () => {
    sheet((state) => ({ ...state, show: ['frozen'] }));

    await page().openFilter();

    expect(keys()).toEqual(['group-bag-frozen', 'Gamma Frozen']);
    expect(page().rows().rows[0].portions.length).toBe(2);
  });

  it('keeps to the favourites, and the sheet counts what it would show', async () => {
    const opened = sheet((state) => ({ ...state, only: ['favourite'] }));

    await page().openFilter();

    expect(keys()).toEqual(['Alpha']);
    expect(settings().bean_filter.OPEN.favourite).toBeTrue();
    expect(
      opened().model.result({
        ...opened().state,
        only: [],
        show: ['archive'],
      }),
    ).toBe('BEAN_LIST_COUNT_ONE');
  });

  it('keeps to the bags of a coffee that are favourites, all of them once their heart was tapped', async () => {
    const bag = (uuid: string, favourite: boolean, finished = false) =>
      storedBean(uuid, {
        name: 'Kiambu',
        packGroupId: 'kiambu',
        favourite,
        finished,
      });
    entries.set([bag('K1', true), bag('K2', false), bag('K3', false, true)]);
    sheet((state) => ({ ...state, only: ['favourite'] }));
    await page().openFilter();
    const shown = () =>
      page()
        .rows()
        .rows.map((row) =>
          (row.packs?.beans ?? [row.bean]).map(({ config }) => config.uuid),
        );
    expect(shown()).toEqual([['K1']]);

    entries.set([bag('K1', true), bag('K2', true), bag('K3', false, true)]);
    expect(shown()).toEqual([['K1', 'K2']]);
  });

  it('offers "Only self-roasted" only while roasting is switched on', async () => {
    settings.update((value) => ({ ...value, show_roasting_section: false }));
    const opened = sheet(() => undefined);

    await page().openFilter();

    expect(opened().model.only.map((one) => one.value)).toEqual(['favourite']);
  });

  it('keeps to the self-roasted beans, with a chip that takes the filter away', async () => {
    const opened = sheet((state) => ({ ...state, only: ['self_roasted'] }));

    await page().openFilter();

    expect(keys()).toEqual(['Beta']);
    expect(settings().bean_filter.OPEN.self_roasted).toBeTrue();
    expect(settings().bean_filter.OPEN.favourite).toBeFalse();
    expect(
      page()
        .chips()
        .map((chip) => chip.key),
    ).toEqual(['self_roasted']);
    expect(page().chips()[0].label).toBe('A11Y.SELF_ROASTED');
    expect(
      opened()
        .model.counts?.({ ...opened().state, show: ['open'] })
        .get('self_roasted'),
    ).toBe(1);

    await page().removeChip('self_roasted');
    expect(settings().bean_filter.OPEN.self_roasted).toBeFalse();
    expect(keys()).toEqual(['Alpha', 'Beta']);
  });

  it('counts in the sheet from the beans the list built, and a cancelled sheet changes no bean or setting', async () => {
    // Frozen as the stores freeze their entries in dev: a write would throw.
    entries.set(freezeInDev(structuredClone(BEANS)));
    settings.set(freezeInDev(structuredClone(settings())));
    const stored = { beans: entries(), settings: settings() };
    expect(keys()).toEqual(['Alpha', 'Beta']);
    const built = spyOn(Bean.prototype, 'initializeByObject').and.callThrough();
    const opened = sheet((state) => {
      const { model } = opened();
      const edited: FilterState = {
        ...state,
        sort: BEAN_SORT_AFTER.ROASTER,
        reversed: true,
        only: ['favourite'],
        show: ['open', 'frozen', 'archive'],
        picked: ['roaster:The Barn'],
      };
      model.result(edited);
      model.counts?.(edited);
      model.note?.(edited);
      return undefined;
    });

    await page().openFilter();

    expect(built).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(entries()).toBe(stored.beans);
    expect(settings()).toBe(stored.settings);
    expect(keys()).toEqual(['Alpha', 'Beta']);
  });

  it('counts the favourites within the states ticked, as the result', async () => {
    const opened = sheet(() => undefined);

    await page().openFilter();

    const { model, state } = opened();
    const favourites = (show: string[]) =>
      model.counts?.({ ...state, show }).get('favourite');
    expect(favourites(['open'])).toBe(1);
    expect(favourites(['archive'])).toBe(0);
    expect(favourites(['frozen', 'archive'])).toBe(0);
  });

  it('names the state of an archived card only while no head above it does', () => {
    page().search('delta');
    expect(page().grouped()).toBeFalse();

    page().search('a');
    expect(page().grouped()).toBeTrue();
  });

  it('resets search and filters with the line, and undoes it from the message', async () => {
    sheet((state) => ({
      ...state,
      show: ['archive'],
      picked: ['roaster:The Barn'],
    }));
    await page().openFilter();
    page().search('delta');
    let undo!: (undone: boolean) => void;
    toast.showUndoToast.and.returnValue(
      new Promise<boolean>((resolve) => (undo = resolve)),
    );

    await page().resetFilters();

    expect(keys()).toEqual(['Alpha', 'Beta']);
    expect(page().query()).toBe('');
    expect(settings().bean_filter.OPEN.bean_roaster).toBeUndefined();

    undo(true);
    await fixture.whenStable();

    expect(settings().bean_filter.OPEN.bean_roaster).toEqual(['The Barn']);
    expect(page().query()).toBe('delta');
    expect(keys()).toEqual(['Delta Archive']);
    expect(toast.announceUndone.calls.count()).toBe(1);
  });

  it('removes only the value of a chip, and the last one moves the focus to the head', async () => {
    sheet((state) => ({
      ...state,
      show: ['archive'],
      picked: ['roaster:The Barn', 'roaster:Coffee Collective'],
    }));
    await page().openFilter();
    expect(page().filters()).toBe(3);

    await page().removeChip('roaster:The Barn');
    expect(settings().bean_filter.OPEN.bean_roaster).toEqual([
      'Coffee Collective',
    ]);
    jasmine.clock().install();
    try {
      announce.calls.reset();
      await page().removeChip('state:archive');
      fixture.detectChanges();
      jasmine.clock().tick(600);
      // Every list says the same: the filter and the count, "n of m" while one is left.
      expect(announce).toHaveBeenCalledOnceWith(
        'LIST_FILTER_REMOVED',
        'polite',
        'bean-list-status',
      );
    } finally {
      jasmine.clock().uninstall();
    }
    expect(page().chips()).toEqual([
      { key: 'roaster:Coffee Collective', label: 'Coffee Collective' },
    ]);

    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    try {
      await page().removeChip('roaster:Coffee Collective');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(settings().bean_filter.OPEN.bean_roaster).toBeUndefined();
      expect(page().filters()).toBe(0);
      expect(document.activeElement?.matches('ion-button.filter')).toBeTrue();
    } finally {
      fixture.nativeElement.remove();
    }
  });

  it('names ranges and dates of a filter stored before in chips of their own', () => {
    settings.update((value) => ({
      ...value,
      bean_filter: {
        ...value.bean_filter,
        OPEN: {
          ...value.bean_filter.OPEN,
          favourite: true,
          rating: { lower: 2, upper: 5 },
          roast_range: { lower: 1, upper: 3 },
          // Stored by its key, as the sheet picks it.
          bean_roasting_type: ['ESPRESSO' as BEAN_ROASTING_TYPE_ENUM],
          roastingDateStart: '2026-11-01T00:00:00.000Z',
          roastingDateEnd: '2026-12-01T00:00:00.000Z',
        },
      },
    }));
    expect(
      page()
        .chips()
        .map((chip) => chip.label),
    ).toEqual([
      'LIST_CHIP_FAVOURITES',
      'BEAN_ROASTING_TYPE_ESPRESSO',
      'LIST_CHIP_RATING_FROM',
      'LIST_CHIP_ROAST_RANGE',
      'LIST_CHIP_ROASTED_FROM',
      'LIST_CHIP_ROASTED_TO',
    ]);
  });

  it('says there is no hit and clears only the search with its button', async () => {
    page().search('nothing like it');

    expect(page().empty()).toEqual({
      text: 'BEAN_LIST_NO_HITS',
      note: '',
      action: 'LIST_SEARCH_RESET',
      second: '',
      live: true,
    });

    await page().emptyAction();
    expect(page().query()).toBe('');
    expect(toast.showUndoToast.calls.count()).toBe(0);
  });

  it('clears first the search, then the filters, where both leave nothing', async () => {
    sheet((state) => ({ ...state, picked: ['roaster:The Barn'] }));
    await page().openFilter();
    entries.set(BEANS.filter((bean) => bean.name !== 'Alpha'));
    page().search('nothing like it');

    expect(page().empty()?.action).toBe('LIST_SEARCH_RESET');
    expect(page().emptyResetsFilters()).toBeFalse();
    await page().emptyAction();
    expect(page().query()).toBe('');
    expect(page().filters()).toBe(1);

    expect(page().empty()?.action).toBe('LIST_FILTER_RESET_ALL');
    expect(page().emptyResetsFilters()).toBeTrue();
    await page().emptyAction();
    expect(page().filters()).toBe(0);
    expect(keys()).toEqual(['Beta']);
    expect(toast.showUndoToast.calls.count()).toBe(1);
  });

  it('finds what matches one of several words parted by a comma', () => {
    entries.set([
      ...BEANS,
      storedBean('Kenia AA'),
      storedBean('Sidamo', { aromatics: 'Beere' }),
    ]);

    page().search('kenia, beere');

    expect(keys()).toEqual(['Kenia AA', 'Sidamo']);
  });

  it('names the archived beans when only they match the filters', async () => {
    sheet((state) => ({ ...state, picked: ['roaster:The Barn'] }));
    await page().openFilter();
    entries.set(BEANS.filter((bean) => bean.name !== 'Alpha'));

    expect(page().empty()?.text).toBe('BEAN_LIST_NONE_SHOWN');
    expect(page().empty()?.note).toBe('BEAN_LIST_ARCHIVE_MATCHES_ONE');
  });

  it('offers to add the first bean without any', async () => {
    entries.set([]);

    expect(page().searchable()).toBeFalse();
    expect(page().empty()).toEqual({
      text: 'BEAN_LIST_EMPTY',
      note: '',
      action: 'ADD_BEAN',
      second: '',
      live: false,
    });
    await page().emptyAction();
    expect(helper.openBeanForm.calls.count()).toBe(1);
  });

  it('offers to add the first bean also with a filter stored from before', async () => {
    sheet((state) => ({ ...state, picked: ['roaster:The Barn'] }));
    await page().openFilter();
    entries.set([]);

    await fixture.whenStable();

    expect(page().empty()?.text).toBe('BEAN_LIST_EMPTY');
    // No chips nor "0 of 0 beans" above it: search and filter button are gone as well.
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-active-chips'),
    ).toBeNull();
    await page().emptyAction();
    expect(helper.openBeanForm.calls.count()).toBe(1);
    expect(page().filters()).toBe(1);
  });

  describe('with no bean in stock', () => {
    beforeEach(() => entries.set(BEANS.filter((bean) => bean.finished)));

    it('says how many are in the archive and shows them', () => {
      expect(page().empty()).toEqual({
        text: 'PAGE_BEANS_LIST_YOU_GOT_NO_FRESH_BEANS',
        note: 'BEAN_LIST_IN_ARCHIVE_ONE',
        action: 'ADD_BEAN',
        second: 'GREEN_BEAN_LIST_SHOW_ARCHIVE',
        live: false,
      });

      page().showArchive();

      expect(keys()).toEqual(['Delta Archive']);
      expect(page().chips()).toEqual([
        { key: 'state:archive', label: 'ARCHIVED' },
      ]);
    });

    it('says nothing of the archive where the settings hide it', () => {
      settings.update((value) => ({ ...value, show_archived_beans: false }));

      expect(page().empty()).toEqual({
        text: 'PAGE_BEANS_LIST_YOU_GOT_NO_FRESH_BEANS',
        note: '',
        action: 'ADD_BEAN',
        second: '',
        live: false,
      });
    });

    it('brings back the "+" with the first bean', async () => {
      const plus = () =>
        fixture.debugElement.query(By.directive(AddButtonComponent))
          .componentInstance as AddButtonComponent;
      await fixture.whenStable();
      expect(plus().absent()).toBeTrue();

      entries.set(BEANS);
      await fixture.whenStable();
      expect(plus().absent()).toBeFalse();
    });
  });

  describe('the button "View"', () => {
    afterEach(() => localStorage.removeItem('CARD_LEVEL_BEANS'));

    function answer(result: { data?: string; role: string }): {
      props: Record<string, unknown>;
    } {
      const opened = { props: {} as Record<string, unknown> };
      Object.assign(TestBed.inject(ModalController), {
        create: (options: { componentProps: Record<string, unknown> }) => {
          opened.props = options.componentProps;
          return Promise.resolve({
            present: () => Promise.resolve(),
            onWillDismiss: () => Promise.resolve(result),
          });
        },
      });
      return opened;
    }

    it('offers the three views and keeps the chosen one', async () => {
      const opened = answer({ data: 'detailed', role: 'choose' });
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector(
        'ion-button.card-level',
      );
      expect(button?.getAttribute('aria-label')).toBe('CARD_LEVEL_BUTTON');

      (button as HTMLElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        (opened.props.options as { value: string }[]).map(
          (option) => option.value,
        ),
      ).toEqual(['compact', 'standard', 'detailed']);
      expect(page().cardLevel.level()).toBe('detailed');
    });

    it('leads to Beans › On the card from "Edit views"', async () => {
      answer({ role: 'link' });
      const navigate = spyOn(
        TestBed.inject(Router),
        'navigateByUrl',
      ).and.resolveTo(true);
      fixture.detectChanges();
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLElement>('ion-button.card-level')
        .click();
      await fixture.whenStable();

      expect(navigate).toHaveBeenCalledOnceWith('/home/beans/card');
    });
  });

  it('opens one card at a time', () => {
    const [alpha, beta] = page().rows().rows;
    page().toggle(alpha);
    expect(page().open()).toBe('Alpha');
    page().toggle(beta);
    expect(page().open()).toBe('Beta');
    page().toggle(beta);
    expect(page().open()).toBeNull();
  });

  it('opens the sheet of a bean, marks its card meanwhile and carries out what was picked', async () => {
    const alpha = entries()[0];
    let marked: string | null = null;
    menu.pick.and.callFake(async () => {
      marked = page().menuFor();
      return BEAN_ACTION.BEANS_CONSUMED;
    });
    page().toggle(page().rows().rows[0]);

    await page().more(alpha);

    expect(marked).toBe('Alpha');
    expect(page().menuFor()).toBeNull();
    expect(menu.pick.calls.mostRecent().args).toEqual([
      alpha,
      { portion: false },
    ]);
    expect(menu.run.calls.allArgs()).toEqual([
      [
        alpha,
        BEAN_ACTION.BEANS_CONSUMED,
        jasmine.any(Function),
        jasmine.any(Function),
        jasmine.any(Function),
      ],
    ]);
    // Gone from the list: the card closes.
    expect(page().open()).toBeNull();
  });

  it('opens the sheet of a portion of a bag as one', async () => {
    const alpha = entries()[0];
    menu.pick.and.resolveTo(undefined);

    await page().more(alpha, true);

    expect(menu.pick.calls.mostRecent().args).toEqual([
      alpha,
      { portion: true },
    ]);
  });

  it('carries out a button of an opened card', async () => {
    const beta = entries()[1];

    await page().act(beta, 'BREW');

    expect(menu.run.calls.allArgs()).toEqual([
      [
        beta,
        'BREW',
        jasmine.any(Function),
        jasmine.any(Function),
        jasmine.any(Function),
      ],
    ]);
  });

  it('moves the focus on when a card leaves the list by a filter, as a heart tapped under "Only favourites"', async () => {
    sheet((state) => ({ ...state, only: ['favourite'] }));
    await page().openFilter();
    const [alpha] = entries();
    page().open.set(keys()[0]);
    menu.run.and.callFake((bean) => {
      entries.update((all) =>
        all.map((one) => (one === bean ? { ...one, favourite: false } : one)),
      );
      return Promise.resolve();
    });

    await page().act(alpha, 'TOGGLE_FAVOURITE');

    expect(keys()).toEqual([]);
    // The card is gone: no card stays open, the focus moves on.
    expect(page().open()).toBeNull();
  });

  it('closes the open card and keeps the focus on what was frozen', async () => {
    const [alpha, beta] = entries();
    page().open.set(keys()[0]);
    menu.run.and.callFake(
      (_bean, _role, _gone, show: (uuid: string) => void) => {
        show(beta.config.uuid);
        return Promise.resolve();
      },
    );

    await page().act(alpha, BEAN_ACTION.FREEZE);
    await fixture.whenStable();

    expect(page().open()).toBeNull();
  });

  it('moves the focus on when the card thawed is not in the list', async () => {
    const [alpha, beta] = entries();
    const moved = spyOn(
      page() as unknown as { moveFocus: (uuid?: string) => void },
      'moveFocus',
    );
    menu.run.and.callFake(
      (_bean, _role, _gone, show: (uuid: string) => void) => {
        show('not-listed');
        return Promise.resolve();
      },
    );

    await page().act(alpha, BEAN_ACTION.UNFREEZE);
    await fixture.whenStable();

    expect(moved).toHaveBeenCalledOnceWith(beta.config.uuid);
  });

  it('offers to show a frozen card the states ticked hide, never on its own', async () => {
    const [alpha] = entries();
    const offered: ((() => void) | undefined)[] = [];
    menu.run.and.callFake(
      (
        _bean,
        _role,
        _gone,
        show: (uuid: string) => (() => void) | undefined,
      ) => {
        offered.push(show('Alpha'), show('not-listed'), show('Gamma Frozen'));
        return Promise.resolve();
      },
    );

    await page().act(alpha, BEAN_ACTION.FREEZE);
    await fixture.whenStable();

    expect(offered.slice(0, 2)).toEqual([undefined, undefined]);
    expect(keys()).not.toContain('Gamma Frozen');
    expect(page().chips()).toEqual([]);

    offered[2]?.();
    await fixture.whenStable();

    expect(keys()).toContain('Gamma Frozen');
    expect(
      page()
        .chips()
        .map((chip) => chip.key),
    ).toEqual(['state:open', 'state:frozen']);
  });

  it('leaves the focus on a card that stays', async () => {
    const [alpha] = entries();
    page().open.set(keys()[0]);
    menu.run.and.resolveTo();

    await page().act(alpha, 'TOGGLE_FAVOURITE');

    expect(page().open()).toBe(keys()[0]);
  });

  it('names the button of the sheet with the sort and the filters set', async () => {
    expect(page().filterSay()).toBe('LIST_FILTER_SAY');
    sheet((state) => ({ ...state, only: ['favourite'] }));
    await page().openFilter();
    expect(page().filterSay()).toBe('LIST_FILTER_SAY, LIST_FILTER_SAY_SET_ONE');
  });

  it('names the button of the sheet anew when the language of the app changes', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      BEAN_SORT_NAME_OF_BEAN: 'Name',
      ASCENDING: 'aufsteigend',
      LIST_FILTER_SAY: 'Sortieren und filtern, {{order}}',
    });
    translate.setTranslation('en', {
      BEAN_SORT_NAME_OF_BEAN: 'Name',
      ASCENDING: 'ascending',
      LIST_FILTER_SAY: 'Sort and filter, {{order}}',
    });
    translate.use('de');
    expect(page().filterSay()).toBe('Sortieren und filtern, Name, aufsteigend');

    translate.use('en');

    expect(page().filterSay()).toBe('Sort and filter, Name, ascending');
  });

  it('adds a bean with the "+"', async () => {
    await page().add();
    expect(helper.openBeanForm.calls.allArgs()).toEqual([
      [{ quickStart: true, aiImport: false }],
    ]);
  });

  it('hands over from the new bean to the scan or the import from photos', async () => {
    const scan = spyOn(BeansPage.prototype, 'scan').and.resolveTo();
    const ai = spyOn(BeansPage.prototype, 'aiImport').and.resolveTo();

    helper.openBeanForm.and.resolveTo('scan');
    await page().add();
    helper.openBeanForm.and.resolveTo('ai');
    await page().add();

    expect(scan).toHaveBeenCalledTimes(1);
    expect(ai).toHaveBeenCalledTimes(1);
  });

  describe('beside the bean on a wide screen', () => {
    let root: HTMLElement;
    let back: ReturnType<typeof hardwareBack>;

    beforeEach(async () => {
      Object.assign(FormDouble, { changed: false, answer: true, asked: 0 });
      fixture.destroy();
      back = hardwareBack();
      split.set(true);
      fixture = TestBed.createComponent(BeansPage);
      fixture.autoDetectChanges();
      root = fixture.nativeElement as HTMLElement;
      document.body.append(root);
      await shows(() => detailName() !== undefined);
    });

    afterEach(() => root.remove());

    /** Waits until `done`; the column is built once the browser is idle. */
    async function shows(done: () => boolean): Promise<void> {
      for (let wait = 0; wait < 100 && !done(); wait++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        await fixture.whenStable();
      }
      expect(done()).toBeTrue();
    }

    const detailName = () =>
      root.querySelector('#bean-pane-title')?.textContent?.trim();
    const form = (): FormDouble | undefined =>
      fixture.debugElement.query(By.directive(FormDouble))
        ?.componentInstance as FormDouble | undefined;
    const packs = () =>
      fixture.debugElement.query(By.directive(PacksDouble))
        .componentInstance as PacksDouble;
    const row = (uuid: string) =>
      page()
        .rows()
        .rows.find(({ key }) => key === uuid);
    const change = (uuid: string, fields: Partial<IBean>) =>
      entries.update((all) =>
        all.map((one) =>
          one.config.uuid === uuid ? { ...one, ...fields } : one,
        ),
      );

    it('shows the first bean and the one whose card is tapped, which a second tap opens and closes', async () => {
      expect(detailName()).toBe('Alpha');
      expect(page().currentKey()).toBe('Alpha');

      await page().tap(row('Beta'));
      await fixture.whenStable();

      expect(detailName()).toBe('Beta');
      expect(page().currentKey()).toBe('Beta');
      expect(page().open()).toBeNull();

      await page().tap(row('Beta'));
      expect(page().open()).toBe('Beta');
      await page().tap(row('Beta'));
      expect(page().open()).toBeNull();
    });

    describe('with several bags of one coffee', () => {
      const KEY = 'packs-kiambu-open';
      const bags = ['K1', 'K2', 'K3'].map((uuid) =>
        storedBean(uuid, { name: `Kiambu ${uuid}`, packGroupId: 'kiambu' }),
      );

      beforeEach(async () => {
        entries.set([...BEANS, ...bags]);
        await page().tap(row(KEY));
        await fixture.whenStable();
      });

      it('shows all of them, opens their card with a second tap, and each of them alone from its sheet', async () => {
        expect(detailName()).toBe('Bags kiambu');
        expect(page().currentKey()).toBe(KEY);
        expect(page().open()).toBeNull();

        await page().tap(row(KEY));
        expect(page().open()).toBe(KEY);

        menu.pick.and.resolveTo(BEAN_ACTION.DETAIL);
        await page().more(bags[1], false, true);
        await fixture.whenStable();
        expect(detailName()).toBe('Kiambu K2');
        expect(page().currentKey()).toBe(KEY);
        expect(page().open()).toBe(KEY);

        await page().act(bags[1], 'PACKS');
        await fixture.whenStable();
        expect(detailName()).toBe('Bags kiambu');

        menu.pick.and.resolveTo(BEAN_ACTION.DETAIL);
        await page().more(bags[1], false, true);
        await fixture.whenStable();
        await page().more(bags[1], false, true);
        expect(menu.pick.calls.mostRecent().args[1]).toEqual({
          portion: false,
          pack: true,
          inDetail: true,
        });
      });

      it('offers details and editing in the sheet of the first bag, as their page has none', async () => {
        await page().more(bags[0], false, true);
        expect(menu.pick.calls.mostRecent().args[1]).toEqual({
          portion: false,
          pack: true,
        });
      });

      it('leads to a part of them once, not again after a form', async () => {
        await page().showPacks(bags[0], 'archive');
        await fixture.whenStable();
        expect(packs().target()).toEqual({ part: 'archive' });

        packs().reached.emit();
        await page().act(bags[1], BEAN_ACTION.EDIT);
        await fixture.whenStable();
        form().closed.emit(false);
        await fixture.whenStable();
        expect(detailName()).toBe('Bags kiambu');
        expect(packs().target()).toBeUndefined();
      });

      it('leaves the focus in the column when one of them is archived there', async () => {
        const inside = document.createElement('button');
        root.querySelector('.bq-split-detail').append(inside);
        inside.focus();
        menu.run.and.callFake((_bean, _role, gone) => {
          change('K1', { finished: true });
          gone();
          return Promise.resolve();
        });

        await page().act(bags[0], BEAN_ACTION.BEANS_CONSUMED);
        await fixture.whenStable();

        expect(detailName()).toBe('Bags kiambu');
        expect(document.activeElement).toBe(inside);
      });

      it('keeps them while search hides their card, and follows with the bean once they are separated', async () => {
        page().search('Beta');
        await fixture.whenStable();
        expect(detailName()).toBe('Bags kiambu');

        page().search('');
        for (const uuid of ['K1', 'K2', 'K3']) {
          change(uuid, { packGroupId: '' });
        }
        await fixture.whenStable();
        expect(detailName()).toBe('Kiambu K1');
      });

      it('goes to the part of them a row of the card names', async () => {
        await page().showPacks(bags[0], 'archive');
        await fixture.whenStable();
        expect(packs().target()).toEqual({ part: 'archive' });
        expect(helper.showPacks.calls.count()).toBe(0);
      });

      it('edits one in the column and comes back to all of them, with the focus on the first', async () => {
        packs().acted.emit({ bean: bags[1], role: BEAN_ACTION.EDIT });
        await shows(() => form() !== undefined);
        expect(form().bean().config.uuid).toBe('K2');

        form().closed.emit(true);
        await fixture.whenStable();
        expect(detailName()).toBe('Bags kiambu');
        await shows(() => document.activeElement?.className === 'open');
      });

      it('marks the card of the bags, not of the one taken off it', async () => {
        change('K1', { packGroupId: '' });
        packs().leads.emit('K2');
        await fixture.whenStable();
        expect(detailName()).toBe('Bags kiambu');
        expect(page().currentKey()).toBe(KEY);
      });

      it('shows a bag of the coffee that has a card of its own by itself', async () => {
        change('K1', { finished: true });
        change('K2', { finished: true });
        await page().tap(row('K3'));
        await page().tap(row('Beta'));
        await page().tap(row('K3'));
        await fixture.whenStable();
        expect(detailName()).toBe('Kiambu K3');
      });

      it('shows the portions of a bag together', async () => {
        page().showArchive();
        page().search('Bag P');
        await fixture.whenStable();
        await page().tap(page().rows().rows[0]);
        await fixture.whenStable();
        expect(detailName()).toBe('Bags bag');
      });
    });

    it('builds no column where there is room for the list only', async () => {
      split.set(false);
      await fixture.whenStable();

      expect(detailName()).toBeUndefined();
      await page().tap(row('Beta'));
      expect(page().open()).toBe('Beta');
    });

    it('edits in the column and goes back to the bean, with the focus on Edit', async () => {
      await page().act(row('Beta').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();

      expect(form().bean().name).toBe('Beta');
      expect(page().currentKey()).toBe('Beta');
      expect(menu.run.calls.count()).toBe(0);
      await shows(() => document.activeElement?.id === 'bean-form-title');

      form().closed.emit(true);
      await fixture.whenStable();

      expect(form()).toBeUndefined();
      expect(detailName()).toBe('Beta');
      await shows(() => document.activeElement?.className === 'edit');
    });

    it('adds in the column and shows the new bean', async () => {
      await page().add();
      await fixture.whenStable();

      expect(helper.openBeanForm.calls.count()).toBe(0);
      expect(form().quickStart()).toBeTrue();
      expect(page().currentKey()).toBeUndefined();
      // No second way to add beside the form.
      expect(root.querySelector('app-add-button')).toBeNull();

      entries.update((all) => [...all, storedBean('New')]);
      form().closed.emit(true);
      await fixture.whenStable();

      expect(detailName()).toBe('New');
      expect(page().currentKey()).toBe('New');
    });

    it('shows the new bean also where its form opened over the list, before the tablet was unfolded', async () => {
      split.set(false);
      await fixture.whenStable();
      helper.openBeanForm.and.callFake(() => {
        split.set(true);
        entries.update((all) => [...all, storedBean('New')]);
        return Promise.resolve(undefined);
      });

      await page().add();
      await shows(() => detailName() === 'New');

      expect(page().currentKey()).toBe('New');
    });

    it('focuses the card of the new bean in a long list once its form, turned upright, is saved', async () => {
      entries.update((all) => [
        ...all,
        ...Array.from({ length: 60 }, (_, at) =>
          storedBean(`Extra ${String(at).padStart(2, '0')}`),
        ),
      ]);
      await page().add();
      await fixture.whenStable();
      split.set(false);
      await fixture.whenStable();
      const scroll = spyOn(
        fixture.debugElement.query(By.directive(VirtualListComponent))
          .componentInstance as VirtualListComponent<unknown>,
        'scrollToKey',
      ).and.callThrough();

      entries.update((all) => [...all, storedBean('New')]);
      form().closed.emit(true);
      await fixture.whenStable();

      expect(scroll).toHaveBeenCalledOnceWith('New');
    });

    it('marks the card of the bean in the form, and none once that bean is archived', async () => {
      await page().act(row('Alpha').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();
      expect(page().currentKey()).toBe('Alpha');

      change('Alpha', { finished: true });
      await fixture.whenStable();

      expect(form().bean().name).toBe('Alpha');
      expect(page().currentKey()).toBeUndefined();
    });

    it('goes back to the bean before when nothing was added', async () => {
      await page().tap(row('Beta'));
      await page().add();
      await fixture.whenStable();
      form().closed.emit(false);
      await fixture.whenStable();

      expect(detailName()).toBe('Beta');
    });

    it('hands over from the new bean to the scan or the import from photos', async () => {
      const scan = spyOn(page(), 'scan').and.resolveTo();
      const ai = spyOn(page(), 'aiImport').and.resolveTo();
      for (const role of ['scan', 'ai']) {
        await page().add();
        await fixture.whenStable();
        const { closed, startedFrom } = form();
        closed.emit(false);
        startedFrom.emit(role);
        await fixture.whenStable();
      }

      expect(scan).toHaveBeenCalledTimes(1);
      expect(ai).toHaveBeenCalledTimes(1);
      expect(form()).toBeUndefined();
    });

    it('asks before another bean takes the place of changes, and keeps them on "Keep editing"', async () => {
      await page().act(row('Beta').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();
      const open = form();
      Object.assign(FormDouble, { changed: true, answer: false });

      await page().tap(row('Alpha'));
      await page().act(row('Alpha').bean, BEAN_ACTION.EDIT);
      await page().act(row('Beta').bean, BEAN_ACTION.BEANS_CONSUMED);
      await fixture.whenStable();

      expect(FormDouble.asked).toBe(3);
      expect(form()).toBe(open);
      expect(menu.run.calls.count()).toBe(0);
      expect(await page().mayLeave()).toBeFalse();

      FormDouble.answer = true;
      FormDouble.asked = 0;
      await page().act(row('Beta').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();

      // Asked once; the same bean is edited anew, without what was given up.
      expect(FormDouble.asked).toBe(1);
      expect(form()).not.toBe(open);

      await page().tap(row('Alpha'));
      await fixture.whenStable();
      expect(detailName()).toBe('Alpha');
    });

    it('leaves the form as it is while searching, filtering, sharing and setting a heart', async () => {
      await page().act(row('Beta').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();
      const open = form();
      FormDouble.changed = true;

      page().search('alpha');
      sheet((state) => ({ ...state, only: ['favourite'] }));
      await page().openFilter();
      await page().act(row('Alpha').bean, BEAN_ACTION.TOGGLE_FAVOURITE);
      await page().act(row('Alpha').bean, BEAN_ACTION.SHARE_IMAGE);
      await fixture.whenStable();

      expect(form()).toBe(open);
      expect(FormDouble.asked).toBe(0);
    });

    it('keeps the bean a search hides, and goes on to the next once it is archived or deleted', async () => {
      await page().tap(row('Alpha'));
      page().search('beta');
      await fixture.whenStable();
      expect(detailName()).toBe('Alpha');

      page().search('');
      change('Alpha', { finished: true });
      await fixture.whenStable();
      expect(detailName()).toBe('Beta');

      entries.update((all) => all.filter(({ name }) => name !== 'Beta'));
      await fixture.whenStable();
      // The last one in stock: nothing beside the empty list.
      expect(detailName()).toBeUndefined();
      expect(
        root.querySelector('.bq-split-detail')?.hasAttribute('aria-labelledby'),
      ).toBeFalse();
      expect(page().empty()).toBeDefined();
    });

    it('opens the sheet of the bean beside without details and editing', async () => {
      menu.pick.and.resolveTo(undefined);
      await page().more(row('Alpha').bean);
      await page().more(row('Beta').bean);

      expect(menu.pick.calls.allArgs().map(([, options]) => options)).toEqual([
        { portion: false, inDetail: true },
        { portion: false },
      ]);
    });

    it('shows a portion of a bag and marks the card of the bag', async () => {
      sheet((state) => ({ ...state, show: ['frozen'] }));
      await page().openFilter();
      const [, second] = row('group-bag-frozen').portions;
      await page().act(second, BEAN_ACTION.DETAIL);
      await fixture.whenStable();

      expect(detailName()).toBe('Bag P2');
      expect(page().currentKey()).toBe('group-bag-frozen');
    });

    it('shows what came of freezing and the bean bought again', async () => {
      menu.run.and.callFake((_bean, role, _gone, show) => {
        if (role === BEAN_ACTION.FREEZE) {
          show('Gamma Frozen');
        } else {
          entries.update((all) => [...all, storedBean('Again')]);
        }
        return Promise.resolve();
      });

      await page().act(row('Alpha').bean, BEAN_ACTION.FREEZE);
      await fixture.whenStable();
      expect(detailName()).toBe('Gamma Frozen');

      await page().act(row('Alpha').bean, BEAN_ACTION.REPEAT);
      await fixture.whenStable();
      expect(detailName()).toBe('Again');
    });

    it('keeps the form while the tablet is turned upright and back', async () => {
      await page().act(row('Beta').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();
      const open = form();

      split.set(false);
      await fixture.whenStable();
      expect(page().layout()).toBe('detail');
      expect(form()).toBe(open);

      split.set(true);
      await fixture.whenStable();
      expect(page().layout()).toBe('both');
      expect(form()).toBe(open);

      split.set(false);
      form().closed.emit(false);
      await fixture.whenStable();
      expect(page().layout()).toBe('list');
    });

    it('closes the form with Android back, asked about its changes, and then leaves the key to the app', async () => {
      await page().act(row('Beta').bean, BEAN_ACTION.EDIT);
      await fixture.whenStable();
      Object.assign(FormDouble, { changed: true, answer: false });

      expect(back.press()).toBe('taken');
      await fixture.whenStable();
      expect(form()).toBeDefined();

      FormDouble.answer = true;
      expect(back.press()).toBe('taken');
      await shows(() => form() === undefined);
      expect(detailName()).toBe('Beta');
      expect(back.press()).toBe('passed on');
    });
  });

  describe('"Scan pack"', () => {
    const LINK = 'https://beanconqueror.com/?qr=e7ada0a6';

    async function enter(): Promise<ComponentFixture<BeansPage>> {
      const entered = TestBed.createComponent(BeansPage);
      entered.autoDetectChanges();
      await entered.whenStable();
      return entered;
    }

    async function scanEnding(result: BeanScanResult | undefined) {
      const open = spyOn(BeanScanComponent, 'open').and.resolveTo(result);
      const fixture = await enter();
      await fixture.componentInstance.scan();
      return { open, page: fixture.componentInstance };
    }

    it('names NFC only where the device reads tags', async () => {
      const fixture = await enter();
      expect(fixture.componentInstance.scanLabel()).toBe('SCAN_PACK_CAMERA');

      nfc.current = 'off';
      const withNfc = await enter();
      expect(withNfc.componentInstance.scanLabel()).toBe(
        'SCAN_PACK_CAMERA_NFC',
      );
    });

    it('opens the camera page and loads a scanned code as before, tracked as before', async () => {
      const { open } = await scanEnding({ kind: 'scanned', link: LINK });

      expect(open).toHaveBeenCalledOnceWith(jasmine.anything(), {
        aiImport: false,
      });
      expect(trackEvent).toHaveBeenCalledWith('QR', 'SCANNED_LINK', LINK);
      expect(intentHandler.handleQRCodeLink).toHaveBeenCalledOnceWith(LINK);
    });

    it('tracks only the kind of a scanned code that is not of a roaster', async () => {
      const shared =
        'https://beanconqueror.com/app/userbean/?shareUserBean0=Q29mZmVl';

      await scanEnding({ kind: 'scanned', link: shared });

      expect(trackEvent).toHaveBeenCalledWith(
        'QR',
        'SCANNED_LINK',
        'sharedBean',
      );
      expect(JSON.stringify(trackEvent.calls.allArgs())).not.toContain(
        'Q29mZmVl',
      );
      expect(intentHandler.handleQRCodeLink).toHaveBeenCalledOnceWith(shared);
    });

    it('loads a typed code without tracking its content', async () => {
      await scanEnding({ kind: 'typed', link: LINK });

      expect(intentHandler.handleQRCodeLink).toHaveBeenCalledOnceWith(LINK);
      expect(trackEvent).not.toHaveBeenCalledWith(
        jasmine.anything(),
        jasmine.anything(),
        LINK,
      );
    });

    it('opens the link of a tag like a tag held to the closed app', async () => {
      const tagLink = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';
      await scanEnding({ kind: 'tag', link: tagLink });

      expect(intentHandler.openLink).toHaveBeenCalledOnceWith(tagLink);
      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'NFC_SCAN');
      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
    });

    it('opens the roaster bean the page loaded, tracked as before', async () => {
      const bean = { error: null } as unknown as ServerBean;

      await scanEnding({ kind: 'scanned', link: LINK, bean });

      expect(trackEvent).toHaveBeenCalledWith('QR', 'SCANNED_LINK', LINK);
      expect(intentHandler.addRoasterBean).toHaveBeenCalledOnceWith(bean);
      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
    });

    it('opens the roaster bean of a tag the page loaded', async () => {
      const bean = { error: null } as unknown as ServerBean;

      await scanEnding({ kind: 'tag', link: LINK, bean });

      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'NFC_SCAN');
      expect(intentHandler.addRoasterBean).toHaveBeenCalledOnceWith(bean);
      expect(intentHandler.openLink).not.toHaveBeenCalled();
    });

    it('adds a bean by hand from a code that loads none', async () => {
      const addBean = jasmine.createSpy('addBean').and.resolveTo();
      Object.assign(TestBed.inject(UIBeanHelper), { addBean });

      await scanEnding({ kind: 'manual' });

      expect(addBean).toHaveBeenCalledTimes(1);
      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
    });

    it('opens the form with the bean the AI import read', async () => {
      const bean = new Bean();

      await scanEnding({
        kind: 'ai',
        outcome: { kind: 'bean', bean, photos: [], photoCount: 2 },
      });

      expect(helper.openBeanForm.calls.allArgs()).toEqual([
        [
          {
            template: bean,
            reuseAttachments: false,
            recognised: true,
            photoCount: 2,
          },
        ],
      ]);
    });

    it('does nothing after Close', async () => {
      await scanEnding(undefined);

      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
      expect(intentHandler.openLink).not.toHaveBeenCalled();
    });

    it('keeps the list when a code cannot be handled', async () => {
      intentHandler.handleQRCodeLink.and.rejectWith(new Error('offline'));

      await expectAsync(
        scanEnding({ kind: 'scanned', link: LINK }),
      ).toBeResolved();
    });
  });

  describe('with several bags of one coffee', () => {
    const bags = ['K1', 'K2', 'K3'].map((uuid) =>
      storedBean(uuid, { name: 'Kiambu', packGroupId: 'kiambu' }),
    );
    const KEY = 'packs-kiambu-open';
    let focused: jasmine.Spy;

    beforeEach(() => {
      for (const bag of bags) {
        bag.name = 'Kiambu';
      }
      entries.set([...BEANS, ...bags]);
      focused = spyOn(
        page() as unknown as { focusOn: (selector: string) => void },
        'focusOn',
      );
    });
    const change = (uuid: string, fields: Partial<IBean>) =>
      entries.update((all) =>
        all.map((bean) =>
          bean.config.uuid === uuid ? { ...bean, ...fields } : bean,
        ),
      );

    it('has one card for them, and counts beans as before', () => {
      expect(keys()).toEqual(['Alpha', 'Beta', KEY]);
      expect(page().rows().shown).toBe(5);
    });

    it('says with a search which of them match', () => {
      change('K3', { note: 'sweet' });
      change('K2', { note: 'sweet' });
      page().search('sweet');

      const [row] = page().rows().rows;
      expect(row.packs.beans.length).toBe(2);
      expect(row.packs.total.packs).toBe(3);
    });

    it('opens the sheet of one named as its row', async () => {
      await page().more(bags[0], false, true);

      expect(menu.pick.calls.mostRecent().args).toEqual([
        bags[0],
        { portion: false, pack: true },
      ]);
    });

    it('opens the sheet of all and carries out what was picked', async () => {
      menu.pickPacks.and.resolveTo('SEPARATE');

      await page().morePacks(bags[0]);

      expect(menu.run.calls.mostRecent().args.slice(0, 2)).toEqual([
        bags[0],
        'SEPARATE',
      ]);
      expect(page().menuFor()).toBeNull();
    });

    it('opens the page of all over the list, and what it shows there', async () => {
      await page().showPacks(bags[0], 'frozen');
      const [key, , options] = helper.showPacks.calls.mostRecent().args;
      expect([key, options.part]).toEqual(['kiambu', 'frozen']);

      change('K2', { packGroupId: '' });
      options.show('K2');
      await fixture.whenStable();
      options.undone();
      expect(focused.calls.allArgs()).toEqual([
        ['[data-bean="K2"] button.head'],
        ['#bean-list-title'],
      ]);

      await page().showPacks(BEANS[0]);
      expect(helper.showPacks.calls.count()).toBe(1);
    });

    it('leads from the card of a frozen bag to the top of its page, in a group to the frozen ones', async () => {
      page().search('Bag P');
      const [row] = page().rows().rows;
      expect(page().partOf(row)).toBeUndefined();
      const inGroup = { ...bags[1], frozenDate: '2026-01-01T00:00:00.000Z' };
      expect(
        page().partOf({ ...row, bean: { ...inGroup, unfrozenDate: '' } }),
      ).toBe('frozen');
      page().search('');
      expect(page().partOf(page().rows().rows[2])).toBeUndefined();
      await page().act(row.bean, 'PACKS');
      expect(helper.showPacks.calls.mostRecent().args[0]).toBe('bag');
    });

    it('keeps the card open and focuses it once one of its bags was archived', async () => {
      page().open.set(KEY);
      menu.run.and.callFake((_bean, _role, gone) => {
        change('K1', { finished: true });
        gone();
        return Promise.resolve();
      });

      await page().act(bags[0], BEAN_ACTION.BEANS_CONSUMED);
      await fixture.whenStable();

      expect(page().open()).toBe(KEY);
      expect(focused).toHaveBeenCalledOnceWith('[data-bean="K2"] button.head');
    });

    describe('bought again', () => {
      const bought = storedBean('K4', {
        name: 'Kiambu',
        packGroupId: 'kiambu',
      });
      let showHidden: (() => void) | undefined;

      beforeEach(() =>
        menu.run.and.callFake((_bean, _role, _gone, show) => {
          entries.update((all) => [...all, bought]);
          showHidden = show('K4', true) ?? undefined;
          return Promise.resolve();
        }),
      );

      /** The row is lit once it stands still in view. */
      const shown = async () => {
        for (let i = 0; i < 60 && page().bought() === undefined; i++) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        await fixture.whenStable();
      };

      it('opens the shared card and focuses the row of the new bag', async () => {
        await page().act(bags[0], BEAN_ACTION.REPEAT);
        await fixture.whenStable();
        await shown();

        expect(page().open()).toBe(KEY);
        expect(page().bought()).toBe('K4');
        expect(focused.calls.allArgs()).toEqual([['[id="portion-K4"]']]);
        expect(showHidden).toBeUndefined();

        page().toggle(page().rows().rows[0]);
        expect(page().bought()).toBeUndefined();
      });

      it('opens the card of its own where it was not joined', async () => {
        menu.run.and.callFake((_bean, _role, _gone, show) => {
          entries.update((all) => [...all, { ...bought, packGroupId: '' }]);
          show('K4', true);
          return Promise.resolve();
        });
        await page().act(bags[0], BEAN_ACTION.REPEAT);
        await fixture.whenStable();
        await shown();

        expect(page().open()).toBe('K4');
        expect(focused.calls.allArgs()).toEqual([
          ['[data-bean="K4"] button.head'],
        ]);
      });

      it('leaves search and filters alone until the new bag is to be shown', async () => {
        change('K1', { note: 'sweet' });
        page().search('sweet');
        await page().act(bags[0], BEAN_ACTION.REPEAT);
        await fixture.whenStable();

        expect(page().query()).toBe('sweet');
        expect(page().open()).toBeNull();

        showHidden();
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve));
        expect(page().query()).toBe('');
        expect(page().open()).toBe(KEY);
      });
    });

    it('focuses the card of the bag taken off, and the title after Undo', async () => {
      menu.run.and.callFake((_bean, _role, _gone, show, undone) => {
        change('K2', { packGroupId: '' });
        show('K2');
        undone();
        return Promise.resolve();
      });

      await page().act(bags[1], 'TAKE_OUT');
      await fixture.whenStable();

      expect(keys()).toEqual(['Alpha', 'Beta', KEY, 'K2']);
      expect(focused.calls.allArgs()).toEqual([
        ['#bean-list-title'],
        ['[data-bean="K2"] button.head'],
      ]);
    });
  });

  describe('with beans of the same name and roaster', () => {
    const same = ['S1', 'S2'].map((uuid) =>
      storedBean(uuid, { name: 'Huila', roaster: 'Nord' }),
    );
    const hint = () =>
      (fixture.nativeElement as HTMLElement).querySelector(
        'app-bean-same-hint',
      );
    let answer: jasmine.Spy;
    let focused: jasmine.Spy;
    /** A card takes the focus once it stands still in view. */
    const focusedOn = async (selector: string) => {
      for (let i = 0; i < 60 && focused.calls.count() === 0; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(focused.calls.allArgs()).toEqual([[selector]]);
    };

    beforeEach(async () => {
      entries.set([...BEANS, ...same]);
      answer = spyOn(TestBed.inject(BeanJoinFlow), 'answer').and.resolveTo();
      focused = spyOn(
        page() as unknown as { focusOn: (selector: string) => void },
        'focusOn',
      );
      await fixture.whenStable();
    });

    it('says so above the list, but not while it is searched or filtered', async () => {
      expect(hint()).not.toBeNull();

      page().search('Huila');
      await fixture.whenStable();
      expect(hint()).toBeNull();

      page().search('');
      await fixture.whenStable();
      expect(hint()).not.toBeNull();
      page().showArchive();
      await fixture.whenStable();
      expect(hint()).toBeNull();
    });

    it('asks about them, and goes to their card, to the next or to the title', async () => {
      await page().answerSuggestion();
      const [suggestion, then] = answer.calls.mostRecent().args as Parameters<
        BeanJoinFlow['answer']
      >;
      expect(suggestion.key).toBe('huila|nord');

      entries.set([
        ...BEANS,
        ...same.map((bean) => ({ ...bean, packGroupId: 'huila' })),
      ]);
      then.show('S1');
      await focusedOn('[data-bean="S1"] button.head');
      expect(page().open()).toBe('packs-huila-open');

      entries.set([...BEANS, ...same]);
      then.declined();
      entries.set(BEANS);
      then.declined();
      then.undone();
      expect(focused.calls.allArgs().flat()).toEqual([
        '[data-bean="S1"] button.head',
        'app-bean-same-hint .open',
        '#bean-list-title',
        '#bean-list-title',
      ]);

      answer.calls.reset();
      await page().answerSuggestion();
      expect(answer).not.toHaveBeenCalled();
    });

    it('opens the shared card of a bag that the list does not show, also joined by hand', async () => {
      const [stock, archived] = same.map((bean, at) => ({
        ...bean,
        packGroupId: 'huila',
        finished: at === 1,
      }));
      menu.run.and.callFake((_bean, _role, _gone, show) => {
        entries.set([...BEANS, stock, archived]);
        show('S2');
        return Promise.resolve();
      });
      await page().act(same[0], 'JOIN');
      await focusedOn('[data-bean="S1"] button.head');

      expect(
        page()
          .rows()
          .rows.map(({ key }) => key),
      ).toContain(page().open());
      expect(page().open()).not.toBeNull();
    });

    it('puts the line aside and stores nothing', async () => {
      hint().querySelector<HTMLElement>('.close').click();
      await fixture.whenStable();

      expect(hint()).toBeNull();
      expect(update).not.toHaveBeenCalled();
      expect(focused.calls.allArgs()).toEqual([['#bean-list-title']]);
    });
  });
});
