import { BrewFlow } from '../../classes/brew/brewFlow';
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

/** A flow profile read from a file the user chose. */
export interface FlowProfileFile {
  flow: BrewFlow;
  /** Only from a graph shared from the graph library. */
  name?: string;
  note?: string;
}

interface SharedFlow {
  weight?: unknown;
  pressureFlow?: unknown;
  temperatureFlow?: unknown;
}

interface SharedGraph {
  NAME?: unknown;
  NOTE?: unknown;
  DATA?: SharedFlow;
}

function isFlow(data: unknown): data is SharedFlow {
  if (data === null || typeof data !== 'object') {
    return false;
  }
  const flow = data as SharedFlow;
  return !!(flow.weight || flow.pressureFlow || flow.temperatureFlow);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * The flow profile in a chosen file: the flow data of a brew, or a graph
 * shared from the graph library with its name and note. Undefined for
 * anything else.
 */
export function flowProfileFromFile(
  data: unknown,
): FlowProfileFile | undefined {
  if (isFlow(data)) {
    return { flow: data as BrewFlow };
  }
  const shared = data as SharedGraph | null | undefined;
  if (!isFlow(shared?.DATA)) {
    return undefined;
  }
  return {
    flow: shared.DATA as BrewFlow,
    name: text(shared.NAME),
    note: text(shared.NOTE),
  };
}
