import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { RoastHistoryPage } from '../../../components/roast-history/roast-history.page';
import { FilterSheetComponent } from '../../../components/ui/filter-sheet/filter-sheet.component';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { GREEN_BEAN_ACTION } from '../../../enums/green-beans/greenBeanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIGreenBeanHelper } from '../../../services/uiGreenBeanHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { roastIndex } from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { GreenBeanMenu } from '../green-bean-menu';
import { GreenBeansPage } from '../green-beans.page';

const A = GREEN_BEAN_ACTION;

const green = (
  name: string,
  fields: Partial<IGreenBean> = {},
): DeepReadonly<IGreenBean> =>
  ({
    name,
    note: '',
    aromatics: '',
    ean_article_number: '',
    date: '',
    weight: 1000,
    finished: false,
    attachments: [],
    bean_information: [],
    config: { uuid: name, unix_timestamp: 0 },
    ...fields,
  }) as unknown as DeepReadonly<IGreenBean>;

const roasted = (uuid: string, greenBean: string, day: number) =>
  ({
    config: { uuid, unix_timestamp: day },
    roastingDate: new Date(2026, 11, day).toISOString(),
    weight: 85,
    bean_roast_information: {
      bean_uuid: greenBean,
      roaster_machine: '',
      green_bean_weight: 100,
    },
  }) as unknown as DeepReadonly<IBean>;

