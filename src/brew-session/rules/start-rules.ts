import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { MACHINE_CAPABILITIES, MachineChoice } from './machine-capabilities';

/** The machine of a brew with what the brew chose at it. */
export interface BrewMachine {
  readonly type: PreparationDeviceType;
  readonly choice: MachineChoice;
}

/**
 * How the app learns that a shot begins: it starts it itself, the machine
 * reports the one started at it, or neither. An 'unseen' shot, also one
 * without a machine, shows only by a tap or by a device beside the machine.
 */
export type ShotStart = 'app' | 'machine' | 'unseen';

export function shotStart(machine: BrewMachine | undefined): ShotStart {
  const capabilities = machine && MACHINE_CAPABILITIES[machine.type];
  if (!capabilities) {
    return 'unseen';
  }
  if (capabilities.startedByApp(machine.choice)) {
    return 'app';
  }
  return capabilities.reportsShot ? 'machine' : 'unseen';
}

export interface StartInput {
  readonly shot: ShotStart;
  readonly barista: boolean;
  readonly espresso: boolean;
  readonly devices: {
    readonly scale: boolean;
    readonly pressureSensor: boolean;
    readonly thermometer: boolean;
  };
  readonly settings: Readonly<
    Pick<
      ISettings,
      | 'bluetooth_scale_listening_threshold_active'
      | 'pressure_threshold_active'
      | 'temperature_threshold_active'
    >
  >;
}

/** What starts the clock of a brew besides a tap. */
export interface StartTriggers {
  /** The report of the machine that its shot began. */
  readonly machine: boolean;
  /** The first weight on the scale. */
  readonly weight: boolean;
  readonly pressure: boolean;
  readonly temperature: boolean;
}

/**
 * A device beside the machine only starts what the app sees no other way: of
 * a shot the app starts, or the machine reports, the first weight is too late,
 * and a start from it would reach the machine in the middle of the shot.
 */
export function startTriggers(input: StartInput): StartTriggers {
  const { devices, settings } = input;
  const unseen = !input.barista && input.shot === 'unseen';
  return {
    machine: input.shot === 'machine',
    weight:
      unseen &&
      devices.scale &&
      settings.bluetooth_scale_listening_threshold_active === true,
    pressure:
      unseen &&
      input.espresso &&
      devices.pressureSensor &&
      settings.pressure_threshold_active === true,
    temperature:
      unseen &&
      devices.thermometer &&
      settings.temperature_threshold_active === true,
  };
}

/** The time a brew shows before its start, and what would record it. */
export interface StandingTime {
  readonly seconds: number;
  /** A scale, a pressure sensor or a thermometer is connected. */
  readonly device: boolean;
  /** The connected machine. */
  readonly machine: PreparationDeviceType | undefined;
}

/**
 * Who records the brew from 0 on, so that its clock cannot go on from the
 * time it shows: that has to be reset first. Without them only the clock runs,
 * and it does go on.
 */
export function startLockedBy({
  seconds,
  device,
  machine,
}: StandingTime): 'device' | 'machine' | undefined {
  if (!(seconds > 0)) {
    return undefined;
  }
  if (device) {
    return 'device';
  }
  return machine === PreparationDeviceType.METICULOUS ? 'machine' : undefined;
}
