import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import {
  MACHINE_CAPABILITIES,
  type MachineReading,
} from './machine-capabilities';

/** A device that can measure what a brew records. */
export type SourceDevice =
  'machine' | 'scale' | 'pressureSensor' | 'thermometer';

/** What is connected for a brew, and what kind of brew it is. */
export interface ConnectedForBrew {
  /** The connected machine. */
  readonly machine: PreparationDeviceType | undefined;
  /** A scale the brew may take: where there are two, a recording keeps its own. */
  readonly scale: boolean;
  /** The scale has two cells, one for the water and one for the coffee. */
  readonly twoWeights: boolean;
  readonly pressureSensor: boolean;
  readonly thermometer: boolean;
  readonly espresso: boolean;
  readonly barista: boolean;
}

/** Why a brew takes nothing from a connected device. */
export type UnusedReason =
  /** The machine measures the same. */
  | 'machineMeasures'
  /** A pressure that no machine measures counts for espresso only. */
  | 'espressoOnly'
  /** A machine is followed only by a brew that began with it. */
  | 'afterStart';

/** For the hint that a connected device is not used for this brew. */
export interface UnusedDevice {
  readonly device: SourceDevice;
  readonly why: UnusedReason;
}

/** Who delivers each value of a brew, null where nobody does. */
export interface MeasureSources {
  /** The machine that each 'machine' below stands for. */
  readonly machine: PreparationDeviceType | null;
  /** The weight and its flow. */
  readonly weight: 'machine' | 'scale' | null;
  /** The weight on the second cell and its flow. */
  readonly secondWeight: 'scale' | null;
  readonly pressure: 'machine' | 'pressureSensor' | null;
  readonly temperature: 'machine' | 'thermometer' | null;
  /** The water that left the machine and its flow. */
  readonly water: 'machine' | null;
  /** The value whose readings count the time that all of them are stored with. */
  readonly clock: 'weight' | 'pressure' | 'temperature' | null;
  /** What can end the shot besides a tap, as far as the settings let it. */
  readonly endBy: {
    /** Nothing flows onto the scale any more. */
    readonly weight: boolean;
    /** The pressure is gone. */
    readonly pressure: boolean;
    /** The machine reports the end. */
    readonly machine: boolean;
  };
  /** Connected, but nothing is taken from it. */
  readonly unused: readonly UnusedDevice[];
}

/** What a recording holds; the rest follows from what is connected at the moment. */
type Suppliers = Omit<MeasureSources, 'clock' | 'endBy' | 'unused'>;

/** The first of them that is delivered counts the time. */
const CLOCK_ORDER = ['weight', 'pressure', 'temperature'] as const;

/**
 * Each value comes from one device: from the machine where it sends the value
 * while its shot runs, else from the device beside it. Two in one curve make a
 * saw of it, and a pressure sensor that is connected but not mounted reports
 * 0 bar, which looks like the end of the shot.
 */
export function sourcesOf(now: ConnectedForBrew): MeasureSources {
  return sourcesFrom(suppliersOf(now), now);
}

/**
 * The same while a brew is recorded, from its start to its reset. `held` is the
 * answer of sourcesOf() at the start, or the last one of this: whoever delivers
 * a value goes on with it, and leaves a gap when it fails. What was missing may
 * join later, but never a machine, as the app follows only the one the brew
 * began with. Clock and end go by what is connected now: without the scale they
 * pass to the pressure.
 */
export function recordingSources(
  held: MeasureSources,
  now: ConnectedForBrew,
): MeasureSources {
  const joining = suppliersOf({ ...now, machine: undefined });
  const weight = held.weight ?? joining.weight;
  return sourcesFrom(
    {
      machine: held.machine,
      weight,
      secondWeight: held.secondWeight ?? onSecondCell(weight, now),
      pressure: held.pressure ?? joining.pressure,
      temperature: held.temperature ?? joining.temperature,
      water: held.water,
    },
    now,
  );
}

