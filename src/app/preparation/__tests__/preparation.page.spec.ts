import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  input,
  output,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { FilterSheetComponent } from '../../../components/ui/filter-sheet/filter-sheet.component';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { MachineLink } from '../../../services/machine-link.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly, toPlainData } from '../../../stores/core/read-only';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeBluetoothAccess } from '../../../test-utils/fake-bluetooth-access';
import { drainMicrotasks } from '../../../test-utils/fake-clock';
import { MachineWrites } from '../machine/machine-writes';
import { PreparationDetailPaneComponent } from '../preparation-detail-page/preparation-detail-pane.component';
import { PreparationFormComponent } from '../preparation-edit/preparation-form.component';
import { PreparationMenu } from '../preparation-menu';
import { PreparationPage } from '../preparation.page';

function preparation(
  name: string,
  finished = false,
  style = PREPARATION_STYLE_TYPE.POUR_OVER,
): DeepReadonly<IPreparation> {
  const entry = new Preparation();
  entry.name = name;
  entry.finished = finished;
  entry.style_type = style;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IPreparation;
}

/** What the question of the form answers, and how often it was asked. */
let givesUp = true;
let asked = 0;

/** Stands in for the form of a method. */
@Component({
  selector: 'app-preparation-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  providers: [
    {
      provide: PreparationFormComponent,
      useExisting: forwardRef(() => FormStub),
    },
  ],
})
class FormStub {
  public readonly preparation = input<DeepReadonly<IPreparation>>();
  public readonly copyOf = input<DeepReadonly<IPreparation>>();
  public readonly closed = output<boolean>();

  public confirmLeave(): Promise<boolean> {
    asked++;
    return Promise.resolve(givesUp);
  }
}

/** Stands in for the details in the column, by what takes the focus there. */
@Component({
  selector: 'app-preparation-detail-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DetailBarComponent],
  template: '<app-detail-bar title="" name="" editLabel="" />',
})
class DetailStub {
  public readonly preparation = input<DeepReadonly<IPreparation>>();
}

