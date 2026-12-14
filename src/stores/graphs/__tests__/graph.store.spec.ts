import { TestBed } from '@angular/core/testing';

import { Graph } from '../../../classes/graph/graph';
import { IGraph } from '../../../interfaces/graph/iGraph';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { createLegacyBackup } from '../../../test-utils/legacy-data-fixture';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { graphLists } from '../graph-rules';
import { GraphStore, ingestGraph, toLegacyGraph } from '../graph.store';

describe('ingestGraph', () => {
  it('fills in what an older stored graph does not have, like the graph storage', () => {
    const older = { name: 'Old', config: { uuid: 'a', unix_timestamp: 1 } };

    const graph = ingestGraph(JSON.stringify(older));

    expect(graph).not.toBeInstanceOf(Graph);
    expect(graph).toEqual({
      name: 'Old',
      note: '',
      flow_profile: '',
      config: { uuid: 'a', unix_timestamp: 1 },
      finished: false,
    } as IGraph);
  });

  it('reads a name an old backup holds as a number as text, so the library lists it', () => {
    const stored = [
      ...createLegacyBackup().GRAPH,
      { name: 'Ethiopia', config: { uuid: 'g1' } },
    ].map((entry) => ingestGraph(JSON.stringify(entry)));

    expect(graphLists(stored).open.map((graph) => graph.name)).toEqual([
      '1904',
      'Ethiopia',
    ]);
  });
});

describe('toLegacyGraph', () => {
  it('hands legacy code a graph it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestGraph(JSON.stringify({ name: 'Entry', config: { uuid: 'g1' } })),
    );

    const graph = toLegacyGraph(entry);
    graph.name = 'Changed';
    graph.config.uuid = 'other';

    expect(graph).toBeInstanceOf(Graph);
    expect(graph.getGraphPath()).toBe('graphs/other_flow_profile.json');
    expect(entry.name).toBe('Entry');
    expect(entry.config.uuid).toBe('g1');
  });
});

describe('GraphStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIGraphStorage, useValue: source }],
    });
  });

  it('reads the stored graphs and follows a change without reloading', async () => {
    const store = TestBed.inject(GraphStore);
    await source.load([{ name: 'One', config: { uuid: 'g1' } }]);

    expect(store.entries().map((graph) => graph.name)).toEqual(['One']);

    source.change([
      { name: 'One', config: { uuid: 'g1' } },
      { name: 'Two', config: { uuid: 'g2' }, finished: true },
    ]);

    expect(store.entries().map((graph) => graph.name)).toEqual(['One', 'Two']);
  });

  it('saves a change as a graph', async () => {
    const store = TestBed.inject(GraphStore);
    await source.load([{ name: 'One', config: { uuid: 'g1' } }]);

    const saved = await store.update('g1', (graph) => {
      graph.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});