function suppliersOf(now: ConnectedForBrew): Suppliers {
  const live = readingsOf(now.machine);
  const weight = supplier(live.includes('weight'), 'scale', now.scale);
  return {
    machine: followed(now.machine),
    weight,
    secondWeight: onSecondCell(weight, now),
    pressure: supplier(
      live.includes('pressure'),
      'pressureSensor',
      now.pressureSensor && now.espresso,
    ),
    temperature:
      supplier(live.includes('temperature'), 'thermometer', now.thermometer) ??
      startTemperatureOf(now.machine),
    water: live.includes('water') ? 'machine' : null,
  };
}

/** What a machine sends while its shot runs: nothing where its shots are imported. */
function readingsOf(
  machine: PreparationDeviceType | undefined,
): readonly MachineReading[] {
  return (machine && MACHINE_CAPABILITIES[machine]?.live) ?? [];
}

/** The machine, if it sends anything while its shot runs. */
function followed(
  machine: PreparationDeviceType | undefined,
): PreparationDeviceType | null {
  return machine && readingsOf(machine).length > 0 ? machine : null;
}

function supplier<D extends SourceDevice>(
  byMachine: boolean,
  device: D,
  counts: boolean,
): 'machine' | D | null {
  if (byMachine) {
    return 'machine';
  }
  return counts ? device : null;
}

/**
 * The temperature a Move 2 has as the shot starts is no live value. It stands
 * for the whole shot where nothing measures the temperature all along.
 */
function startTemperatureOf(
  machine: PreparationDeviceType | undefined,
): 'machine' | null {
  return machine === PreparationDeviceType.MOVE2 ? 'machine' : null;
}

/** An espresso has nothing on the second cell. */
function onSecondCell(
  weight: MeasureSources['weight'],
  { twoWeights, espresso }: ConnectedForBrew,
): MeasureSources['secondWeight'] {
  return weight === 'scale' && twoWeights && !espresso ? 'scale' : null;
}

/** The sources with these suppliers, of which not all have to be connected now. */
function sourcesFrom(
  suppliers: Suppliers,
  now: ConnectedForBrew,
): MeasureSources {
  // Another machine does not stand in for the one the brew began with.
  const machine = suppliers.machine === now.machine ? suppliers.machine : null;
  const connected: Readonly<Record<SourceDevice, boolean>> = {
    machine: machine !== null,
    scale: now.scale,
    pressureSensor: now.pressureSensor,
    thermometer: now.thermometer,
  };
  const clock =
    CLOCK_ORDER.find((value) => {
      const device = suppliers[value];
      return device !== null && connected[device];
    }) ?? null;
  return {
    ...suppliers,
    clock,
    endBy: {
      weight:
        now.espresso && clock === 'weight' && suppliers.weight === 'scale',
      pressure: now.espresso && clock === 'pressure',
      machine: endsItsShot(machine, now.barista),
    },
    unused: unusedDevices(suppliers, now),
  };
}

/**
 * In the brew form only a machine that the app cannot stop ends the shot; in
 * the barista mode every machine that reports its shot does.
 */
function endsItsShot(
  machine: PreparationDeviceType | null,
  barista: boolean,
): boolean {
  const capabilities = machine && MACHINE_CAPABILITIES[machine];
  return (
    !!capabilities &&
    capabilities.reportsShot &&
    (barista || !capabilities.stoppedByApp)
  );
}

function unusedDevices(
  { machine, weight, pressure, temperature }: Suppliers,
  now: ConnectedForBrew,
): UnusedDevice[] {
  const unused: UnusedDevice[] = [];
  if (followed(now.machine) !== null && now.machine !== machine) {
    unused.push({ device: 'machine', why: 'afterStart' });
  }
  if (now.scale && weight !== 'scale') {
    unused.push({ device: 'scale', why: 'machineMeasures' });
  }
  if (now.pressureSensor && pressure !== 'pressureSensor') {
    unused.push({
      device: 'pressureSensor',
      why: pressure === 'machine' ? 'machineMeasures' : 'espressoOnly',
    });
  }
  if (now.thermometer && temperature !== 'thermometer') {
    unused.push({ device: 'thermometer', why: 'machineMeasures' });
  }
  return unused;
}
