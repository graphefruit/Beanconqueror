import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Observable, Subject } from 'rxjs';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { FilterSheetComponent } from '../../../components/ui/filter-sheet/filter-sheet.component';
import { VirtualListComponent } from '../../../components/virtual-list/virtual-list.component';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../enums/brews/brewSortOrder';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UIToast } from '../../../services/uiToast';
import { UIVesselStorage } from '../../../services/uiVesselStorage';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { FakeStoreSource } from '../../../stores/core/__tests__/fake-store-source';
import { toPlainData } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanPickRowsComponent } from '../../beans/bean-pick-rows/bean-pick-rows.component';
import { BrewCardRowComponent } from '../brew-card-row/brew-card-row.component';
import { BrewCardComponent } from '../brew-card/brew-card.component';
import { BrewMenu } from '../brew-menu';
import { BrewPage } from '../brew.page';

@Component({
  selector: 'app-brew-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class BrewCardStubComponent {
  readonly brew = input<Brew>();
  readonly expanded = input(false);
  readonly menuOpen = input(false);
  readonly level = input('standard');
}

/** The stored brews, with the uuid in the event as the storage sends it. */
class FakeBrews {
  public entries: unknown[] = [];
  public listeners = 0;
  private readonly events = new Subject<{ type: string; uuid?: string }>();

  public getRawEntries(): readonly unknown[] {
    return this.entries;
  }

  public attachOnEvent() {
    return new Observable<{ type: string; uuid?: string }>((subscriber) => {
      this.listeners++;
      const subscription = this.events.subscribe(subscriber);
      return () => {
        this.listeners--;
        subscription.unsubscribe();
      };
    });
  }

  public storageReady(): Promise<unknown> {
    return Promise.resolve();
  }

  public isRead(): boolean {
    return true;
  }

  public change(entries: unknown[], uuid?: string): void {
    this.entries = entries;
    this.events.next({ type: 'UPDATE', uuid });
  }
}

function storedBrew(uuid: string, at: number, bean = 'bean') {
  return {
    bean,
    mill: 'mill',
    method_of_preparation: 'prep',
    config: { uuid, unix_timestamp: at },
  };
}

describe('BrewPage', () => {
  let brews: FakeBrews;
  let settings: WritableSignal<ISettings>;
  let saved: boolean;
  let addBrew: jasmine.Spy;
  let toast: jasmine.SpyObj<UIToast>;
  let menu: jasmine.SpyObj<BrewMenu>;
  let waters: FakeStoreSource;
  let vessels: FakeStoreSource;
  let mills: FakeStoreSource;

  beforeEach(async () => {
    brews = new FakeBrews();
    const beans = new FakeStoreSource();
    mills = new FakeStoreSource();
    const preparations = new FakeStoreSource();
    waters = new FakeStoreSource();
    vessels = new FakeStoreSource();
    settings = signal(toPlainData(new Settings()) as ISettings);
    saved = true;
    addBrew = jasmine.createSpy('addBrew').and.resolveTo();
    toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    menu = jasmine.createSpyObj<BrewMenu>('BrewMenu', ['pick', 'run']);
    menu.pick.and.resolveTo(BREW_ACTION.CUPPING);
    menu.run.and.resolveTo();
    TestBed.overrideComponent(BrewCardRowComponent, {
      remove: { imports: [BrewCardComponent] },
      add: { imports: [BrewCardStubComponent] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIMillStorage, useValue: mills },
        { provide: UIPreparationStorage, useValue: preparations },
        { provide: UIWaterStorage, useValue: waters },
        { provide: UIVesselStorage, useValue: vessels },
        {
          provide: SettingsStore,
          useValue: {
            settings,
            update: (change: (draft: ISettings) => void) => {
              if (!saved) {
                return Promise.resolve(false);
              }
              const draft = toPlainData(settings());
              change(draft);
              settings.set(draft);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UIBrewHelper,
          useValue: { addBrew, longPressAddBrew: addBrew },
        },
        { provide: UIToast, useValue: toast },
        {
          provide: UIAlert,
          useValue: { showMessage: jasmine.createSpy().and.resolveTo() },
        },
        { provide: BrewMenu, useValue: menu },
        { provide: ModalController, useValue: {} },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split: signal(false) },
        },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
        { provide: Announcer, useValue: { announce: jasmine.createSpy() } },
      ],
    });
    await beans.load([
      { name: 'Open', config: { uuid: 'bean' }, finished: false },
      { name: 'Done', config: { uuid: 'done' }, finished: true },
    ]);
    await mills.load([{ name: 'Mill', config: { uuid: 'mill' } }]);
    await preparations.load([
      { name: 'V60', config: { uuid: 'prep' }, tools: [] },
    ]);
    await waters.load([{ name: 'Tap', config: { uuid: 'water' } }]);
    await vessels.load([{ name: 'Carafe', config: { uuid: 'vessel' } }]);
  });

  function useLanguage(language: 'en' | 'de'): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, language === 'en' ? en : de);
    translate.use(language);
  }

  function page(): BrewPage {
    return TestBed.createComponent(BrewPage).componentInstance;
  }

  function render() {
    const fixture = TestBed.createComponent(BrewPage);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  /** The cards and rows of the list, by their keys. */
  const keys = (shown: BrewPage) => shown.rows().map((row) => row.key);

  function setFilter(values: Partial<ISettings['brew_filter']['OPEN']>): void {
    const filter = { ...settings().brew_filter.OPEN, ...values };
    settings.set({
      ...settings(),
      brew_filter: { ...settings().brew_filter, OPEN: filter },
    });
  }

  it('lists the current brews newest first, the archive as its last row, and follows the store', () => {
    const shown = page();
    brews.change([
      storedBrew('a', 1),
      storedBrew('b', 2, 'done'),
      storedBrew('c', 3),
    ]);

    expect(keys(shown)).toEqual(['c', 'a', 'archive-row']);
    brews.change([storedBrew('a', 1), storedBrew('d', 4)]);
    expect(keys(shown)).toEqual(['d', 'a']);

    // Where the settings hide the archive, it neither shows nor counts.
    brews.change([storedBrew('a', 1), storedBrew('b', 2, 'done')]);
    settings.set({ ...settings(), show_archived_brews: false });
    expect(keys(shown)).toEqual(['a']);
  });

  it('heads the days and months of a list sorted by date, the cards then with their time only', () => {
    const shown = page();
    const day = 86_400;
    // 14 and 13 December 2026 and 30 November 2026, at noon UTC.
    const dec14 = Date.UTC(2026, 11, 14, 12) / 1000;
    brews.change([
      storedBrew('a', dec14),
      storedBrew('b', dec14 - 3600),
      storedBrew('c', dec14 - day),
      storedBrew('d', dec14 - 14 * day),
    ]);
    const rows = shown.rows();
    // The heads stand in the first card of each day: one row per brew.
    expect(keys(shown)).toEqual(['a', 'b', 'c', 'd']);
    expect(
      rows.map((row) =>
        row.kind === 'card'
          ? [row.timeOnly, row.heads?.count, !!row.heads?.month]
          : [],
      ),
    ).toEqual([
      [true, 2, true],
      [true, undefined, false],
      [true, 1, false],
      [true, 1, true],
    ]);

    settings.set({
      ...settings(),
      brew_sort: {
        ...settings().brew_sort,
        OPEN: {
          sort_after: BREW_SORT_AFTER.RATING,
          sort_order: BREW_SORT_ORDER.DESCENDING,
        },
      },
    });
    expect(
      shown.rows().every((row) => row.kind === 'card' && !row.heads),
    ).toBeTrue();
  });

  it('adds the archive below the open brews, each under its head, each a chip', () => {
    useLanguage('en');
    const shown = page();
    brews.change([storedBrew('a', 1), storedBrew('b', 2, 'done')]);

    shown.showArchive();

    expect(keys(shown)).toEqual(['a', 'b']);
    expect(
      shown.rows().map((row) => row.kind === 'card' && row.head?.state),
    ).toEqual(['open', 'archive']);
    expect(shown.stateHeads().archive).toEqual({
      label: 'Archived',
      say: 'Archived, 1 brew',
    });
    expect(shown.chips()).toEqual([
      { key: 'state:open', label: 'Open' },
      { key: 'state:archive', label: 'Archived' },
    ]);
    expect(shown.status()).toBe('2 of 2 brews');
  });

  it('searches all brews and lists the archived hits under the head of the archive', () => {
    useLanguage('en');
    const shown = page();
    brews.change([
      { ...storedBrew('a', 1), note: 'Juicy' },
      storedBrew('b', 2),
      { ...storedBrew('c', 3, 'done'), note: 'juicy too' },
    ]);

    shown.search('JUICY');

    expect(keys(shown)).toEqual(['a', 'c']);
    expect(
      shown.rows().map((row) => row.kind === 'card' && row.head?.state),
    ).toEqual(['open', 'archive']);
    expect(shown.narrowed()).toBeTrue();
    expect(shown.chips()).toEqual([]);
    expect(shown.status()).toBe('2 of 3 brews');
  });

  it('shows the rows built before the search once it is cleared, and a brew edited meanwhile', () => {
    useLanguage('en');
    const shown = page();
    const juicy = { ...storedBrew('a', 1), note: 'Juicy' };
    brews.change([juicy, storedBrew('b', 2), storedBrew('c', 3, 'done')]);
    const before = shown.rows();

    shown.search('juicy');
    expect(keys(shown)).toEqual(['a']);
    shown.search('  ');
    // Not built again for all brews: the same rows as before.
    expect(shown.rows()).toBe(before);
    expect(shown.status()).toBe('2 of 3 brews');

    shown.search('juicy');
    brews.change([
      { ...juicy, note: 'flat' },
      { ...storedBrew('b', 2), note: 'juicy now' },
      storedBrew('c', 3, 'done'),
    ]);
    expect(keys(shown)).toEqual(['b']);
    shown.search('');
    expect(keys(shown)).toEqual(['b', 'a', 'archive-row']);
    expect(shown.rows()).not.toBe(before);
  });

  it('suggests the bean the search names and sets it as a filter', async () => {
    useLanguage('de');
    const shown = page();
    brews.change([storedBrew('a', 1), storedBrew('b', 2)]);

    shown.search('op');
    expect(shown.suggestions()).toEqual([
      {
        key: '0',
        field: 'Bohnensorte',
        before: '',
        match: 'Op',
        after: 'en',
        count: '2',
      },
    ]);

    await shown.suggest('0');

    expect(settings().brew_filter.OPEN.bean).toEqual(['bean']);
    expect(shown.query()).toBe('');
    expect(shown.chips()).toEqual([{ key: 'bean:bean', label: 'Open' }]);
    expect(shown.suggestions()).toEqual([]);
  });

  it('names the field of a suggestion anew when the language of the app changes', () => {
    useLanguage('de');
    const shown = page();
    brews.change([storedBrew('a', 1), storedBrew('b', 2)]);
    shown.search('op');
    expect(shown.suggestions()[0].field).toBe('Bohnensorte');

    useLanguage('en');

    expect(shown.suggestions()[0].field).toBe('Bean Type');
  });

  it('suggests and offers entries older versions stored with names as number or null', async () => {
    const source = (token: unknown) =>
      TestBed.inject(
        token as typeof UIBeanStorage,
      ) as unknown as FakeStoreSource;
    await source(UIBeanStorage).load([
      { name: 1910, config: { uuid: 'bean' } },
      { name: null, config: { uuid: 'nameless' } },
    ]);
    await source(UIMillStorage).load([
      { name: 1905, config: { uuid: 'mill' } },
    ]);
    await source(UIPreparationStorage).load([
      { name: null, config: { uuid: 'prep' }, tools: [] },
    ]);
    const shown = page();
    brews.change([storedBrew('a', 1), storedBrew('b', 2, 'nameless')]);

    shown.search('19');
    expect(shown.suggestions().map((one) => one.match)).toEqual(['19', '19']);

    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    await shown.openFilter();
    const [, , model] = open.calls.mostRecent().args;
    const labels = (key: string) =>
      model.facets
        ?.find((facet) => facet.key === key)
        ?.options.map((option) => option.label);
    expect(labels('bean')).toEqual(['', '1910']);
    expect(labels('mill')).toEqual(['1905']);
    expect(labels('method_of_preparation')).toEqual(['']);
  });

  it('keeps what the sheet chose: filter and sort stored, the archive for this visit', async () => {
    await (
      TestBed.inject(UIPreparationStorage) as unknown as FakeStoreSource
    ).load([
      {
        name: 'V60',
        config: { uuid: 'prep' },
        tools: [{ name: 'Paper', config: { uuid: 'tool' } }],
      },
    ]);
    const shown = page();
    brews.change([storedBrew('a', 1), storedBrew('b', 2, 'done')]);
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
      sort: BREW_SORT_AFTER.BEAN_NAME,
      reversed: false,
      only: ['favourite'],
      picked: [],
      facets: { mill: ['mill'] },
      show: ['archive', 'open'],
      range: { lower: 2, upper: 5 },
    });

    await shown.openFilter();

    const [, tablet, model, state] = open.calls.mostRecent().args;
    expect(tablet).toBeFalse();
    expect(state.sort).toBe(BREW_SORT_AFTER.BREW_DATE);
    // Best brews only where the settings mark them.
    expect(model.only.map((one) => one.value)).toEqual([
      'favourite',
      'chart_data',
    ]);
    // Open and archived, together as ticked, at least one.
    expect(model.show).toEqual({
      options: [
        jasmine.objectContaining({ value: 'open', count: 1 }),
        jasmine.objectContaining({ value: 'archive', count: 1 }),
      ],
      start: ['open'],
    });
    expect(state.show).toEqual(['open']);
    // The grinder before the accessories, as on the brew.
    expect(model.facets?.map((facet) => facet.key)).toEqual([
      'bean',
      'method_of_preparation',
      'mill',
      'method_of_preparation_tools',
    ]);
    expect(model.range).toEqual(
      jasmine.objectContaining({ min: 0, max: 5, step: 1 }),
    );
    expect(model.range?.text({ lower: 2, upper: 5 })).toBe('2–5');
    expect(settings().brew_sort.OPEN).toEqual({
      sort_after: BREW_SORT_AFTER.BEAN_NAME,
      sort_order: BREW_SORT_ORDER.ASCENDING,
    });
    expect(settings().brew_filter.OPEN.favourite).toBeTrue();
    expect(settings().brew_filter.OPEN.mill).toEqual(['mill']);
    expect(settings().brew_filter.OPEN.rating).toEqual({ lower: 2, upper: 5 });
    // Favourites, mill, rating and both states.
    expect(shown.filters()).toBe(5);
    expect(shown.chips().map((chip) => chip.key)).toContain('state:archive');

    open.and.resolveTo(undefined);
    await shown.openFilter();
    expect(settings().brew_filter.OPEN.favourite).toBeTrue();
  });

  it('offers every bean as cards on a page of the sheet, and archived entries under their head', async () => {
    const shown = page();
    await mills.load([
      { name: 'Mill', config: { uuid: 'mill' } },
      { name: 'Old mill', config: { uuid: 'old' }, finished: true },
    ]);
    brews.change([storedBrew('a', 1)]);
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    await shown.openFilter();
    const [, , model] = open.calls.mostRecent().args;
    const options = (key: string) =>
      model.facets
        ?.find((facet) => facet.key === key)
        ?.options.map((option) => `${option.value} ${!!option.archived}`);
    expect(options('bean')).toEqual(['done true', 'bean false']);
    expect(options('mill')).toEqual(['mill false', 'old true']);
    const rows = (key: string) =>
      model.facets?.find((facet) => facet.key === key)?.rows;
    expect(rows('bean')).toBe(BeanPickRowsComponent);
    expect(rows('mill')).toBeUndefined();

    // The other properties choose in a sheet of their own.
    const dismissed = { data: { chosen: ['old'] }, role: 'choose' };
    Object.assign(TestBed.inject(ModalController), {
      create: () =>
        Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve(dismissed),
          onDidDismiss: () => Promise.resolve(dismissed),
        }),
    });
    const mill = model.facets?.find((facet) => facet.key === 'mill');
    expect(await model.openFacet?.(mill, [])).toEqual(['old']);
  });

  it('offers the water only while its section is on, and the accessories with their method', async () => {
    useLanguage('en');
    await (
      TestBed.inject(UIPreparationStorage) as unknown as FakeStoreSource
    ).load([
      {
        name: 'V60',
        config: { uuid: 'prep' },
        tools: [{ name: 'Sieve', config: { uuid: 'sieve' } }],
      },
    ]);
    const shown = page();
    brews.change([storedBrew('a', 1)]);
    setFilter({
      method_of_preparation: ['prep'],
      method_of_preparation_tools: ['sieve', 'gone'],
    });
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    const offered = async () => {
      await shown.openFilter();
      const [, , model] = open.calls.mostRecent().args;
      return model.facets?.map((facet) => [
        facet.title,
        facet.options.map((option) => option.label),
      ]);
    };
    const others = [
      ['Bean Type', ['Done', 'Open']],
      ['Preparation', ['V60']],
      ['Grinder', ['Mill']],
      ['Accessories', ['Sieve · V60']],
    ];

    settings.set({ ...settings(), show_water_section: false });
    expect(await offered()).toEqual(others);
    settings.set({ ...settings(), show_water_section: true });
    expect(await offered()).toEqual([...others, ['Water', ['Tap']]]);

    expect(shown.chips().map((chip) => chip.label)).toEqual([
      'V60',
      'Sieve · V60',
      'Accessories',
    ]);
  });

  it('counts in the sheet what its choice would show', async () => {
    useLanguage('en');
    const shown = page();
    brews.change([
      { ...storedBrew('a', 1), favourite: true },
      storedBrew('b', 2),
      { ...storedBrew('c', 3, 'done'), favourite: true },
    ]);
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    await shown.openFilter();
    const [, , model, state] = open.calls.mostRecent().args;
    const both = { ...state, show: ['open', 'archive'] };

    expect(model.result(state)).toBe('2 brews');
    expect(model.result({ ...state, only: ['favourite'] })).toBe('1 brew');
    expect(model.result(both)).toBe('3 brews');
    // The favourites counted within the states ticked.
    expect(model.counts?.(state).get('favourite')).toBe(1);
    expect(model.counts?.(both).get('favourite')).toBe(2);
  });

  it('keeps brews rated above the scale visible and notes them when rating is narrowed', async () => {
    useLanguage('en');
    const shown = page();
    brews.change([
      { ...storedBrew('a', 1), rating: 4 },
      { ...storedBrew('b', 2), rating: 8 },
      { ...storedBrew('c', 3), rating: 10 },
    ]);

    // Full scale (0-5): brews rated above 5 are not hidden.
    expect(shown.rows().length).toBe(3);

    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    await shown.openFilter();
    const [, , model, state] = open.calls.mostRecent().args;

    // On the full scale, no note is shown.
    expect(model.note?.(state)).toBe('');
    expect(model.result(state)).toBe('3 brews');

    // Narrowing the rating range hides brews above the scale and notes how many.
    const narrowed = { ...state, range: { lower: 2, upper: 5 } };
    expect(model.result(narrowed)).toBe('1 brew');
    expect(model.note?.(narrowed)).toBe(
      '2 brews are outside the rating scale (above 5).',
    );
  });

  it('resets the filters with undo', async () => {
    const shown = page();
    brews.change([storedBrew('a', 1)]);
    setFilter({ favourite: true });
    toast.showUndoToast.and.resolveTo(true);

    await shown.resetFilters();

    expect(toast.showUndoToast.calls.count()).toBe(1);
    expect(settings().brew_filter.OPEN.favourite).toBeTrue();
    expect(toast.announceUndone.calls.count()).toBe(1);

    toast.showUndoToast.and.resolveTo(false);
    await shown.resetFilters();
    expect(settings().brew_filter.OPEN).toEqual(
      new Settings().GET_BREW_FILTER(),
    );
  });

  it('gives each value a chip in words, the name of its property where the entry is gone', () => {
    useLanguage('de');
    const shown = page();
    brews.change([storedBrew('a', 1)]);
    setFilter({
      favourite: true,
      bean: ['bean', 'gone'],
      mill: ['mill'],
      profiles: ['Blooming'],
      rating: { lower: 3, upper: 5 },
    });

    expect(shown.chips().map((chip) => chip.label)).toEqual([
      'Nur Favoriten',
      'Open',
      'Bohnensorte',
      'Mill',
      'Blooming',
      'Bewertung ab 3',
    ]);
    expect(shown.filters()).toBe(6);
  });

  it('removes only the value of a chip', async () => {
    const shown = page();
    brews.change([storedBrew('a', 1)]);
    setFilter({ bean: ['bean', 'done'], favourite: true });

    await shown.removeChip('bean:bean');
    expect(settings().brew_filter.OPEN.bean).toEqual(['done']);
    expect(settings().brew_filter.OPEN.favourite).toBeTrue();

    shown.showArchive();
    await shown.removeChip('state:archive');
    expect(shown.chips().map((chip) => chip.key)).toEqual([
      'state:favourite',
      'bean:done',
    ]);

    saved = false;
    await shown.removeChip('state:favourite');
    expect(settings().brew_filter.OPEN.favourite).toBeTrue();
  });

  it('keeps the filter where it cannot be stored', async () => {
    const shown = page();
    brews.change([storedBrew('a', 1)]);
    setFilter({ favourite: true });
    saved = false;

    await shown.resetFilters();

    expect(settings().brew_filter.OPEN.favourite).toBeTrue();
    expect(toast.showUndoToast.calls.count()).toBe(0);
  });

  it('offers the first brew in an empty list and a reset where filters leave none', async () => {
    useLanguage('en');
    const shown = page();
    expect(shown.empty()).toEqual(
      jasmine.objectContaining({
        text: 'No brews added yet',
        action: 'Add the first brew',
      }),
    );
    await shown.emptyAction();
    expect(addBrew).toHaveBeenCalled();

    brews.change([storedBrew('a', 1), storedBrew('b', 2, 'done')]);
    setFilter({ bean: ['done'] });
    expect(shown.empty()).toEqual(
      jasmine.objectContaining({
        text: 'No brew matches the filters.',
        note: '1 matching brew is in the archive.',
        action: 'Reset filters',
        main: true,
      }),
    );
  });

  it('opens one card at a time and runs its actions and its sheet', async () => {
    const shown = page();
    const brew = new Brew();

    shown.cards.toggle('a');
    expect(shown.cards.open()).toBe('a');
    shown.cards.toggle('b');
    expect(shown.cards.open()).toBe('b');
    shown.cards.toggle('b');
    expect(shown.cards.open()).toBeNull();

    await shown.cards.act(brew, BREW_ACTION.TOGGLE_FAVOURITE);
    expect(menu.run.calls.mostRecent().args).toEqual([
      brew,
      BREW_ACTION.TOGGLE_FAVOURITE,
    ]);

    const picked = shown.cards.more(brew, 'a');
    expect(shown.cards.menuFor()).toBe('a');
    await picked;
    expect(shown.cards.menuFor()).toBeNull();
    expect(menu.run.calls.mostRecent().args).toEqual([
      brew,
      BREW_ACTION.CUPPING,
    ]);

    menu.run.calls.reset();
    menu.pick.and.resolveTo(undefined);
    await shown.cards.more(brew, 'a');
    expect(menu.run.calls.count()).toBe(0);
  });

  it('brings a changed brew on the screen', () => {
    brews.change([storedBrew('a', 1), storedBrew('b', 2)]);
    const scrollToKey = spyOn(VirtualListComponent.prototype, 'scrollToKey');
    render();

    brews.change([storedBrew('a', 1), storedBrew('b', 3)], 'b');
    expect(scrollToKey).toHaveBeenCalledOnceWith('b');

    scrollToKey.calls.reset();
    brews.change([storedBrew('a', 1)], 'gone');
    expect(scrollToKey).not.toHaveBeenCalled();
  });

  // A new value builds the brews of the cards shown again (BrewOfRowPipe).
  it('tells the cards when settings or names they show change', () => {
    const shown = page();
    const first = shown.cards.shownWith();
    expect(shown.cards.shownWith()).toBe(first);

    const visible = settings().visible_list_view_parameters;
    settings.set({
      ...settings(),
      visible_list_view_parameters: { ...visible, mill: !visible.mill },
    });
    const second = shown.cards.shownWith();
    expect(second).not.toBe(first);

    waters.change([{ name: 'Spring', config: { uuid: 'water' } }]);
    expect(shown.cards.shownWith()).not.toBe(second);
    const third = shown.cards.shownWith();

    // A vessel edited elsewhere shows at once on every card.
    vessels.change([{ name: 'Jug', config: { uuid: 'vessel' } }]);
    expect(shown.cards.shownWith()).not.toBe(third);
  });

  it('stops listening when the page is destroyed', () => {
    const fixture = TestBed.createComponent(BrewPage);
    const listening = brews.listeners;

    fixture.destroy();

    expect(brews.listeners).toBe(listening - 1);
  });

  it('adds a brew, and with a preset on a long press', async () => {
    const shown = page();
    const event = new Event('long-press', { cancelable: true });

    await shown.add();
    await shown.longPressAdd(event);

    expect(addBrew).toHaveBeenCalledTimes(2);
    expect(event.defaultPrevented).toBeTrue();
  });

  describe('the button "View"', () => {
    afterEach(() => localStorage.removeItem('CARD_LEVEL_BREWS'));

    it('names the view and the values of the template in each one, and keeps the chosen view', async () => {
      useLanguage('de');
      let props: Record<string, unknown> = {};
      Object.assign(TestBed.inject(ModalController), {
        create: (options: { componentProps: Record<string, unknown> }) => {
          props = options.componentProps;
          return Promise.resolve({
            present: () => Promise.resolve(),
            onWillDismiss: () =>
              Promise.resolve({ data: 'compact', role: 'choose' }),
          });
        },
      });
      brews.change([storedBrew('a', 1)]);
      const measure = spyOn(VirtualListComponent.prototype, 'measure');
      const { fixture, element } = render();
      await fixture.whenStable();
      fixture.detectChanges();
      // The first view is measured as the list renders: no jump on opening.
      expect(measure).not.toHaveBeenCalled();
      const button = element.querySelector('ion-button.card-level');
      expect(button?.getAttribute('aria-label')).toBe('Ansicht: Standard');

      (button as HTMLElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      const hints = (props.options as { hint: string }[]).map(
        (option) => option.hint,
      );
      expect(hints[0]).toBe('Kopf und Dosis, Wassermenge');
      // The ratio stands beside dose and quantity and takes no place.
      expect(hints[1]).toBe('8 Werte: Bewertung, Dosis, Wassermenge …');
      const shown = fixture.componentInstance;
      expect(shown.cardLevel.level()).toBe('compact');
      // The cards are lower: the list measures them anew.
      expect(measure).toHaveBeenCalled();
      const [first] = shown.rows();
      // A card of compact with the heads of its day and month above it.
      expect(shown.cards.estimate()(first)).toBe(100 + 43);
      expect(
        shown.cards.estimate()({
          kind: 'archiveRow',
          key: 'archive-row',
          count: 1,
        }),
      ).toBe(56);
      expect(shown.cardLevel.label()).toBe('Ansicht: Kompakt');
    });

    it('leads to the page of the views from "Edit views"', async () => {
      Object.assign(TestBed.inject(ModalController), {
        create: () =>
          Promise.resolve({
            present: () => Promise.resolve(),
            onWillDismiss: () => Promise.resolve({ role: 'link' }),
          }),
      });
      const navigate = spyOn(
        TestBed.inject(Router),
        'navigateByUrl',
      ).and.resolveTo(true);
      const { fixture, element } = render();
      element.querySelector<HTMLElement>('ion-button.card-level').click();
      await fixture.whenStable();

      expect(navigate).toHaveBeenCalledOnceWith('/home/brews/card-views');
    });
  });

  it('searches only once typing pauses, not on every keystroke', async () => {
    brews.change([storedBrew('a', 1)]);
    const { fixture, element } = render();
    await fixture.whenStable();
    fixture.detectChanges();

    const field = element.querySelector<HTMLElement & { debounce?: number }>(
      'app-list-head ion-searchbar',
    );
    expect(field?.debounce).toBeGreaterThanOrEqual(250);
  });

  it('counts the suggestions as the search gets the focus, before the first letter', async () => {
    brews.change([storedBrew('a', 1)]);
    const { fixture, element } = render();
    await fixture.whenStable();
    fixture.detectChanges();
    // The labels are folded only while the suggestions are counted.
    const fold = spyOn(String.prototype, 'toLocaleLowerCase').and.callThrough();

    element
      .querySelector('app-list-head ion-searchbar')
      ?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    expect(fold).toHaveBeenCalled();
  });

  it('names its head, its search and its filter button with the sort', async () => {
    useLanguage('de');
    brews.change([storedBrew('a', 1)]);
    const { fixture, element } = render();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Brühungen');
    // In the bar; Ionic moves the name from the host into its button.
    const filter = element.querySelector('ion-header ion-button.filter');
    expect(
      filter?.shadowRoot?.querySelector('button')?.getAttribute('aria-label') ??
        filter?.getAttribute('aria-label'),
    ).toBe('Sortieren und filtern, sortiert nach Neueste zuerst');
    expect(
      element
        .querySelector('app-add-button button')
        ?.getAttribute('aria-label'),
    ).toBe('Neue Brühung');
  });
});
