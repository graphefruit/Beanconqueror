import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Graph } from '../../../../classes/graph/graph';
import { Settings } from '../../../../classes/settings/settings';
import { FilterSheetComponent } from '../../../../components/ui/filter-sheet/filter-sheet.component';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { ReducedMotion } from '../../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { GraphActionRunner } from '../../../../stores/graphs/graph-action-runner';
import { GraphStore } from '../../../../stores/graphs/graph.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  advance,
  discardPendingTimers,
  withMockClock,
} from '../../../../test-utils/fake-clock';
import { GraphMenu } from '../graph-menu';
import { GraphPage } from '../graph.page';

function graph(name: string, finished = false): DeepReadonly<IGraph> {
  const entry = new Graph();
  entry.name = name;
  entry.finished = finished;
  entry.note = name === 'Turbo' ? '6 bar, coarse' : '';
  entry.flow_profile = `graphs/${name}.json`;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IGraph;
}

describe('GraphPage', () => {
  const entries = signal<readonly DeepReadonly<IGraph>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const hidden = signal<ReadonlySet<string>>(new Set());
  const usage = signal<ReadonlyMap<string, Partial<EquipmentUsage>>>(new Map());
  const split = signal(false);
  let helper: jasmine.SpyObj<UIGraphHelper>;
  let menu: jasmine.SpyObj<GraphMenu>;

  beforeEach(() => {
    entries.set([]);
    hidden.set(new Set());
    usage.set(new Map());
    split.set(false);
    settings.set({ ...new Settings(), show_archived_graphs: true });
    helper = jasmine.createSpyObj<UIGraphHelper>('UIGraphHelper', [
      'addGraph',
      'editGraph',
      'detailGraph',
    ]);
    helper.addGraph.and.resolveTo();
    helper.editGraph.and.resolveTo();
    helper.detailGraph.and.resolveTo();
    menu = jasmine.createSpyObj<GraphMenu>('GraphMenu', ['pick', 'run']);
    menu.pick.and.resolveTo('ARCHIVE');
    menu.run.and.callFake((_graph, _role, gone) => {
      gone();
      return Promise.resolve();
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: GraphStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIGraphHelper, useValue: helper },
        { provide: GraphMenu, useValue: menu },
        { provide: GraphActionRunner, useValue: { hidden } },
        { provide: BrewUsageStore, useValue: { byGraph: usage } },
        { provide: ModalController, useValue: {} },
        { provide: NavController, useValue: {} },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: ReducedMotion, useValue: { on: signal(true) } },
      ],
    });
  });

  function page(): GraphPage {
    return TestBed.createComponent(GraphPage).componentInstance;
  }

  const names = (shown: GraphPage) =>
    shown.shownEntries().map((entry) => entry.name);

  it('lists the current curves by name and the archive behind its row', () => {
    const shown = page();
    entries.set([
      graph('Turbo', true),
      graph('Ölig'),
      graph('Allongé'),
      graph('Blooming', true),
    ]);

    expect(names(shown)).toEqual(['Allongé', 'Ölig']);
    expect(shown.rows().map((row) => row.kind)).toEqual([
      'card',
      'card',
      'archiveRow',
    ]);
    shown.showArchive();
    expect(names(shown)).toEqual(['Blooming', 'Turbo']);
    expect(shown.chips().length).toBe(1);
  });

  it('opens sorted by name, not by the curve used last', () => {
    const shown = page();
    entries.set([graph('Turbo'), graph('Blooming')]);
    usage.set(
      new Map([
        ['Turbo', { brews: 3, lastBrew: { config: { unix_timestamp: 2000 } } }],
      ]),
    );

    expect(names(shown)).toEqual(['Blooming', 'Turbo']);
  });

  it('names each sort of its sheet in words', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
    entries.set([graph('Turbo')]);

    await page().openFilter();

    const [, , model] = open.calls.mostRecent().args;
    expect(model.sorts.map((sort) => sort.label)).toEqual([
      'Last used',
      'Name',
      'Brews',
    ]);
  });

  it('counts the archive at the filter button and resets it beside its one chip', async () => {
    entries.set([graph('Turbo'), graph('Old', true)]);
    const fixture = TestBed.createComponent(GraphPage);
    fixture.detectChanges();
    fixture.componentInstance.showArchive();
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    const reset = root.querySelector<HTMLElement>('app-active-chips .reset');
    expect(reset).withContext('reset beside one chip').not.toBeNull();
    reset?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.segment()).toBe('open');
    fixture.destroy();
  });

  it('leaves out the curves whose deletion can still be undone', () => {
    const shown = page();
    entries.set([graph('Turbo'), graph('Lever')]);
    hidden.set(new Set(['Lever']));

    expect(names(shown)).toEqual(['Turbo']);
  });

  it('offers the archive only while the settings show archived curves', () => {
    const shown = page();
    entries.set([graph('Turbo'), graph('Old', true)]);
    settings.set({ ...new Settings(), show_archived_graphs: false });

    expect(shown.rows().map((row) => row.kind)).toEqual(['card']);
  });

  it('names Back after where it goes and leaves the archive first', async () => {
    const shown = page();
    entries.set([graph('Turbo'), graph('Old', true)]);
    shown.showArchive();

    expect(shown.backTo()).toBe('GRAPH_SECTION.NAV_GRAPH');
    expect(await shown.mayLeave('/home/profile')).toBeFalse();
    expect(shown.segment()).toBe('open');
    expect(shown.backTo()).toBe('NAV_PROFILE');
    expect(await shown.mayLeave('/home/profile')).toBeTrue();
  });

  it(
    'says which filter the chip removed with the count that shows, as every list',
    withMockClock(async () => {
      TestBed.inject(TranslateService).setTranslation('en', {
        GRAPH_LIST_STATUS_OTHER: '{{shown}} of {{total}} reference curves',
        GRAPH_LIST_COUNT_OTHER: '{{count}} reference curves',
        PREPARATION_LIST_SHOW_ARCHIVE: 'Archive',
        LIST_FILTER_REMOVED: 'Filter {{name}} removed, {{count}}',
      });
      TestBed.inject(TranslateService).use('en');
      const announce = spyOn(TestBed.inject(Announcer), 'announce');
      entries.set([graph('Turbo'), graph('Lever'), graph('Old', true)]);
      const fixture = TestBed.createComponent(GraphPage);
      fixture.detectChanges();
      fixture.componentInstance.showArchive();
      fixture.detectChanges();
      await advance(600);
      expect(announce).toHaveBeenCalledOnceWith(
        '1 of 3 reference curves',
        'polite',
        'equipment-list-status',
      );
      announce.calls.reset();

      fixture.componentInstance.removeChip();
      fixture.detectChanges();
      await advance(600);
      // The two that show, not "2 of 3": no filter is left.
      expect(announce).toHaveBeenCalledOnceWith(
        'Filter Archive removed, 2 reference curves',
        'polite',
        'equipment-list-status',
      );
      fixture.destroy();
      discardPendingTimers();
    }),
  );

  it('says what a reference curve is under the title while there is one', () => {
    const fixture = TestBed.createComponent(GraphPage);
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    expect(element.querySelector('.purpose')).toBeNull();
    expect(element.textContent).toContain('GRAPH_LIST_EMPTY_TITLE');
    expect(element.textContent).toContain('GRAPH_LIST_EMPTY');

    entries.set([graph('Turbo')]);
    fixture.detectChanges();
    expect(element.querySelector('.purpose')?.textContent).toContain(
      'GRAPH_PURPOSE',
    );
    expect(element.textContent).not.toContain('GRAPH_LIST_EMPTY_TITLE');
  });

  it('says nothing was found for the search', () => {
    entries.set([graph('Turbo')]);
    const fixture = TestBed.createComponent(GraphPage);
    fixture.componentInstance.query.set('lever');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('GRAPH_SEARCH_NONE');
    expect(element.textContent).not.toContain('GRAPH_LIST_EMPTY_TITLE');
  });

  it('opens a card in the list on a wide tablet too, and its curve in the large graph', async () => {
    split.set(true);
    const shown = page();
    entries.set([graph('Turbo')]);

    expect(shown.split()).toBeFalse();
    shown.toggle(entries()[0]);
    expect(shown.open().has('Turbo')).toBeTrue();
    await shown.enlarge(entries()[0]);

    expect(helper.detailGraph.calls.allArgs()).toEqual([[entries()[0]]]);
  });

  it('edits a curve and adds one in the dialogs of the graphs', async () => {
    const shown = page();
    entries.set([graph('Turbo')]);

    await shown.act(entries()[0], 'EDIT');
    await shown.add();

    expect(helper.editGraph.calls.allArgs()).toEqual([[entries()[0]]]);
    expect(helper.addGraph.calls.count()).toBe(1);
  });

  it('carries out the role picked in the menu of a card', async () => {
    const shown = page();
    entries.set([graph('Turbo')]);

    await shown.more(entries()[0]);

    expect(menu.pick.calls.allArgs()).toEqual([[entries()[0]]]);
    expect(menu.run.calls.mostRecent().args.slice(0, 2)).toEqual([
      entries()[0],
      'ARCHIVE',
    ]);
  });
});