describe('PreparationPage', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(
    toPlainData<ISettings>(new Settings()),
  );
  const hidden = signal<ReadonlySet<string>>(new Set());
  const split = signal(false);
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let menu: jasmine.SpyObj<PreparationMenu>;
  let announce: jasmine.Spy;
  let update: jasmine.Spy;
  let uiAlert: jasmine.SpyObj<UIAlert>;
  let toast: jasmine.SpyObj<UIToast>;
  let fixture: ComponentFixture<PreparationPage>;
  const search = new Subject<never>();

  beforeEach(() => {
    entries.set([
      preparation('V60'),
      preparation('Espresso', false, PREPARATION_STYLE_TYPE.ESPRESSO),
      preparation('Moka', true, PREPARATION_STYLE_TYPE.PERCOLATION),
      preparation('Espresso old', true, PREPARATION_STYLE_TYPE.ESPRESSO),
    ]);
    hidden.set(new Set());
    split.set(false);
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      show_archived_preparations: true,
    });
    helper = jasmine.createSpyObj<UIPreparationHelper>('UIPreparationHelper', [
      'addPreparation',
    ]);
    helper.addPreparation.and.resolveTo();
    menu = Object.assign(
      jasmine.createSpyObj<PreparationMenu>('PreparationMenu', [
        'pick',
        'run',
        'machineSettings',
      ]),
      { powers: signal(new Map()) },
    );
    menu.pick.and.resolveTo('ARCHIVE');
    menu.run.and.callFake((_entry, _role, gone) => {
      gone();
      return Promise.resolve(false);
    });
    announce = jasmine.createSpy('announce');
    update = jasmine
      .createSpy('update')
      .and.callFake((change: (draft: ISettings) => void) => {
        const draft = JSON.parse(JSON.stringify(settings())) as ISettings;
        change(draft);
        settings.set(draft);
        return Promise.resolve(true);
      });
    uiAlert = jasmine.createSpyObj<UIAlert>('UIAlert', ['showMessage']);
    uiAlert.showMessage.and.resolveTo();
    toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: PreparationStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings, update } },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UIToast, useValue: toast },
        { provide: UIPreparationHelper, useValue: helper },
        { provide: PreparationActionRunner, useValue: { hidden } },
        { provide: PreparationMenu, useValue: menu },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        { provide: ModalController, useValue: {} },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
        { provide: Announcer, useValue: { announce } },
        { provide: MachineLink, useValue: { searchMachines: () => search } },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: new FakeBluetoothAccess(),
        },
        { provide: LocalNetworkAccess, useValue: {} },
        { provide: MachineWrites, useValue: {} },
      ],
    });
    TestBed.overrideComponent(PreparationPage, {
      remove: {
        imports: [PreparationFormComponent, PreparationDetailPaneComponent],
      },
      add: { imports: [FormStub, DetailStub] },
    });
    fixture = TestBed.createComponent(PreparationPage);
  });

  function page(): PreparationPage {
    return fixture.componentInstance;
  }

  /** Every method has a Xenia from now on. */
  const connectXenia = () =>
    entries.set(
      entries().map((entry) => ({
        ...entry,
        connectedPreparationDevice: {
          ...entry.connectedPreparationDevice,
          type: PreparationDeviceType.XENIA,
        },
      })),
    );

  const kinds = () =>
    page()
      .rows()
      .map((row) => `${row.kind}:${row.key}`);

  it('lists the current methods and ends them with the archive row', () => {
    expect(kinds()).toEqual([
      'card:Espresso',
      'card:V60',
      'archiveRow:archive-row',
    ]);
    expect(page().narrowed()).toBeFalse();
    expect(page().searchable()).toBeTrue();
  });

  it('shows the archive as a state with its chip, and Back leaves it first', () => {
    page().showArchive();

    expect(kinds()).toEqual(['card:Espresso old', 'card:Moka']);
    expect(page().narrowed()).toBeTrue();
    expect(page().chips()).toEqual([
      { key: 'show', label: 'PREPARATION_LIST_SHOW_ARCHIVE' },
    ]);
    // Back is named after where it goes: the current methods first.
    expect(page().backTo()).toBe('PREPARATION_LIST_TITLE');
    expect(page().mayLeave('/home/profile/preparations/Moka')).toBeTrue();
    expect(page().mayLeave('/home/profile')).toBeFalse();
    expect(kinds()[0]).toBe('card:Espresso');
    expect(page().backTo()).toBe('NAV_PROFILE');
    expect(page().mayLeave('/home/profile')).toBeTrue();
  });

  it('shows the first card beside the list on a wide tablet, then the one chosen while it is listed', async () => {
    split.set(true);
    expect(page().pane()?.name).toBe('Espresso');

    page().choose(entries()[0]);
    expect(page().paneKey()).toBe('V60');

    page().search('chemex');
    expect(page().paneKey()).toBeNull();
    page().search('');
    expect(page().paneKey()).toBe('V60');

    connectXenia();
    const [v60] = entries();
    await page().openMachine(v60);
    expect(page().settingUp()?.name).toBe('V60');
    expect(menu.machineSettings.calls.any()).toBeFalse();
  });

  it('connects a machine beside the list on a wide tablet, and leads on to its page', async () => {
    split.set(true);
    const [v60, espresso] = entries();
    await page().act(v60, PREPARATION_ACTION.CONNECT_DEVICE);
    expect(page().paneKey()).toBe('V60');
    expect(page().connecting()?.name).toBe('V60');
    expect(menu.run.calls.any()).toBeFalse();
    expect(menu.machineSettings.calls.any()).toBeFalse();

    // Another card takes its place.
    page().choose(espresso);
    expect(page().connecting()).toBeUndefined();

    await page().openMachine(v60);
    connectXenia();
    await page().machineConnected(v60, true);
    expect(page().connecting()).toBeUndefined();
    expect(page().settingUp()?.name).toBe('V60');
    expect(menu.machineSettings.calls.any()).toBeFalse();
  });

  it('sets a machine up beside the list on a wide tablet, until it is closed or another card is chosen', async () => {
    split.set(true);
    connectXenia();
    const [v60, espresso] = entries();
    await page().act(v60, PREPARATION_ACTION.EDIT_DEVICE_CONNECTION);
    expect(page().paneKey()).toBe('V60');
    expect(page().settingUp()?.name).toBe('V60');
    expect(menu.run.calls.any()).toBeFalse();

    page().machineClosed();
    expect(page().settingUp()).toBeUndefined();
    await page().openMachine(v60);
    page().choose(espresso);
    expect(page().settingUp()).toBeUndefined();
    expect(menu.machineSettings.calls.any()).toBeFalse();
  });

  it('opens the wizard over everything where there is no column for it', async () => {
    const [v60] = entries();
    await page().openMachine(v60);
    expect(page().connecting()).toBeUndefined();
    expect(menu.machineSettings.calls.allArgs()).toEqual([[v60]]);
  });

  it('says the count anew when the language of the app changes', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      PREPARATION_LIST_STATUS_OTHER: '{{shown}} von {{total}} Zubereitungen',
    });
    translate.setTranslation('en', {
      PREPARATION_LIST_STATUS_OTHER: '{{shown}} of {{total}} methods',
    });
    translate.use('de');
    expect(page().status()).toBe('2 von 4 Zubereitungen');

    translate.use('en');

    expect(page().status()).toBe('2 of 4 methods');
  });

  it('removes a limit by its chip and says which, with the count that shows', () => {
    jasmine.clock().install();
    try {
      page().showArchive();
      fixture.detectChanges();
      jasmine.clock().tick(600);
      announce.calls.reset();

      page().removeChip('show');
      fixture.detectChanges();
      jasmine.clock().tick(600);

      expect(page().narrowed()).toBeFalse();
      expect(announce).toHaveBeenCalledOnceWith(
        'LIST_FILTER_REMOVED',
        'polite',
        'preparation-list-status',
      );
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('finds archived methods under their own head and says the count once typing pauses', () => {
    jasmine.clock().install();
    try {
      page().search('espresso');
      fixture.detectChanges();

      expect(kinds()).toEqual([
        'card:Espresso',
        'archiveHead:archive-head',
        'card:Espresso old',
      ]);
      expect(page().status()).toBe('PREPARATION_LIST_STATUS_OTHER');
      jasmine.clock().tick(599);
      expect(announce).not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(announce).toHaveBeenCalledOnceWith(
        'PREPARATION_LIST_STATUS_OTHER',
        'polite',
        'preparation-list-status',
      );
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('keeps archived methods out where the settings hide them', () => {
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      show_archived_preparations: false,
    });
    page().showArchive();
    expect(kinds()).toEqual(['card:Espresso', 'card:V60']);
  });

  it('applies what the sheet chose and keeps the search', async () => {
    page().search('e');
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
      sort: 'name',
      reversed: false,
      only: [],
      picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
    });

    await page().openFilter();

    const [, , model, start] = open.calls.mostRecent().args;
    expect(start).toEqual({
      sort: 'lastUsed',
      reversed: false,
      only: [],
      picked: [],
    });
    expect(model.only).toEqual([
      { value: 'archive', label: 'PREPARATION_LIST_SHOW_ARCHIVE', count: 2 },
    ]);
    expect(model.result(start)).toBe('PREPARATION_LIST_COUNT_OTHER');
    expect(kinds()).toEqual([
      'card:Espresso',
      'archiveHead:archive-head',
      'card:Espresso old',
    ]);
    expect(settings().preparation_sort.OPEN).toEqual({
      sort_after: PREPARATION_SORT_AFTER.NAME,
      sort_order: PREPARATION_SORT_ORDER.ASCENDING,
    });
    expect(page().filters()).toBe(1);
    expect(page().filterSay()).toContain('LIST_FILTER_SAY_SET_ONE');

    page().resetFilters();
    expect(page().filters()).toBe(0);
    // The sort stays: by name.
    expect(kinds()).toEqual([
      'card:Espresso',
      'card:V60',
      'archiveRow:archive-row',
    ]);
    expect(page().shownState().sort).toBe('name');
  });

  it('starts with the sort stored before and keeps the list when it cannot store a new one', async () => {
    settings.set({
      ...settings(),
      preparation_sort: {
        OPEN: {
          sort_after: PREPARATION_SORT_AFTER.NAME,
          sort_order: PREPARATION_SORT_ORDER.DESCENDING,
        },
        ARCHIVED: settings().preparation_sort.ARCHIVED,
      },
    });
    expect(kinds().slice(0, 2)).toEqual(['card:V60', 'card:Espresso']);

    update.and.resolveTo(false);
    spyOn(FilterSheetComponent, 'open').and.resolveTo({
      sort: 'brews',
      reversed: false,
      only: ['archive'],
      picked: [],
    });
    await page().openFilter();
    expect(page().shownState()).toEqual(
      jasmine.objectContaining({ sort: 'name', show: 'active' }),
    );
    expect(uiAlert.showMessage.calls.count()).toBe(1);
  });

  it('shows the archive once the sheet ticks it, and offers no box where the settings hide it', async () => {
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
      sort: 'lastUsed',
      reversed: false,
      only: ['archive'],
      picked: [],
    });
    await page().openFilter();
    expect(kinds()).toEqual(['card:Espresso old', 'card:Moka']);

    await page().openFilter();
    expect(open.calls.mostRecent().args[3].only).toEqual(['archive']);

    settings.set({ ...settings(), show_archived_preparations: false });
    await page().openFilter();
    expect(open.calls.mostRecent().args[2].only).toEqual([]);
  });

  it('changes nothing when the sheet is closed', async () => {
    spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    await page().openFilter();
    expect(page().filters()).toBe(0);
  });

  it('offers the first method without any, and no search', async () => {
    entries.set([]);
    expect(page().searchable()).toBeFalse();
    expect(page().empty()).toEqual({
      text: 'PREPARATION_LIST_EMPTY',
      note: '',
      button: 'add',
      action: 'ADD_PREPARATION',
      second: '',
      live: false,
    });
    await page().emptyAction();
    expect(helper.addPreparation.calls.count()).toBe(1);
  });

  it('leads to the archive where nothing else is there', () => {
    entries.set([
      preparation('Moka', true, PREPARATION_STYLE_TYPE.PERCOLATION),
    ]);
    expect(kinds()).toEqual([]);
    expect(page().empty()).toEqual(
      jasmine.objectContaining({
        text: 'PREPARATION_LIST_EMPTY',
        button: 'add',
        second: 'GREEN_BEAN_LIST_SHOW_ARCHIVE',
      }),
    );
    page().showArchive();
    expect(kinds()).toEqual(['card:Moka']);
  });

  it('offers a new method where all are archived and the settings hide the archive', async () => {
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      show_archived_preparations: false,
    });
    entries.set([
      preparation('Moka', true, PREPARATION_STYLE_TYPE.PERCOLATION),
    ]);
    expect(page().empty()).toEqual({
      text: 'PREPARATION_LIST_EMPTY',
      note: '',
      button: 'add',
      action: 'ADD_PREPARATION',
      second: '',
      live: false,
    });
    await page().emptyAction();
    expect(helper.addPreparation.calls.count()).toBe(1);
  });

  it('says when nothing is found and takes back the search alone from there', async () => {
    spyOn(FilterSheetComponent, 'open').and.resolveTo({
      sort: 'lastUsed',
      reversed: false,
      only: [],
      picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
    });
    await page().openFilter();
    page().search('nothing');
    expect(page().empty()).toEqual({
      text: 'PREPARATION_LIST_NO_HITS',
      note: '',
      button: 'search',
      action: 'LIST_SEARCH_RESET',
      second: '',
      live: true,
    });
    await page().emptyAction();
    expect(page().query()).toBe('');
    expect(kinds()).toContain('card:Espresso');
    expect(page().filters()).toBe(1);
    expect(toast.showUndoToast.calls.count()).toBe(0);
  });

  describe('resetting the filters where none of them finds a method', () => {
    beforeEach(async () => {
      spyOn(FilterSheetComponent, 'open').and.resolveTo({
        sort: 'lastUsed',
        reversed: false,
        only: [],
        picked: [PREPARATION_STYLE_TYPE.FULL_IMMERSION],
      });
      await page().openFilter();
      expect(page().empty().button).toBe('filters');
    });

    it('offers to undo it', async () => {
      await page().emptyAction();
      expect(page().filters()).toBe(0);
      expect(toast.showUndoToast.calls.allArgs()).toEqual([
        [
          'LIST_FILTER_RESET_UNDO',
          undefined,
          jasmine.objectContaining({ until: jasmine.anything() }),
        ],
      ]);
      expect(toast.announceUndone.calls.count()).toBe(0);
    });

    it('brings them back when it is undone', async () => {
      toast.showUndoToast.and.resolveTo(true);
      await page().emptyAction();
      await fixture.whenStable();
      expect(page().filters()).toBe(1);
      expect(toast.announceUndone.calls.count()).toBe(1);
    });
  });

  it('says in a sentence when the archive holds methods that match', async () => {
    spyOn(FilterSheetComponent, 'open').and.resolveTo({
      sort: 'lastUsed',
      reversed: false,
      only: [],
      picked: [PREPARATION_STYLE_TYPE.PERCOLATION],
    });
    await page().openFilter();

    // No archive row beside the empty list: the sentence says it.
    expect(kinds()).toEqual([]);
    expect(page().empty()).toEqual({
      text: 'PREPARATION_LIST_NONE_SHOWN',
      note: 'PREPARATION_LIST_ARCHIVE_MATCHES_ONE',
      button: 'filters',
      action: 'LIST_FILTER_RESET_ALL',
      second: '',
      live: true,
    });

    settings.set({ ...settings(), show_archived_preparations: false });
    expect(page().empty().note).toBe('');
  });

  it('opens and closes each card on its own', () => {
    page().toggle(entries()[0]);
    page().toggle(entries()[1]);
    expect([...page().open()]).toEqual(['V60', 'Espresso']);
    page().toggle(entries()[0]);
    expect([...page().open()]).toEqual(['Espresso']);
  });

  it('keeps the other cards open once a card has left the list', async () => {
    page().toggle(entries()[0]);
    page().toggle(entries()[1]);
    await page().more(entries()[0]);
    expect([...page().open()]).toEqual(['Espresso']);
  });

  it('opens the sheet of a card and carries out the pick', async () => {
    await page().more(entries()[0]);

    expect(menu.pick.calls.allArgs()).toContain([entries()[0], false]);
    expect(menu.run.calls.allArgs()).toContain([
      entries()[0],
      'ARCHIVE',
      jasmine.any(Function),
    ]);
    expect(page().menuFor()).toBeNull();
  });

  it('leaves out the methods whose deletion can still be undone', () => {
    hidden.set(new Set(['V60']));
    expect(kinds()).toEqual(['card:Espresso', 'archiveRow:archive-row']);
  });

  it('renders the head, the cards and the add button right after the search', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const head = element.querySelector('app-list-head');
    // The search scrolls with the list; the bar with the title stays.
    expect(head.closest('ion-content')).not.toBeNull();
    expect(head.lastElementChild.tagName).toBe('APP-ADD-BUTTON');
    element.querySelector<HTMLElement>('app-add-button button').click();
    expect(helper.addPreparation.calls.count()).toBe(1);
  });

  it('moves the "+" out of every reach while the search is used', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const search = element.querySelector('app-list-head ion-searchbar');
    const add = () => element.querySelector('app-add-button');
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    search.dispatchEvent(new CustomEvent('ionFocus'));
    window.dispatchEvent(new Event('keyboardWillShow'));
    await settle();
    expect(add().classList).toContain('away');
    expect(add().hasAttribute('inert')).toBe(true);

    search.dispatchEvent(new CustomEvent('ionBlur'));
    window.dispatchEvent(new Event('keyboardWillHide'));
    await settle();
    expect(add().classList).not.toContain('away');
    expect(add().hasAttribute('inert')).toBe(false);
  });
  // What the list does today, held before it moves onto the shared equipment
  // list: the status, the focus once a card leaves, the archive row, the sheet
  // and the stored sort, seen from the DOM and the settings.
  describe('as it behaves today', () => {
    const element = () => fixture.nativeElement as HTMLElement;
    const focusedCard = () =>
      document.activeElement
        ?.closest('[data-preparation]')
        ?.getAttribute('data-preparation');
    const cards = () =>
      page()
        .rows()
        .flatMap((row) => (row.kind === 'card' ? [row.key] : []));

    /**
     * The list draws only the rows on screen, which a test has none of: each
     * card shown gets the element a card has, by uuid and with its head.
     */
    function drawCards(): void {
      for (const uuid of cards()) {
        const card = document.createElement('div');
        card.setAttribute('data-preparation', uuid);
        card.appendChild(document.createElement('button')).className = 'head';
        element().appendChild(card);
      }
    }

    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();
    }

    async function render(): Promise<void> {
      document.body.appendChild(element());
      await settle();
    }

    /** The menu archives or deletes: the card leaves, then `gone`. */
    function leaves(): void {
      menu.run.and.callFake((entry, _role, gone) => {
        hidden.update((uuids) => new Set([...uuids, entry.config.uuid]));
        gone();
        return Promise.resolve(true);
      });
    }

    afterEach(() => element().remove());

    describe('the status', () => {
      beforeEach(() => jasmine.clock().install());
      afterEach(() => jasmine.clock().uninstall());

      it('says nothing for the whole list', () => {
        fixture.detectChanges();
        jasmine.clock().tick(1000);
        expect(announce).not.toHaveBeenCalled();
      });

      it('waits anew while typing goes on and says only the last count', () => {
        const translate = TestBed.inject(TranslateService);
        translate.setTranslation('en', {
          PREPARATION_LIST_STATUS_OTHER: '{{shown}} of {{total}} methods',
        });
        translate.use('en');
        page().search('v');
        fixture.detectChanges();
        jasmine.clock().tick(400);
        page().search('xyz');
        fixture.detectChanges();
        jasmine.clock().tick(400);
        expect(announce).not.toHaveBeenCalled();
        jasmine.clock().tick(200);
        expect(announce.calls.allArgs()).toEqual([
          ['0 of 4 methods', 'polite', 'preparation-list-status'],
        ]);
      });

      it('says nothing once the search is cleared before the pause', () => {
        page().search('e');
        fixture.detectChanges();
        jasmine.clock().tick(300);
        page().search('');
        fixture.detectChanges();
        jasmine.clock().tick(1000);
        expect(announce).not.toHaveBeenCalled();
      });

      it('says the count of the archive, too', () => {
        page().showArchive();
        fixture.detectChanges();
        jasmine.clock().tick(600);
        expect(announce).toHaveBeenCalledTimes(1);
      });
    });

    describe('the focus once a card has left', () => {
      beforeEach(() => leaves());

      it('goes to the card after it', async () => {
        entries.set([
          preparation('Chemex'),
          preparation('Espresso', false, PREPARATION_STYLE_TYPE.ESPRESSO),
          preparation('V60'),
        ]);
        await render();
        drawCards();
        expect(cards()).toEqual(['Chemex', 'Espresso', 'V60']);

        await page().more(entries()[1]);
        await settle();

        expect(cards()).toEqual(['Chemex', 'V60']);
        expect(focusedCard()).toBe('V60');
      });

      it('goes to the card before it where it was the last', async () => {
        await render();
        drawCards();

        await page().act(entries()[0], 'DELETE');
        await settle();

        expect(cards()).toEqual(['Espresso']);
        expect(focusedCard()).toBe('Espresso');
      });

      it('goes to the button of the empty list where only archived methods are left', async () => {
        entries.set([
          preparation('V60'),
          preparation('Moka', true, PREPARATION_STYLE_TYPE.PERCOLATION),
        ]);
        await render();
        const focus = spyOn(HTMLElement.prototype, 'focus');

        await page().more(entries()[0]);
        await settle();

        expect(cards()).toEqual([]);
        // A test before may still look for its own focus.
        const target = focus.calls
          .all()
          .map(({ object }) => object as HTMLElement)
          .find((part) => element().contains(part));
        expect(target.matches('app-empty-state ion-button.main')).toBeTrue();
      });

      it('goes to the button of the empty list where no method is left', async () => {
        entries.set([preparation('V60')]);
        await render();
        const focus = spyOn(HTMLElement.prototype, 'focus');

        await page().more(entries()[0]);
        await settle();

        // A test before may still look for its own focus.
        const target = focus.calls
          .all()
          .map(({ object }) => object as HTMLElement)
          .find((part) => element().contains(part));
        expect(target.matches('app-empty-state ion-button.main')).toBeTrue();
      });

      it('moves on from an archived hit of a search among all cards shown', async () => {
        await render();
        page().search('espresso');
        await settle();
        drawCards();

        await page().more(entries()[1]);
        await settle();

        expect(cards()).toEqual(['Espresso old']);
        expect(focusedCard()).toBe('Espresso old');
      });

      it('leaves the method beside the list to the first card on a wide tablet', async () => {
        entries.set([
          preparation('Chemex'),
          preparation('Espresso', false, PREPARATION_STYLE_TYPE.ESPRESSO),
          preparation('V60'),
        ]);
        split.set(true);
        page().choose(entries()[1]);
        expect(page().paneKey()).toBe('Espresso');

        await page().more(entries()[1]);

        expect(page().paneKey()).toBe('Chemex');
      });
    });

    describe('the archive', () => {
      it('shows its row with the count of all archived methods', () => {
        expect(kinds().at(-1)).toBe('archiveRow:archive-row');
        expect(page().archiveTexts()).toEqual({
          row: 'PREPARATION_LIST_ARCHIVE_ROW_OTHER',
          rowSay: 'PREPARATION_LIST_ARCHIVE_ROW_SAY_OTHER',
          head: 'LIST_IN_ARCHIVE_HEAD',
          headSay: 'PREPARATION_LIST_IN_ARCHIVE_SAY_OTHER',
        });
      });

      it('opens with the focus on its first card', async () => {
        await render();

        page().showArchive();
        drawCards();
        await settle();

        expect(cards()).toEqual(['Espresso old', 'Moka']);
        expect(focusedCard()).toBe('Espresso old');
      });

      it('is left by Back with the focus on "Sort and filter"', async () => {
        await render();
        page().showArchive();
        await settle();

        expect(page().mayLeave('/home/profile')).toBeFalse();
        await settle();

        expect(cards()).toEqual(['Espresso', 'V60']);
        expect(document.activeElement?.matches('ion-button.filter')).toBe(true);
      });

      it('shows an empty archive where all methods are current', () => {
        entries.set([preparation('V60')]);
        page().showArchive();
        expect(kinds()).toEqual([]);
        expect(page().empty()).toEqual({
          text: 'PREPARATION_LIST_NO_ARCHIVED',
          note: '',
          button: undefined,
          action: '',
          second: '',
          live: false,
        });
      });

      it('keeps its row beside a style filter that finds current methods', async () => {
        spyOn(FilterSheetComponent, 'open').and.resolveTo({
          sort: 'lastUsed',
          reversed: false,
          only: [],
          picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
        });
        await page().openFilter();

        expect(kinds()).toEqual(['card:Espresso', 'archiveRow:archive-row']);
        expect(page().chips()).toEqual([
          { key: 'style:ESPRESSO', label: 'PREPARATION_STYLE_ESPRESSO' },
        ]);
        expect(page().archiveTexts().row).toBe(
          'PREPARATION_LIST_ARCHIVE_ROW_OTHER',
        );
      });
    });

    describe('the sheet "Sort and filter"', () => {
      it('offers four sorts, their orders and the styles', async () => {
        const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(
          undefined,
        );
        await page().openFilter();
        const model = open.calls.mostRecent().args[2];

        expect(model.sorts).toEqual([
          { value: 'lastUsed', label: 'PREPARATION_LIST_SORT_LASTUSED' },
          { value: 'name', label: 'PREPARATION_LIST_SORT_NAME' },
          { value: 'style', label: 'PREPARATION_LIST_SORT_STYLE' },
          { value: 'brews', label: 'PREPARATION_LIST_SORT_BREWS' },
        ]);
        expect(model.orders('style')).toEqual([
          'PREPARATION_LIST_ORDER_STYLE',
          'PREPARATION_LIST_ORDER_STYLE_BACK',
        ]);
        expect(model.arrange).toBeUndefined();
        expect(model.groups).toEqual([
          {
            title: 'PREPARATION_LIST_STYLES',
            options: [
              {
                value: PREPARATION_STYLE_TYPE.POUR_OVER,
                label: 'PREPARATION_STYLE_POUR_OVER',
              },
              {
                value: PREPARATION_STYLE_TYPE.FULL_IMMERSION,
                label: 'PREPARATION_STYLE_FULL_IMMERSION',
              },
              {
                value: PREPARATION_STYLE_TYPE.ESPRESSO,
                label: 'PREPARATION_STYLE_ESPRESSO',
              },
              {
                value: PREPARATION_STYLE_TYPE.PERCOLATION,
                label: 'PREPARATION_STYLE_PERCOLATION',
              },
            ],
          },
        ]);
        // The count of its button follows the choice, archive and style.
        expect(
          model.result({
            sort: 'lastUsed',
            reversed: false,
            only: ['archive'],
            picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
          }),
        ).toBe('PREPARATION_LIST_COUNT_ONE');
      });

      it('starts from the stored sort, the archive and the styles', async () => {
        settings.set({
          ...settings(),
          preparation_sort: {
            OPEN: {
              sort_after: PREPARATION_SORT_AFTER.TYPE,
              sort_order: PREPARATION_SORT_ORDER.DESCENDING,
            },
            ARCHIVED: settings().preparation_sort.ARCHIVED,
          },
        });
        const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
          sort: 'style',
          reversed: true,
          only: ['archive'],
          picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
        });
        await page().openFilter();
        await page().openFilter();

        expect(open.calls.mostRecent().args[3]).toEqual({
          sort: 'style',
          reversed: true,
          only: ['archive'],
          picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
        });
      });

      it('resets to all current methods used last first, keeping the search', async () => {
        page().search('e');
        const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
          sort: 'brews',
          reversed: true,
          only: ['archive'],
          picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
        });
        await page().openFilter();
        // A chip for the archive and the style, of which only the style is a filter.
        expect(page().filters()).toBe(1);
        expect(page().chips().length).toBe(2);

        open.and.resolveTo({
          sort: 'lastUsed',
          reversed: false,
          only: [],
          picked: [],
        });
        await page().openFilter();

        expect(page().filters()).toBe(0);
        expect(page().chips()).toEqual([]);
        expect(page().query()).toBe('e');
        expect(settings().preparation_sort.OPEN).toEqual({
          sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
          sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
        });
      });

      it('stores each sort for the current methods', async () => {
        const open = spyOn(FilterSheetComponent, 'open');
        const stored = async (sort: string, reversed: boolean) => {
          open.and.resolveTo({ sort, reversed, only: [], picked: [] });
          await page().openFilter();
          return settings().preparation_sort.OPEN;
        };

        expect(await stored('style', false)).toEqual({
          sort_after: PREPARATION_SORT_AFTER.TYPE,
          sort_order: PREPARATION_SORT_ORDER.ASCENDING,
        });
        expect(await stored('brews', true)).toEqual({
          sort_after: PREPARATION_SORT_AFTER.BREWS,
          sort_order: PREPARATION_SORT_ORDER.DESCENDING,
        });
        expect(await stored('lastUsed', true)).toEqual({
          sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
          sort_order: PREPARATION_SORT_ORDER.DESCENDING,
        });
        expect(page().shownState()).toEqual(
          jasmine.objectContaining({ sort: 'lastUsed', reversed: true }),
        );
      });

      it('removes the style filter by its chip, with the focus on "Sort and filter"', async () => {
        spyOn(FilterSheetComponent, 'open').and.resolveTo({
          sort: 'lastUsed',
          reversed: false,
          only: [],
          picked: [PREPARATION_STYLE_TYPE.ESPRESSO],
        });
        await render();
        await page().openFilter();
        await settle();

        page().removeChip('style:ESPRESSO');
        await settle();

        expect(page().narrowed()).toBeFalse();
        expect(cards()).toEqual(['Espresso', 'V60']);
        expect(document.activeElement?.matches('ion-button.filter')).toBe(true);
      });
    });

    describe('a machine connected beside the list', () => {
      beforeEach(() => {
        entries.set(
          ['Move 2', 'V60'].map((name) => ({
            ...preparation(name),
            type: PREPARATION_TYPES.MOVE2,
          })),
        );
        split.set(true);
      });

      it('has ended once the column is gone, and does not begin again with it', async () => {
        await page().openMachine(entries()[1]);
        expect(page().connecting()?.name).toBe('V60');
        split.set(false);
        await settle();
        split.set(true);
        expect(page().connecting()).toBeUndefined();
      });

      it('has ended once a search hides its method', async () => {
        await page().openMachine(entries()[0]);
        page().search('Chemex');
        await settle();
        page().search('');
        expect(page().connecting()).toBeUndefined();
      });

      it('begins anew for another method, so none gets what was found for the one before', async () => {
        await page().openMachine(entries()[0]);
        await settle();
        const wizard = () => element().querySelector('app-machine-wizard');
        const before = wizard();
        expect(before).not.toBeNull();

        await page().openMachine(entries()[1]);
        await settle();
        expect(wizard()).not.toBeNull();
        expect(wizard()).not.toBe(before);
      });

      it('is searched for only while the page is in sight', async () => {
        await page().openMachine(entries()[0]);
        await settle();
        await drainMicrotasks();
        expect(search.observed).toBeTrue();
        page().ionViewWillLeave();
        expect(search.observed).toBeFalse();
        page().ionViewWillEnter();
        await settle();
        await drainMicrotasks();
        expect(search.observed).toBeTrue();
      });
    });

    describe('a method edited beside the list', () => {
      const form = () =>
        fixture.debugElement.query(By.directive(FormStub))
          ?.componentInstance as FormStub | undefined;

      beforeEach(() => {
        entries.set([preparation('Chemex'), preparation('V60')]);
        split.set(true);
        givesUp = true;
        asked = 0;
      });

      it('has its form in the column, and its card is the current one', async () => {
        await render();
        await page().act(entries()[1], 'EDIT');
        await settle();

        expect(menu.run.calls.count()).toBe(0);
        expect(form()?.preparation()?.name).toBe('V60');
        expect(page().paneKey()).toBe('V60');
        // Looking for another one leaves it as it is.
        page().search('Chemex');
        await settle();
        expect(form()?.preparation()?.name).toBe('V60');
      });

      it('stays while its input is not given up', async () => {
        await render();
        await page().act(entries()[1], 'EDIT');
        await settle();
        const before = form();
        givesUp = false;

        await page().choose(entries()[0]);
        await settle();
        expect(asked).toBe(1);
        expect(form()).toBe(before);
        expect(page().paneKey()).toBe('V60');

        // The sheet of another card would change what the column shows.
        menu.pick.and.resolveTo('ARCHIVE');
        await page().more(entries()[0]);
        expect(asked).toBe(2);
        expect(menu.run.calls.count()).toBe(0);
        menu.pick.and.resolveTo('SHOW_BREWS');
        await page().more(entries()[0]);
        expect(asked).toBe(2);
        expect(menu.run.calls.count()).toBe(1);

        expect(await page().mayLeave('/home/profile')).toBeFalse();
        expect(asked).toBe(3);
      });

      it('gives way to another card once its input is given up', async () => {
        await render();
        await page().act(entries()[1], 'EDIT');
        await settle();

        await page().choose(entries()[0]);
        await settle();

        expect(asked).toBe(1);
        expect(form()).toBeUndefined();
        expect(page().paneKey()).toBe('Chemex');
      });

      it('begins anew when it is edited again after its input was given up', async () => {
        await render();
        await page().act(entries()[1], 'EDIT');
        await settle();
        const before = form();
        menu.pick.and.resolveTo('EDIT');

        await page().more(entries()[1]);
        await settle();

        expect(form()?.preparation()?.name).toBe('V60');
        expect(form()).not.toBe(before);
      });

      it('leads back to its details, with the focus on Edit', async () => {
        await render();
        await page().act(entries()[1], 'EDIT');
        await settle();

        form()?.closed.emit(true);
        await settle();

        expect(form()).toBeUndefined();
        expect(page().paneKey()).toBe('V60');
        const onEdit = () =>
          document.activeElement?.matches('app-detail-bar .edit') ?? false;
        // Ionic shows the button a few frames later.
        for (let frame = 0; frame < 30 && !onEdit(); frame++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        expect(onEdit()).toBeTrue();
      });

      it('is copied there, too, marked in the list, and the copy shown once it is added', async () => {
        await render();
        await page().act(entries()[1], 'REPEAT');
        await settle();

        expect(menu.run.calls.count()).toBe(0);
        expect(form()?.copyOf()?.name).toBe('V60');
        expect(form()?.preparation()).toBeUndefined();
        expect(page().paneKey()).toBe('V60');

        entries.update((all) => [...all, preparation('Copy of V60')]);
        form()?.closed.emit(true);
        await settle();
        expect(form()).toBeUndefined();
        expect(page().paneKey()).toBe('Copy of V60');

        // Edited after that, it is no copy.
        await page().act(entries()[1], 'EDIT');
        await settle();
        expect(form()?.copyOf()).toBeUndefined();
        expect(form()?.preparation()?.name).toBe('V60');
      });

      it('shows the method again once its copy was given up', async () => {
        await render();
        await page().act(entries()[1], 'REPEAT');
        await settle();

        form()?.closed.emit(false);
        await settle();

        expect(page().paneKey()).toBe('V60');
      });

      it('stays open, and alone, when the tablet is turned', async () => {
        await render();
        await page().act(entries()[1], 'EDIT');
        await settle();
        const before = form();

        split.set(false);
        await settle();
        expect(form()).toBe(before);
        expect(page().layout()).toBe('detail');

        form()?.closed.emit(false);
        await settle();
        expect(page().layout()).toBe('list');
      });

      it('opens in its dialog where there is no column', async () => {
        split.set(false);
        await page().act(entries()[1], 'EDIT');

        expect(menu.run.calls.count()).toBe(1);
        expect(page().editing()).toBeUndefined();
      });
    });

    describe('leaving the page', () => {
      it('lets go at once with a method beside the list on a wide tablet', () => {
        split.set(true);
        page().choose(entries()[0]);

        expect(page().mayLeave('/home/profile')).toBeTrue();
        expect(page().mayLeave()).toBeTrue();
        expect(page().paneKey()).toBe('V60');
      });

      it('leaves the archive first beside the list, too', () => {
        split.set(true);
        page().showArchive();

        expect(page().mayLeave('/home/profile')).toBeFalse();
        expect(page().narrowed()).toBeFalse();
        expect(page().mayLeave('/home/profile')).toBeTrue();
      });
    });
  });
});
