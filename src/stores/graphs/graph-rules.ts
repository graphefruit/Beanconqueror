import { IGraph } from '../../interfaces/graph/iGraph';
import { DeepReadonly } from '../core/read-only';

/** Rules about the graphs of the graph library, as pure functions of store data. */

type GraphFields = Pick<DeepReadonly<IGraph>, 'name' | 'finished'>;

export type GraphSegment = 'open' | 'archive';

/**
 * The current and the archived graphs of the graph library, each by name in
 * the order of the language. A graph is archived when `finished` is set.
 */
export function graphLists<G extends GraphFields>(
  graphs: readonly G[],
): Record<GraphSegment, G[]> {
  const byName = [...graphs].sort((a, b) =>
    (a.name ?? '').localeCompare(b.name ?? ''),
  );
  return {
    open: byName.filter((graph) => !graph.finished),
    archive: byName.filter((graph) => !!graph.finished),
  };
}
