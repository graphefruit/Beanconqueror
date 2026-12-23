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

/** The time a brew shows before its start: whose it is, and what would record the brew. */
export interface StandingTime {
  readonly seconds: number;
  /** It is stored with the brew, which is edited. */
  readonly stored: boolean;
  /** The timer counted it in this brew, or an imported shot brought it. */
  readonly measured: boolean;
  /** Someone entered it in this brew. */
  readonly entered: boolean;
  /** A scale, a pressure sensor or a thermometer is connected. */
  readonly device: boolean;
  /** The connected machine. */
  readonly machine: PreparationDeviceType | undefined;
}

/**
 * What the start does with the time shown: the clock goes on from it, it makes
 * way for one that begins at 0, or it has to be reset first, because a device
 * or the machine records the brew from 0 on.
 */
export type TimeAtStart =
  'goesOn' | 'makesWay' | 'lockedByDevice' | 'lockedByMachine';

/** Only a time of the last brew is given up without a word. */
export function timeAtStart(time: StandingTime): TimeAtStart {
  if (!(time.seconds > 0)) {
    return 'goesOn';
  }
  if (!time.stored && !time.measured && !time.entered) {
    return 'makesWay';
  }
  if (time.device) {
    return 'lockedByDevice';
  }
  // A machine that weighs stands in for the scale. The other machines have
  // never asked for a reset, though a Sanremo YOU sets the clock to 0 as well.
  return MACHINE_CAPABILITIES[time.machine]?.live.includes('weight')
    ? 'lockedByMachine'
    : 'goesOn';
}
