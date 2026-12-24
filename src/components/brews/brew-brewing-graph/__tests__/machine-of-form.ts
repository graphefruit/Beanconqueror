import type { MachineConnection } from '../../../../brew-session/brew-session';
import { endsAtWeight } from '../../../../brew-session/rules/machine-capabilities';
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

/**
 * The machine of the form for a graph that a spec makes without one. It is spread
 * into `brewComponent`. `now` is asked each time, as a machine comes and goes; it gives
 * undefined for a method without one. It goes with the old graph, as those specs do.
 */
export function machineOfForm(
  now: () => FormMachine | undefined = () => undefined,
) {
  const brewMachine = () => {
    const { type, driver, params = {} } = now() ?? {};
    return driver ? { type, choice: params } : undefined;
  };
  const section = {
    get preparationDevice() {
      return now()?.driver;
    },
    preparationDeviceConnected: () => !!now()?.driver,
    connection: () => {
      const machine = now();
      return machine && { ...machine, lag: machine.lag ?? (() => 1) };
    },
    machine: () => {
      const { type, connected } = now() ?? {};
      return { type, connected, deviceSet: type !== undefined };
    },
    brewMachine,
    machineEndsShot: () => endsAtWeight(brewMachine()),
  };
  return {
    brewBrewingPreparationDeviceEl: section,
    preparationDeviceSection: () => section,
  };
}
