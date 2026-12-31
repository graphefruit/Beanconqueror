import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Settings } from '../../../../classes/settings/settings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { BeanStore } from '../../../../stores/beans/bean.store';
import {
  brewReferences,
  type BrewListRow,
} from '../../../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../../../stores/brews/brew-list.store';
import { GraphStore } from '../../../../stores/graphs/graph.store';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { WaterStore } from '../../../../stores/waters/water.store';
import {
  advance,
  discardPendingTimers,
  withMockClock,
} from '../../../../test-utils/fake-clock';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../../ui/filter-sheet/filter-sheet.component';
import { ReferenceChoiceSheetComponent } from '../reference-choice-sheet.component';

function row(uuid: string, time: number, fields: Partial<BrewListRow> = {}) {
  return {
    key: uuid,
    uuid,
    raw: { brew_time: 29 },
    time,
    bean: 'kiambu',
    mill: '',
    method_of_preparation: 'sanremo',
    method_of_preparation_tools: [],
    water: '',
    pressure_profile: '',
    favourite: false,
    best_brew: false,
    rating: 0,
    hasFlow: true,
    note: '',
    coffeeType: '',
    ...fields,
  } as unknown as BrewListRow;
}

interface Row {
  readonly key: string;
  readonly name: string;
  readonly sub: string;
  readonly said: string;
}

const graph = (uuid: string, name: string, at: number, finished = false) => ({
  name,
  finished,
  config: { uuid, unix_timestamp: at },
});

const BEANS = [
  { name: 'Kiambu AA', roaster: 'The Barn', config: { uuid: 'kiambu' } },
  { name: 'Huila', roaster: 'José', config: { uuid: 'huila' } },
];
const METHODS = [
  {
    name: 'Sanremo',
    config: { uuid: 'sanremo' },
    tools: [{ name: 'Sieve', config: { uuid: 'sieve' } }],
  },
  // As an old backup holds it.
  { name: 'V60', config: { uuid: 'v60' }, tools: null },
];
const MILLS = [
  { name: 'EK 43', config: { uuid: 'ek' } },
  { name: 'Niche', config: { uuid: 'niche' } },
];

