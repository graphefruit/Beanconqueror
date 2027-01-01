import type { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import {
  MACHINE_CAPABILITIES,
  readingsOf,
  type MachineReading,
} from './machine-capabilities';

/**
 * A device by its role in a brew. One device can have two of them, as a sensor
 * that measures the pressure and the temperature.
 */
export type SourceDevice =
  'machine' | 'scale' | 'pressureSensor' | 'thermometer';

/** What is connected at a moment of a brew. */
export interface BrewDevices {
  /** The machine of the brew. */
  readonly machine: PreparationDeviceType | undefined;
  /** It is out of reach and sends nothing until it answers. */
  readonly machineAway: boolean;
  /**
   * The brew has tried to reach it as it began, in vain, and it has sent nothing since: whoever
   * joins the brew measures in its place. `machineMissing` of the sources says more, see there.
   */
  readonly machineUnreachable?: boolean;
  /** A scale the brew may take: where there are two, a recording keeps its own. */
  readonly scale: boolean;
  /** It has come back into a brew and sent nothing since. */
  readonly scaleSilent: boolean;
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
export interface ConnectedForBrew extends BrewDevices, BrewKind {}

/** Why a brew takes nothing from a connected device. */
export type UnusedReason =
  /** The machine measures the same. */
  | 'machineMeasures'
  /** A pressure that no machine measures counts for espresso only. */
  | 'espressoOnly'
  /** A machine is followed only by a brew that began with it. */
  | 'afterStart'
  /** The machine has told the temperature as its shot began, and nothing takes its place. */
  | 'readAtStart'
  /** No thermometer measures beside that machine. */
  | 'notBeside';

/**
 * For the hint that nothing is taken from a role of a connected device. It says
 * of the value where that comes from, never that the device is not used: in
 * another role the same one can measure this very brew.
 */
export interface UnusedDevice {
  readonly device: SourceDevice;
  readonly why: UnusedReason;
}

/** Who delivers each value of a brew, null where nobody does. */
export interface Suppliers {
  /** The weight and its flow. */
  readonly weight: 'machine' | 'scale' | null;
  /** The weight on the second cell and its flow. */
  readonly secondWeight: 'scale' | null;
  readonly pressure: 'machine' | 'pressureSensor' | null;
  readonly temperature: 'machine' | 'thermometer' | null;
  /** The water that left the machine and its flow. */
  readonly water: 'machine' | null;
}

/**
 * The suppliers of a brew and what follows from them. What shows a value asks
 * whether it has a supplier; what listens to a device asks whether that device
 * is the supplier, so that two never write one curve.
 */
export interface MeasureSources extends Suppliers {
  /** What kind of brew it is; a recording keeps the one it began as. */
  readonly kind: BrewKind;
  /** The machine that each 'machine' stands for. */
  readonly machine: PreparationDeviceType | null;
  /** The suppliers that send nothing at the moment; their values have a gap. */
  readonly away: readonly SourceDevice[];
  /**
   * The machine was out of reach before the brew, and nothing of it has come since. A view leaves
   * its values out, as nobody waits for them. One that goes in the brew is only `away`: its values
   * keep their places, as they go on once it is back.
   *
   * True for one whose connection was away as the brew began, too, and not only for one that the
   * brew has tried to reach in vain. What joins the brew then does not measure in its place.
   */
  readonly machineMissing: boolean;
  /**
   * The first value that comes at the moment. A weight counts the time that all
   * of them are stored with, and without one each sensor does.
   */
  readonly clock: 'weight' | 'pressure' | 'temperature' | null;
  /** What can end the shot besides a tap, as far as the settings let it. */
  readonly endBy: {
    /** Nothing flows onto the scale any more. */
    readonly weight: boolean;
    /** The pressure is gone, where neither a scale nor the machine tells the end. */
    readonly pressure: boolean;
    /** The machine reports the end. What drips onto a scale after it belongs to the brew. */
    readonly machine: boolean;
  };
  /** Connected, but nothing is taken from it. */
  readonly unused: readonly UnusedDevice[];
}

/** What a recording holds; the rest follows from what is connected at the moment. */
type Held = Omit<MeasureSources, 'away' | 'clock' | 'endBy' | 'unused'>;

const CLOCK_ORDER = ['weight', 'pressure', 'temperature'] as const;

/**
 * Each value comes from one device: from the machine where it sends the value
 * while its shot runs, else from the device beside it. Two in one curve make a
 * saw of it, and a pressure sensor that is connected but not mounted reports
 * 0 bar, which looks like the end of the shot. A machine out of reach leaves
 * its values to what measures them beside it, and only the rest is awaited from
 * it.
 */
export function sourcesOf(now: ConnectedForBrew): MeasureSources {
  const { barista } = now;
  // The barista mode makes an espresso, whatever the style of its method.
  const kind = { espresso: now.espresso || barista, barista };
  return sourcesFrom(suppliersOf(kind, now), now);
}

/**
 * The same while a brew is recorded, from its start to its reset. `held` is the
 * last answer: of sourcesOf() at the start, then of this. The brew stays what it
 * began as, whatever method is chosen meanwhile, and whoever measures a value
 * goes on with it: when it fails, it leaves a gap. What was missing may join
 * later, but never a machine, as the app follows only the one the brew began
 * with. Clock and end go by what is connected now: without the scale they pass
 * to the pressure.
 */
export function recordingSources(
  held: MeasureSources,
  now: BrewDevices,
): MeasureSources {
  const { kind, machine, water } = held;
  const joining = suppliersOf(kind, { ...now, machine: undefined });
  const supplierOf = <V extends 'weight' | 'pressure' | 'temperature'>(
    value: V,
  ): Held[V] => {
    const before = held[value];
    // The temperature of the start is no live value.
    const measures =
      before === 'machine'
        ? !now.machineUnreachable && readingsOf(machine).includes(value)
        : before !== null;
    return measures ? before : (joining[value] ?? before);
  };
  const weight = supplierOf('weight');
  // It was away from the start on, and still is.
  const isMissing =
    now.machineUnreachable === true || (held.machineMissing && now.machineAway);
  return sourcesFrom(
    {
      kind,
      machine,
      machineMissing: held.machineMissing || now.machineUnreachable === true,
      weight,
      secondWeight: held.secondWeight ?? onSecondCell(weight, kind, now),
      pressure: supplierOf('pressure'),
      // Also what joins later neither covers the value of the start nor measures beside it.
      temperature: whyNoThermometer(machine, isMissing)
        ? held.temperature
        : supplierOf('temperature'),
      water,
    },
    now,
  );
}

/** Whether any device measures the brew, so that there is something to show of it. */
export function somethingDelivers({
  weight,
  pressure,
  temperature,
}: Suppliers): boolean {
  return [weight, pressure, temperature].some((device) => device !== null);
}

/** The suppliers without those that are away, as a brew shows them that does not run. */
export function suppliersInReach({
  weight,
  secondWeight,
  pressure,
  temperature,
  water,
  away,
}: MeasureSources): Suppliers {
  const inReach = <D extends SourceDevice>(device: D | null): D | null =>
    device !== null && away.includes(device) ? null : device;
  return {
    weight: inReach(weight),
    secondWeight: inReach(secondWeight),
    pressure: inReach(pressure),
    temperature: inReach(temperature),
    water: inReach(water),
  };
}

function suppliersOf(kind: BrewKind, now: BrewDevices): Held {
  const live = readingsOf(now.machine);
  const from = <D extends SourceDevice>(
    value: MachineReading,
    device: D,
    counts: boolean,
  ): 'machine' | D | null => {
    if (live.includes(value) && !(now.machineAway && counts)) {
      return 'machine';
    }
    return counts ? device : null;
  };
  const weight = from('weight', 'scale', now.scale);
  return {
    kind,
    machine: followed(now.machine),
    machineMissing: now.machineAway,
    weight,
    secondWeight: onSecondCell(weight, kind, now),
    pressure: from(
      'pressure',
      'pressureSensor',
      now.pressureSensor && kind.espresso,
    ),
    temperature: whyNoThermometer(now.machine, now.machineAway)
      ? startTemperatureOf(now.machine)
      : (from('temperature', 'thermometer', now.thermometer) ??
        startTemperatureOf(now.machine)),
    water: live.includes('water') ? 'machine' : null,
  };
}

/** The machine, if it sends anything while its shot runs. */
function followed(
  machine: PreparationDeviceType | undefined,
): PreparationDeviceType | null {
  return machine && readingsOf(machine).length > 0 ? machine : null;
}

/**
 * Why nobody measures the temperature beside a machine that does not send it all the time.
 * Undefined where a thermometer counts, as in the place of one that is missing from the start on.
 */
export function whyNoThermometer(
  machine: PreparationDeviceType | null | undefined,
  isMissing: boolean,
): Extract<UnusedReason, 'readAtStart' | 'notBeside'> | undefined {
  if (!machine || isMissing) {
    return undefined;
  }
  if (startTemperatureOf(machine)) {
    return 'readAtStart';
  }
  return MACHINE_CAPABILITIES[machine]?.withoutThermometer
    ? 'notBeside'
    : undefined;
}

/** Of the boiler as the shot begins: it drops while water leaves that. */
function startTemperatureOf(
  machine: PreparationDeviceType | undefined,
): 'machine' | null {
  const { atStart = [] } = (machine && MACHINE_CAPABILITIES[machine]) ?? {};
  return atStart.includes('temperature') ? 'machine' : null;
}

/** An espresso has nothing on the second cell. */
function onSecondCell(
  weight: MeasureSources['weight'],
  { espresso }: BrewKind,
  { twoWeights }: BrewDevices,
): MeasureSources['secondWeight'] {
  return weight === 'scale' && twoWeights && !espresso ? 'scale' : null;
}

/** The sources with these suppliers, of which not all have to be connected now. */
function sourcesFrom(held: Held, now: BrewDevices): MeasureSources {
  const { espresso } = held.kind;
  // Another machine does not stand in for the one the brew began with.
  const machine = held.machine === now.machine ? held.machine : null;
  const sends: Readonly<Record<SourceDevice, boolean>> = {
    machine: machine !== null && !now.machineAway,
    scale: now.scale && !now.scaleSilent,
    pressureSensor: now.pressureSensor,
    thermometer: now.thermometer,
  };
  const comes = (value: 'weight' | 'pressure' | 'temperature') => {
    const device = held[value];
    return device !== null && sends[device];
  };
  const { weight, pressure, temperature, water } = held;
  const reportsEnd =
    machine !== null && MACHINE_CAPABILITIES[machine].reportsShot;
  return {
    ...held,
    away: [...new Set([weight, pressure, temperature, water])].filter(
      (device) => device !== null && !sends[device],
    ),
    machineMissing:
      held.machineMissing && held.machine !== null && !sends.machine,
    clock: CLOCK_ORDER.find(comes) ?? null,
    endBy: {
      weight: espresso && weight === 'scale' && sends.scale,
      // Any scale that weighs rules it out, also one that is not the supplier. So does a
      // machine in reach that reports the end: the pressure can fall in the middle of a shot.
      pressure:
        espresso &&
        comes('pressure') &&
        !sends.scale &&
        !(reportsEnd && sends.machine),
      machine: reportsEnd,
    },
    unused: unusedDevices(held, now),
  };
}

function unusedDevices(
  { machine, weight, pressure, temperature }: Held,
  now: BrewDevices,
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
    unused.push({
      device: 'thermometer',
      why: whyNoThermometer(machine, false) ?? 'machineMeasures',
    });
  }
  return unused;
}
