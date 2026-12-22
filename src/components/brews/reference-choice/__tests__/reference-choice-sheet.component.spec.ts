import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Settings } from '../../../../classes/settings/settings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { BeanStore } from '../../../../stores/beans/bean.store';
import type { BrewListRow } from '../../../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../../../stores/brews/brew-list.store';
import { GraphStore } from '../../../../stores/graphs/graph.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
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
    method_of_preparation: 'sanremo',
    best_brew: false,
    rating: 0,
    hasFlow: true,
    note: '',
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

describe('ReferenceChoiceSheetComponent', () => {
  let fixture: ComponentFixture<ReferenceChoiceSheetComponent>;
  const graphs = signal<unknown[]>([]);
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
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: GraphStore, useValue: { entries: graphs } },
        { provide: BrewListStore, useValue: { segments } },
        {
          provide: BeanStore,
          useValue: {
            entries: signal([
              { name: 'Kiambu AA', config: { uuid: 'kiambu' } },
              { name: 'Huila', config: { uuid: 'huila' } },
            ]),
          },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([{ name: 'Sanremo', config: { uuid: 'sanremo' } }]),
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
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
      chips(): { key: string }[];
      query: { set(value: string): void };
      openFilter(): Promise<void>;
      removeChip(key: string): void;
      resetFilters(): void;
      ends(): { first?: string; last?: string };
    };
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
    let model: FilterSheetModel | undefined;
    spyOn(FilterSheetComponent, 'open').and.callFake(
      (_modals, _tablet, given) => {
        model = given;
        return Promise.resolve({
          sort: 'date',
          reversed: false,
          only: ['archive'],
          picked: [],
        } as FilterState);
      },
    );

    await sheet.openFilter();
    fixture.detectChanges();
    expect(keys(sheet.all())).toContain('brew:b4');
    expect(keys(sheet.all())).toContain('brew:b3');
    expect(keys(sheet.chips())).toEqual(['archive']);
    // The count of the sheet for no filter is the count of the list then.
    const reset = { sort: 'date', reversed: false, only: [], picked: [] };
    const counted = model?.result(reset);

    sheet.resetFilters();
    fixture.detectChanges();
    expect(counted).toBe(sheet.hits());
    expect(keys(sheet.all())).not.toContain('brew:b3');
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
      spyOn(FilterSheetComponent, 'open').and.resolveTo({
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
