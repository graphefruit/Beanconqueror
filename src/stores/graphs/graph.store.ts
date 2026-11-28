import { inject, Service } from '@angular/core';

import { Graph } from '../../classes/graph/graph';
import { IGraph } from '../../interfaces/graph/iGraph';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UILog } from '../../services/uiLog';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored graphs of the graph library for new code, as read-only plain
 * data. Created with its first use, not at app start.
 */
@Service()
export class GraphStore extends CollectionStore<IGraph> {
  public constructor() {
    super(
      inject(UIGraphStorage),
      ingestGraph,
      inject(UILog),
      toLegacyGraph,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older entry does not have, exactly as
 * `UIGraphStorage.getAllEntries()` does for legacy code. The result is plain
 * data: a store entry is no `Graph` and has none of its methods.
 */
export function ingestGraph(json: string): IGraph {
  const graph = new Graph();
  graph.initializeByObject(JSON.parse(json) as IGraph);
  return toPlainData<IGraph>(graph);
}

/**
 * A deep copy of a store entry as a `Graph`, for legacy code that changes and
 * saves it, and the form in which the store saves a graph.
 */
export function toLegacyGraph(entry: DeepReadonly<IGraph>): Graph {
  const graph = new Graph();
  graph.initializeByObject(JSON.parse(JSON.stringify(entry)) as IGraph);
  return graph;
}
