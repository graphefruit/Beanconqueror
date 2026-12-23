import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import {
  MACHINE_CAPABILITIES,
  type MachineReading,
} from './machine-capabilities';

/** A device that can measure what a brew records. */
export type SourceDevice =
  'machine' | 'scale' | 'pressureSensor' | 'thermometer';

/** What is connected at a moment of a brew. */
export interface ConnectedDevices {
  /** The connected machine. */
  readonly machine: PreparationDeviceType | undefined;
  /** A scale the brew may take: where there are two, a recording keeps its own. */
  readonly scale: boolean;
  /** The scale has two cells, one for the water and one for the coffee. */
  readonly twoWeights: boolean;
  readonly pressureSensor: boolean;
  readonly thermometer: boolean;
}

/** What kind of brew it is, as far as its sources depend on it. */
export interface BrewKind {
  readonly espresso: boolean;
  readonly barista: boolean;
}

/** What is connected before the start of a brew, and what kind of brew it is. */
export interface ConnectedForBrew extends ConnectedDevices, BrewKind {}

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
  /** What kind of brew it is; a recording keeps the one it began as. */
  readonly kind: BrewKind;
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
type Held = Omit<MeasureSources, 'clock' | 'endBy' | 'unused'>;

/** The first of them that is delivered counts the time. */
const CLOCK_ORDER = ['weight', 'pressure', 'temperature'] as const;

/**
 * Each value comes from one device: from the machine where it sends the value
 * while its shot runs, else from the device beside it. Two in one curve make a
 * saw of it, and a pressure sensor that is connected but not mounted reports
 * 0 bar, which looks like the end of the shot.
 */
export function sourcesOf(now: ConnectedForBrew): MeasureSources {
  const { barista } = now;
  // The barista mode makes an espresso, whatever the style of its method.
  const kind = { espresso: now.espresso || barista, barista };
  return sourcesFrom(suppliersOf(kind, now), now);
}

/**
 * The same while a brew is recorded, from its start to its reset. `held` is the
 * answer of sourcesOf() at the start, or the last one of this. The brew stays
 * what it began as, whatever method is chosen meanwhile, and whoever measures a
 * value goes on with it: when it fails, it leaves a gap. What was missing may
 * join later, but never a machine, as the app follows only the one the brew
 * began with. Clock and end go by what is connected now: without the scale they
 * pass to the pressure.
 */
export function recordingSources(
  held: MeasureSources,
  now: ConnectedDevices,
): MeasureSources {
  const { kind, machine, water } = held;
  const joining = suppliersOf(kind, { ...now, machine: undefined });
  const weight = held.weight ?? joining.weight;
  // Unlike a live value, the temperature of the start gives way to a thermometer.
  const temperature = readingsOf(machine).includes('temperature')
    ? held.temperature
    : (joining.temperature ?? held.temperature);
  return sourcesFrom(
    {
      kind,
      machine,
      weight,
      secondWeight: held.secondWeight ?? onSecondCell(weight, kind, now),
      pressure: held.pressure ?? joining.pressure,
      temperature,
      water,
    },
    now,
  );
}

function suppliersOf(kind: BrewKind, now: ConnectedDevices): Held {
  const live = readingsOf(now.machine);
  const weight = supplier(live.includes('weight'), 'scale', now.scale);
  return {
    kind,
    machine: followed(now.machine),
    weight,
    secondWeight: onSecondCell(weight, kind, now),
    pressure: supplier(
      live.includes('pressure'),
      'pressureSensor',
      now.pressureSensor && kind.espresso,
    ),
    temperature:
      supplier(live.includes('temperature'), 'thermometer', now.thermometer) ??
      startTemperatureOf(now.machine),
    water: live.includes('water') ? 'machine' : null,
  };
}

/** What a machine sends while its shot runs: nothing where its shots are imported. */
function readingsOf(
  machine: PreparationDeviceType | null | undefined,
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
 * for the shot only until a thermometer measures one.
 */
function startTemperatureOf(
  machine: PreparationDeviceType | undefined,
): 'machine' | null {
  return machine === PreparationDeviceType.MOVE2 ? 'machine' : null;
}

/** An espresso has nothing on the second cell. */
function onSecondCell(
  weight: MeasureSources['weight'],
  { espresso }: BrewKind,
  { twoWeights }: ConnectedDevices,
): MeasureSources['secondWeight'] {
  return weight === 'scale' && twoWeights && !espresso ? 'scale' : null;
}

/** The sources with these suppliers, of which not all have to be connected now. */
function sourcesFrom(held: Held, now: ConnectedDevices): MeasureSources {
  const { espresso, barista } = held.kind;
  // Another machine does not stand in for the one the brew began with.
  const machine = held.machine === now.machine ? held.machine : null;
  const connected: Readonly<Record<SourceDevice, boolean>> = {
    machine: machine !== null,
    scale: now.scale,
    pressureSensor: now.pressureSensor,
    thermometer: now.thermometer,
  };
  const clock =
    CLOCK_ORDER.find((value) => {
      const device = held[value];
      return device !== null && connected[device];
    }) ?? null;
  return {
    ...held,
    clock,
    endBy: {
      weight: espresso && clock === 'weight' && held.weight === 'scale',
      pressure: espresso && clock === 'pressure',
      machine: endsItsShot(machine, barista),
    },
    unused: unusedDevices(held, now),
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
  { machine, weight, pressure, temperature }: Held,
  now: ConnectedDevices,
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
