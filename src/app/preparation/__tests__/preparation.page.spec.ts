// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../services/uiPreparationHelper';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { FilterSheetComponent } from '../../../components/ui/filter-sheet/filter-sheet.component';
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly, toPlainData } from '../../../stores/core/read-only';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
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
      ],
    });
    fixture = TestBed.createComponent(PreparationPage);
  });

  function page(): PreparationPage {
    return fixture.componentInstance;
  }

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

    await page().openMachine(entries()[0]);
    expect(menu.machineSettings.calls.allArgs()).toEqual([[entries()[0]]]);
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

  it('removes a limit by its chip', () => {
    page().showArchive();
    page().removeChip('show');
    expect(page().narrowed()).toBeFalse();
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
      action: 'PREPARATION_LIST_ADD_FIRST',
      main: false,
      live: false,
    });
    await page().emptyAction();
    expect(helper.addPreparation.calls.count()).toBe(1);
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
      action: 'PREPARATION_LIST_ADD_FIRST',
      main: false,
      live: false,
    });
    await page().emptyAction();
    expect(helper.addPreparation.calls.count()).toBe(1);
  });

  it('says when nothing is found and resets the filters from there, with undo', async () => {
    page().search('nothing');
    expect(page().empty()).toEqual({
      text: 'PREPARATION_LIST_NO_HITS',
      note: '',
      action: 'LIST_FILTER_RESET_ALL',
      main: true,
      live: true,
    });
    await page().emptyAction();
    expect(page().query()).toBe('');
    expect(toast.showUndoToast.calls.allArgs()).toEqual([
      [
        'LIST_FILTER_RESET_UNDO',
        undefined,
        jasmine.objectContaining({ until: jasmine.anything() }),
      ],
    ]);
    expect(toast.announceUndone.calls.count()).toBe(0);
  });

  it('brings the search and the filters back when the reset is undone', async () => {
    toast.showUndoToast.and.resolveTo(true);
    page().search('nothing');
    await page().emptyAction();
    await fixture.whenStable();
    expect(page().query()).toBe('nothing');
    expect(toast.announceUndone.calls.count()).toBe(1);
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
      action: 'LIST_FILTER_RESET_ALL',
      main: true,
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
    expect(head.querySelector('h1')).not.toBeNull();
    // Title and search scroll with the list; only the bar stays (V4 2.1).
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
});
