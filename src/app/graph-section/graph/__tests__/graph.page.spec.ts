import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Graph } from '../../../../classes/graph/graph';
import { Settings } from '../../../../classes/settings/settings';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { GraphStore } from '../../../../stores/graphs/graph.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { GraphPage } from '../graph.page';

function graph(name: string, finished = false): DeepReadonly<IGraph> {
  const entry = new Graph();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IGraph;
}

describe('GraphPage', () => {
  const entries = signal<readonly DeepReadonly<IGraph>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let helper: jasmine.SpyObj<UIGraphHelper>;

  beforeEach(() => {
    entries.set([]);
    settings.set(new Settings());
    helper = jasmine.createSpyObj<UIGraphHelper>('UIGraphHelper', ['addGraph']);
    helper.addGraph.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: GraphStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIGraphHelper, useValue: helper },
        { provide: ModalController, useValue: {} },
      ],
    });
  });

  function page(): GraphPage {
    return TestBed.runInInjectionContext(() => new GraphPage());
  }

  it('lists the current and the archived graphs by name, following the store', () => {
    const shown = page();
    entries.set([
      graph('Turbo', true),
      graph('Ölig'),
      graph('Allongé'),
      graph('Blooming', true),
    ]);

    expect(shown.graphs().map((entry) => entry.name)).toEqual([
      'Allongé',
      'Ölig',
    ]);
    shown.segment.set('archive');
    expect(shown.graphs().map((entry) => entry.name)).toEqual([
      'Blooming',
      'Turbo',
    ]);

    entries.set([graph('Turbo')]);
    expect(shown.graphs()).toEqual([]);
    shown.segment.set('open');
    expect(shown.graphs().map((entry) => entry.name)).toEqual(['Turbo']);
  });

  it('offers the archive by the setting for archived graphs, not for archived beans', () => {
    const shown = page();
    entries.set([graph('Turbo', true)]);
    shown.segment.set('archive');

    settings.set({
      ...new Settings(),
      show_archived_graphs: true,
      show_archived_beans: false,
    });
    expect(shown.showArchive()).toBeTrue();
    expect(shown.graphs().map((entry) => entry.name)).toEqual(['Turbo']);

    settings.set({ ...new Settings(), show_archived_graphs: false });
    expect(shown.showArchive()).toBeFalse();
  });

  it('adds a graph through the graph dialogs', async () => {
    await page().add();

    expect(helper.addGraph.calls.allArgs()).toEqual([[]]);
  });

  it('says which segment has no graph', () => {
    const fixture = TestBed.createComponent(GraphPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('GRAPH_SECTION.NO_ENTRIES');

    fixture.componentInstance.segment.set('archive');
    fixture.detectChanges();
    expect(element.textContent).toContain('GRAPH_SECTION.NO_ARCHIVED_ENTRIES');
    expect(element.textContent).not.toContain('GRAPH_SECTION.NO_ENTRIES');
  });
});