describe('ReferenceChoiceSheetComponent', () => {
  let fixture: ComponentFixture<ReferenceChoiceSheetComponent>;
  const graphs = signal<unknown[]>([]);
  let settings: Settings;
  let opened: jasmine.Spy<typeof FilterSheetComponent.open>;
  const segments = signal<{ open: BrewListRow[]; archive: BrewListRow[] }>({
    open: [],
    archive: [],
  });

  beforeEach(() => {
    graphs.set([graph('g1', 'Turbo', 300), graph('g2', 'Old shot', 50, true)]);
    segments.set({
      open: [
        row('b1', 400),
        row('b2', 200, { bean: 'huila', best_brew: true }),
        row('b3', 100, { bean: 'huila', method_of_preparation: 'v60' }),
      ],
      archive: [row('b4', 10)],
    });
    settings = new Settings();
    opened = spyOn(FilterSheetComponent, 'open');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: GraphStore, useValue: { entries: graphs } },
        {
          provide: BrewListStore,
          useValue: {
            segments,
            rows: computed(() => [...segments().open, ...segments().archive]),
            references: signal(brewReferences(BEANS, MILLS, METHODS)),
          },
        },
        { provide: BeanStore, useValue: { entries: signal(BEANS) } },
        { provide: PreparationStore, useValue: { entries: signal(METHODS) } },
        { provide: MillStore, useValue: { entries: signal(MILLS) } },
        {
          provide: WaterStore,
          useValue: {
            entries: signal([{ name: 'Tap', config: { uuid: 'tap' } }]),
          },
        },
        {
          provide: SettingsStore,
          useFactory: () => ({ settings: signal(settings) }),
        },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
      ],
    });
  });

  function open(context = {}) {
    fixture = TestBed.createComponent(ReferenceChoiceSheetComponent);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as {
      top(): Row[];
      suggestions(): Row[];
      all(): Row[];
      hits(): string;
      chips(): { key: string; label: string }[];
      filters(): number;
      query: { set(value: string): void };
      openFilter(): Promise<void>;
      removeChip(key: string): void;
      resetFilters(): void;
      ends(): { first?: string; last?: string };
    };
  }

  /** Opens the sheet "Sort and filter", which closes with `chosen`. */
  async function filter(
    sheet: { openFilter(): Promise<void> },
    chosen?: Partial<FilterState>,
  ): Promise<{ model: FilterSheetModel; state: FilterState }> {
    opened.and.callFake((_modals, _tablet, _model, state) =>
      Promise.resolve(chosen && { ...state, ...chosen }),
    );
    await sheet.openFilter();
    fixture.detectChanges();
    const [, , model, state] = opened.calls.mostRecent().args;
    return { model, state };
  }

  function useEnglish(): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  }

  const keys = (rows: { key: string }[]) => rows.map((one) => one.key);

  it('puts the saved one and "None" on top, the suggestions next and the rest under "All"', () => {
    const sheet = open({
      for: { uuid: 'now', beans: ['kiambu'], methodId: 'sanremo' },
      current: 'graph:g1',
    });

    expect(keys(sheet.top())).toEqual(['graph:g1', 'none']);
    expect(sheet.top()[0].sub).toContain('GRAPH_SAVED');
    expect(keys(sheet.suggestions())).toEqual(['brew:b1', 'brew:b2']);
    expect(sheet.suggestions()[1].sub).toContain('GRAPH_SUGGESTION_BEST');
    expect(keys(sheet.all())).toEqual(['brew:b3']);
  });

  it('goes back to "View" from the large graph, with "‹" named after it', () => {
    open({ viewOnly: true, fromView: true });
    const back = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('app-sheet-head button.back');
    expect(back?.getAttribute('aria-label')).toBe('GRAPH_BACK_TO_VIEW');
    fixture.destroy();

    open({ viewOnly: true });
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('button.back'),
    ).toBeNull();
  });

  it('keeps headings, search and "Filter" out of the groups, their rows in no list of their own', async () => {
    open({
      for: { uuid: 'now', beans: ['kiambu'], methodId: 'sanremo' },
      current: 'graph:g1',
    });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const cards = [
      ...element.querySelectorAll<
        HTMLElement & { componentOnReady?(): Promise<unknown> }
      >('ion-radio-group ion-list'),
    ];
    await Promise.all(cards.map((card) => card.componentOnReady?.()));

    const groups = [...element.querySelectorAll('ion-radio-group')];
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'CHOOSE_REFERENCE_GRAPH',
      'GRAPH_SUGGESTIONS',
      'GRAPH_ALL',
    ]);
    for (const group of groups) {
      expect(
        group.querySelector('h2, ion-searchbar, app-header-button'),
      ).toBeNull();
    }
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.map((card) => card.getAttribute('role'))).toEqual(
      cards.map(() => 'none'),
    );
  });

  it('rounds the group of "All" off at its first and last row', () => {
    const sheet = open();

    expect(sheet.ends()).toEqual({
      first: sheet.all()[0].key,
      last: sheet.all().at(-1)?.key,
    });
  });

  it('names a brew by its beans and says each part of its line with commas', () => {
    const sheet = open();

    const b1 = sheet.all().find((one) => one.key === 'brew:b1');
    expect(b1?.name).toBe('Kiambu AA');
    expect(b1?.sub).toContain(' · 0:29 · Sanremo');
    expect(b1?.said).toContain('Kiambu AA, ');
    expect(b1?.said).not.toContain('·');
  });

  it('counts after the filters are reset what the list then shows', async () => {
    const sheet = open({ current: 'brew:b3' });

    const { model, state } = await filter(sheet, { only: ['archive'] });
    expect(keys(sheet.all())).toContain('brew:b4');
    expect(keys(sheet.all())).toContain('brew:b3');
    expect(keys(sheet.chips())).toEqual(['archive']);
    // The count of the sheet for no filter is the count of the list then.
    const counted = model.result({ ...state, only: [] });

    sheet.resetFilters();
    fixture.detectChanges();
    expect(counted).toBe(sheet.hits());
    expect(keys(sheet.all())).not.toContain('brew:b3');
  });

  it('offers what the brew list filters by, the best brews and the water where the settings have them', async () => {
    settings.best_brew = true;
    settings.show_water_section = true;
    const sheet = open();
    const offered = async () => {
      const { model } = await filter(sheet);
      return {
        boxes: model.only.map((box) => `${box.value} ${box.count}`),
        facets: model.facets?.map((facet) => facet.key),
        range: model.range?.max,
      };
    };

    expect(await offered()).toEqual({
      boxes: ['only 1', 'archive 2', 'favourite 0', 'best_brew 1'],
      facets: [
        'bean',
        'method_of_preparation',
        'mill',
        'method_of_preparation_tools',
        'water',
      ],
      range: 5,
    });

    settings.best_brew = false;
    settings.show_water_section = false;
    const plain = await offered();
    expect(plain.boxes).toEqual(['only 1', 'archive 2', 'favourite 0']);
    expect(plain.facets).not.toContain('water');
  });

  it('filters by grinder, with one count on the button of the sheet, in the line and in the list', async () => {
    useEnglish();
    segments.set({
      open: [
        row('b1', 400, { mill: 'ek' }),
        row('b2', 200, { mill: 'niche' }),
        row('b3', 100, { mill: 'ek' }),
      ],
      archive: [],
    });
    const sheet = open({
      for: { uuid: 'now', beans: ['kiambu'], methodId: 'sanremo' },
    });
    const { model } = await filter(sheet, { facets: { mill: ['ek'] } });
    const { state } = await filter(sheet);

    expect(keys(sheet.all())).toEqual(['brew:b1', 'brew:b3']);
    expect(sheet.hits()).toBe('2 results');
    expect(model.result(state)).toBe('2 results');
    expect(sheet.chips()).toEqual([{ key: 'mill:ek', label: 'EK 43' }]);
    expect(sheet.filters()).toBe(1);
    // Suggestions and "None" make room for what was looked for.
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).not.toContain('Suggestions');
    expect(text).not.toContain('None');
  });

  it('opens the sheet with its one sort ticked', async () => {
    const { model, state } = await filter(open());

    expect(model.sorts.map((sort) => sort.value)).toEqual([state.sort]);
  });

  it('shows a rating between two whole ones as it filters by it', async () => {
    useEnglish();
    settings.brew_rating_steps = 0.5;
    const sheet = open();
    const { model } = await filter(sheet, { range: { lower: 4.5, upper: 5 } });

    expect(model.range?.text({ lower: 4.5, upper: 5 })).toBe('4.5–5');
    expect(sheet.chips().map((chip) => chip.label)).toEqual([
      'Rating from 4.5',
    ]);
  });

  it('counts the boxes with the archive once it is ticked', async () => {
    segments.set({
      open: [row('b1', 400, { favourite: true })],
      archive: [row('b4', 10, { favourite: true })],
    });
    const { model, state } = await filter(open());

    expect(model.counts?.(state).get('favourite')).toBe(1);
    const withArchive = model.counts?.({ ...state, only: ['archive'] });
    expect(withArchive?.get('favourite')).toBe(2);
    expect(withArchive?.get('only')).toBe(2);
    expect(withArchive?.get('archive')).toBe(2);
  });

  it('takes away only the value of a chip, and keeps the order when reset', async () => {
    const sheet = open();
    await filter(sheet, {
      reversed: true,
      only: ['archive', 'favourite'],
      facets: { bean: ['kiambu', 'huila'] },
    });
    expect(keys(sheet.chips())).toEqual([
      'archive',
      'state:favourite',
      'bean:kiambu',
      'bean:huila',
    ]);

    sheet.removeChip('bean:kiambu');
    expect(keys(sheet.chips())).toEqual([
      'archive',
      'state:favourite',
      'bean:huila',
    ]);
    sheet.removeChip('archive');
    expect(keys(sheet.chips())).toEqual(['state:favourite', 'bean:huila']);

    sheet.resetFilters();
    expect(sheet.chips()).toEqual([]);
    expect(keys(sheet.all())).toEqual([
      'brew:b3',
      'brew:b2',
      'graph:g1',
      'brew:b1',
    ]);
  });

  it('says one sentence at most: the archive, then the scale, then the curves', async () => {
    useEnglish();
    segments.set({
      open: [
        row('b1', 400, { rating: 4 }),
        row('b2', 300, { rating: 9, favourite: true }),
      ],
      archive: [row('b4', 10, { rating: 4 })],
    });
    const { model, state } = await filter(open());
    const note = (chosen: Partial<FilterState>) =>
      model.note?.({ ...state, ...chosen });
    const range = { lower: 4, upper: 5 };

    expect(note({})).toBe('2 more in the archive');
    expect(note({ range })).toBe('1 more in the archive');
    expect(note({ range, only: ['archive'] })).toBe(
      '1 brew is outside the rating scale (above 5).',
    );
    expect(note({ only: ['archive', 'favourite'] })).toBe(
      'Curves without a brew are left out.',
    );
    expect(note({ only: ['archive'] })).toBe('');
  });

  it('leads from no hit to those in the archive, with the focus on its chip', async () => {
    useEnglish();
    const sheet = open();
    const element = fixture.nativeElement as HTMLElement;
    segments.set({
      open: [row('b1', 400)],
      archive: [row('b4', 10, { mill: 'ek' })],
    });
    await filter(sheet, { facets: { mill: ['ek'] } });

    const empty = element.querySelector('app-empty-state');
    expect(empty?.textContent).toContain('No curve matches the filters.');
    expect(empty?.textContent).toContain('1 more in the archive');
    const button = empty?.querySelector<HTMLElement>('ion-button');
    expect(button?.textContent.trim()).toBe('Including archive');

    button?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(keys(sheet.all())).toEqual(['brew:b4']);
    expect(element.querySelector('app-empty-state')).toBeNull();
    expect(document.activeElement?.getAttribute('data-key')).toBe('archive');
  });

  it('says nothing is missing while every curve is on top', () => {
    graphs.set([graph('g1', 'Turbo', 300)]);
    segments.set({ open: [], archive: [] });
    open({ current: 'graph:g1' });

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-empty-state'),
    ).toBeNull();
  });

  it('searches only once typing pauses, by roaster and without accents too', () => {
    const sheet = open();
    const field = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLIonSearchbarElement>('ion-searchbar');
    expect(field?.debounce).toBe(300);

    sheet.query.set('jose');
    expect(keys(sheet.all())).toEqual(['brew:b2', 'brew:b3']);
  });

  it(
    'says the filter removed with the count of the list, as every list',
    withMockClock(async () => {
      TestBed.inject(TranslateService).setTranslation('en', {
        GRAPH_ONLY_CURVES: 'Reference curves only',
        GRAPH_HITS_ONE: '1 result',
        GRAPH_HITS_OTHER: '{{count}} results',
        LIST_FILTER_REMOVED: 'Filter {{name}} removed, {{count}}',
      });
      TestBed.inject(TranslateService).use('en');
      const announce = spyOn(TestBed.inject(Announcer), 'announce');
      const sheet = open();
      opened.and.resolveTo({
        sort: 'date',
        reversed: false,
        only: ['only'],
        picked: [],
      });
      await sheet.openFilter();
      fixture.detectChanges();
      expect(keys(sheet.all())).toEqual(['graph:g1']);
      await advance(600);
      announce.calls.reset();

      sheet.removeChip('only');
      fixture.detectChanges();
      await advance(600);

      expect(announce).toHaveBeenCalledOnceWith(
        'Filter Reference curves only removed, 4 results',
        'polite',
        'reference-choice',
      );
      fixture.destroy();
      discardPendingTimers();
    }),
  );

  it('finds by a word, and says when nothing is found', () => {
    const sheet = open();
    sheet.query.set('turbo');
    fixture.detectChanges();
    expect(keys(sheet.all())).toEqual(['graph:g1']);
    expect(sheet.top().length).toBeGreaterThan(0);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.ways .add'),
    ).not.toBeNull();

    sheet.query.set('nothing');
    fixture.detectChanges();
    expect(sheet.hits()).toBe('GRAPH_HITS_NONE');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'GRAPH_CHOICE_NONE',
    );
  });

  it('says what a reference curve is while there is none to choose', () => {
    graphs.set([]);
    segments.set({ open: [], archive: [] });
    open();

    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('GRAPH_CHOICE_EMPTY');
    expect(text).not.toContain('GRAPH_ALL');
  });

  it('opens as a tall sheet and resolves the curve chosen with its name', async () => {
    let answer: { data?: unknown; role?: string } = {
      data: { key: 'graph:g1', name: 'Turbo' },
      role: 'choose',
    };
    const title = document.createElement('h1');
    title.tabIndex = -1;
    document.body.appendChild(title);
    const create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        querySelector: (selector: string) => (selector === 'h1' ? title : null),
        onWillDismiss: () => Promise.resolve(answer),
      }),
    );
    const modals = { create } as unknown as ModalController;

    expect(
      await ReferenceChoiceSheetComponent.open(modals, false, {
        viewOnly: true,
      }),
    ).toEqual({ role: 'chosen', key: 'graph:g1', name: 'Turbo' });
    // Opened, a screen reader starts at its title, not on the dialog.
    expect(document.activeElement).toBe(title);
    title.remove();
    expect(create.calls.mostRecent().args[0].cssClass).toContain(
      'bq-sheet--tall',
    );

    answer = { role: 'add' };
    expect(await ReferenceChoiceSheetComponent.open(modals, false, {})).toEqual(
      { role: 'add' },
    );
    answer = { role: 'back' };
    expect(await ReferenceChoiceSheetComponent.open(modals, false, {})).toEqual(
      { role: 'back' },
    );
    answer = { role: 'cancel' };
    expect(
      await ReferenceChoiceSheetComponent.open(modals, false, {}),
    ).toBeUndefined();
  });
});