describe('GreenBeansPage', () => {
  const entries = signal<readonly DeepReadonly<IGreenBean>[]>([]);
  const beans = signal<readonly DeepReadonly<IBean>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const hidden = signal<ReadonlySet<string>>(new Set());
  const split = signal(false);
  let menu: jasmine.SpyObj<GreenBeanMenu>;
  let helper: jasmine.SpyObj<UIGreenBeanHelper>;
  let change: jasmine.Spy;
  let navigateForward: jasmine.Spy;

  beforeEach(() => {
    entries.set([
      green('Kenia', { date: '2026-10-01' }),
      green('Peru', { finished: true }),
      green('Huila', { date: '2026-12-01', note: 'decaf from kenia' }),
    ]);
    beans.set([roasted('r1', 'Kenia', 12)]);
    settings.set(new Settings());
    hidden.set(new Set());
    split.set(false);
    menu = jasmine.createSpyObj<GreenBeanMenu>(
      'GreenBeanMenu',
      { pick: Promise.resolve(undefined), run: Promise.resolve() },
      { hidden },
    );
    helper = jasmine.createSpyObj<UIGreenBeanHelper>('UIGreenBeanHelper', {
      addGreenBean: Promise.resolve(),
    });
    change = jasmine.createSpy('change').and.resolveTo(true);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: GreenBeanStore, useValue: { entries } },
        {
          provide: RoastIndexStore,
          useValue: { index: computed(() => roastIndex(beans())) },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        { provide: GreenBeanMenu, useValue: menu },
        { provide: UIGreenBeanHelper, useValue: helper },
        { provide: UIAlert, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: NavController, useValue: { navigateForward } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  const page = () => TestBed.createComponent(GreenBeansPage).componentInstance;
  const names = (shown: GreenBeansPage) =>
    shown.rows().map((row) => row.greenBean.name);

  it('lists the current green beans, never roasted first, with their roasts', () => {
    const shown = page();
    expect(names(shown)).toEqual(['Huila', 'Kenia']);
    expect(shown.rows()[1].roasts.count).toBe(1);
    expect(shown.narrowed()).toBeFalse();
    expect(shown.filterSay()).toBe(
      'Sort and filter, sorted by Last roasted, Newest first',
    );
  });

  it('finds by a search, archived ones too, and counts them', () => {
    const shown = page();
    shown.search('peru');
    expect(names(shown)).toEqual(['Peru']);
    expect(shown.status()).toBe('1 of 3 green beans · 1 archived');
    shown.search('kenia');
    expect(names(shown)).toEqual(['Huila', 'Kenia']);
    expect(shown.status()).toBe('2 of 2 green beans');
    shown.search('java');
    expect(shown.empty()?.text).toBe('No green beans for “java”.');
  });

  it('shows the archive by its filter, which its chip takes away', () => {
    const shown = page();
    shown.setArchive(true);
    expect(names(shown)).toContain('Peru');
    expect(shown.chips()).toEqual([{ key: 'archive', label: 'Archive' }]);
    expect(shown.filterSay()).toMatch(/, 1 filter set$/);
    shown.setArchive(false);
    expect(shown.filterSay()).not.toContain('filter set');
    expect(names(shown)).not.toContain('Peru');
  });

  it('says what is missing without a card, and its buttons add and show the archive', async () => {
    entries.set([green('Peru', { finished: true })]);
    const shown = page();
    expect(shown.empty()?.action).toBe('Add green bean');
    expect(shown.empty()?.second).toBe('Show archive');
    expect(shown.empty()?.adds).toBeTrue();
    shown.setArchive(true);
    expect(names(shown)).toEqual(['Peru']);
    expect(shown.empty()).toBeUndefined();

    entries.set([]);
    expect(shown.empty()?.text).toBe('No green beans added yet.');
    expect(shown.empty()?.second).toBe('');
    await shown.emptyAction();
    expect(helper.addGreenBean.calls.any()).toBeTrue();
  });

  it('stores a sort chosen in the sheet and takes its archive filter', async () => {
    spyOn(FilterSheetComponent, 'open').and.callFake(
      async (_modals, _tablet, model) => {
        expect(model.sorts.map((sort) => sort.label)).toEqual([
          'Last roasted',
          'Purchase date',
          'Remaining weight',
          'Name',
        ]);
        expect(model.only).toEqual([
          { value: 'archive', label: 'Archive', count: 1 },
        ]);
        expect(model.orders(BEAN_SORT_AFTER.NAME)).toEqual([
          'A to Z',
          'Z to A',
        ]);
        expect(
          model.result({
            sort: BEAN_SORT_AFTER.NAME,
            reversed: false,
            only: ['archive'],
            picked: [],
          }),
        ).toBe('3 green beans');
        return {
          sort: BEAN_SORT_AFTER.NAME,
          reversed: true,
          only: ['archive'],
          picked: [],
        };
      },
    );
    const shown = page();
    await shown.openFilter();

    expect(change).toHaveBeenCalledOnceWith({
      green_bean_sort: {
        OPEN: {
          sort_after: BEAN_SORT_AFTER.NAME,
          sort_order: BEAN_SORT_ORDER.DESCENDING,
        },
      },
    });
    expect(shown.archive()).toBeTrue();
  });

  it('opens a card on its own and shows the details as a page', async () => {
    const shown = page();
    shown.toggle(entries()[0]);
    expect(shown.open().has('Kenia')).toBeTrue();
    menu.run.and.callFake(async (_bean, _role, place) => {
      await place?.details?.();
    });
    await shown.act(entries()[0], A.DETAIL);
    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/green-beans',
      'Kenia',
    ]);
  });

  it('beside the list on a tablet, chooses what the right column shows', async () => {
    split.set(true);
    const shown = page();
    expect(shown.selectedUuid()).toBe('Huila');
    await shown.choose(entries()[0]);
    expect(shown.selectedUuid()).toBe('Kenia');
    expect(shown.paneMain()?.role).toBe(A.TRANSFER_ROAST);
    menu.run.and.callFake(async (_bean, _role, place) => {
      await place?.details?.();
    });
    await shown.act(entries()[2], A.DETAIL);
    expect(shown.selectedUuid()).toBe('Huila');
    expect(navigateForward).not.toHaveBeenCalled();

    const open = spyOn(RoastHistoryPage, 'open').and.resolveTo();
    await shown.allRoasts(entries()[0]);
    expect(open).toHaveBeenCalledWith(jasmine.anything(), {
      at: 'green',
      uuid: 'Kenia',
    });
  });

  it('edits beside the list on a tablet in the right column, not in a modal', async () => {
    split.set(true);
    const shown = page();

    await shown.act(entries()[0], A.EDIT);
    expect(shown.editing()?.config.uuid).toBe('Kenia');
    expect(shown.selectedUuid()).toBe('Kenia');
    expect(menu.run.calls.count()).toBe(0);

    // The form keeps the entry it was opened with: another copy would reset it.
    const opened = shown.editing();
    entries.set(entries().map((entry) => ({ ...entry, note: 'elsewhere' })));
    expect(shown.editing()).toBe(opened);

    shown.formClosed();
    expect(shown.editing()).toBeUndefined();
    await shown.act(entries()[2], A.EDIT);
    await shown.choose(entries()[0]);
    expect(shown.editing()).toBeUndefined();

    // On a phone Edit opens the form as before.
    split.set(false);
    await shown.act(entries()[0], A.EDIT);
    expect(menu.run.calls.mostRecent().args.slice(0, 2)).toEqual([
      entries()[0],
      A.EDIT,
    ]);
  });

  it('moves on once a green bean has left, and chooses it again after Undo', async () => {
    split.set(true);
    const shown = page();
    await shown.choose(entries()[2]);
    menu.pick.and.resolveTo(A.DELETE);
    menu.run.and.callFake(async (_bean, _role, place) => {
      hidden.set(new Set(['Huila']));
      place?.gone?.();
      hidden.set(new Set());
    });
    await shown.more(entries()[2]);
    expect(menu.pick.calls.allArgs()).toEqual([[entries()[2], true]]);
    expect(shown.selectedUuid()).toBe('Huila');

    menu.run.and.callFake(async (_bean, _role, place) => {
      hidden.set(new Set(['Huila']));
      place?.gone?.();
    });
    await shown.act(entries()[2], A.DELETE);
    expect(shown.selectedUuid()).toBe('Kenia');
  });

  it('adds a green bean and chooses it beside the list', async () => {
    split.set(true);
    helper.addGreenBean.and.callFake(async () => {
      entries.set([...entries(), green('Sumatra')]);
    });
    const shown = page();
    await shown.add();
    expect(shown.selectedUuid()).toBe('Sumatra');
  });
});
