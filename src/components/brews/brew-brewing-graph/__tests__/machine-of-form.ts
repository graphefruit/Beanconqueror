import { NEVER, type Observable } from 'rxjs';

import type {
  MachineConnection,
  MachineMoment,
} from '../../../../brew-session/brew-session';
import type { MachineLink } from '../../../../brew-session/machine-link';
import type { MeasuredValues } from '../../../../brew-session/measured-values';
import type { ReadingPath } from '../../../../brew-session/reading-path';
import type { WeightStops } from '../../../../brew-session/weight-stops';
import type { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';

/** The machine of a method, as a spec says it is. */
export interface FormMachine {
  readonly type: PreparationDeviceType;
  /** Undefined while it is looked for. */
  readonly connected?: boolean;
  /** There once it has answered; without it the brew has no machine. */
  readonly driver?: object;
  /** What the brew has chosen at it. */
  readonly params?: object;
  /** That of a Sanremo YOU, by default 1 s for each program. */
  readonly lag?: MachineConnection['lag'];
}

/** Undefined for a method without one; asked each time, as a machine comes and goes. */
type Now = () => FormMachine | undefined;
const NONE: Now = () => undefined;

/**
 * The machine of the form, as a graph gets it with its inputs. A spec assigns it to a graph
 * that it makes without the form, and it goes with the old graph, as those specs do.
 */
export function machineOfForm(
  now: Now,
  moments$: Observable<MachineMoment> = NEVER,
) {
  return {
    machine: () => ({
      connection: () => {
        const machine = now();
        return machine && { ...machine, lag: machine.lag ?? (() => 1) };
      },
      moments$,
    }),
    chosenAtMachine: () => () => {
      const { type, params = {} } = now() ?? {};
      return type && { type, params };
    },
  };
}

/** The parts that a graph makes, each of which it hands to the next ones. */
interface LinkedGraph {
  machineLink: MachineLink;
  weightStops: WeightStops;
  readingPath: ReadingPath;
  measuredValues: MeasuredValues;
  linkMachine(): MachineLink;
  linkWeightStops(): WeightStops;
  linkReadingPath(): ReadingPath;
  linkMeasuredValues(): MeasuredValues;
}

/** The same for a graph that is made without Angular: it gets what it makes of that, too. */
export function linkMachineOf(graph: object, now = NONE): void {
  const linked = Object.assign(
    graph,
    machineOfForm(now),
  ) as unknown as LinkedGraph;
  linked.machineLink = linked.linkMachine();
  linked.weightStops = linked.linkWeightStops();
  linked.readingPath = linked.linkReadingPath();
  linked.measuredValues = linked.linkMeasuredValues();
}
