import type { ISettings } from '../../interfaces/settings/iSettings';
import type { BrewEvent } from '../brew-session';
import {
  ChosenMachine,
  MACHINE_CAPABILITIES,
  readingsOf,
  type MachineReading,
} from './machine-capabilities';
import type { MeasureSources, Suppliers } from './measure-sources';

/**
 * How the app learns that a shot begins: it starts it itself, the machine
 * reports the one started at it, or neither. An 'unseen' shot, also one
 * without a machine, shows only by a tap or by a device beside the machine.
 */
export type ShotStart = 'app' | 'machine' | 'unseen';

export function shotStart(machine: ChosenMachine | undefined): ShotStart {
  const capabilities = machine && MACHINE_CAPABILITIES[machine.type];
  if (!capabilities) {
    return 'unseen';
  }
  if (capabilities.startedByApp(machine.choice)) {
    return 'app';
  }
  return capabilities.reportsShot ? 'machine' : 'unseen';
}

/** What starts a brew. */
export type StartCause =
  /** A tap on the button of the app, also with two fingers where VoiceOver is on. */
  | 'button'
  /** The same in the wait for the first weight, as the machine may press by then. */
  | 'startNow'
  /** The first weight on the scale. */
  | 'scaleWeight'
  /** The button of the scale, whose own timer runs already. */
  | 'scaleButton'
  | 'pressure'
  | 'temperature'
  /** The report of a machine that its shot began. */
  | 'machine';

/** Somebody asks for the start in the app, so the brew may still get ready for it. */
export function isTap(cause: StartCause): boolean {
  return cause === 'button' || cause === 'startNow';
}

/**
 * What a start of the brew means at its machine:
 * - 'sent': the app sends it the start of the shot.
 * - 'awaited': somebody starts that there, and the brew begins with its report.
 * - 'none': it is only read. A shot that it reports later joins the brew.
 */
export type StartAtMachine = 'sent' | 'awaited' | 'none';

/**
 * Only a tap in the app starts a machine. Whatever a device reports comes when
 * the shot runs already, and whoever is at the scale did not ask for one.
 */
export function startAtMachine(
  cause: StartCause,
  shot: ShotStart,
): StartAtMachine {
  if (!isTap(cause) || shot === 'unseen') {
    return 'none';
  }
  return shot === 'app' ? 'sent' : 'awaited';
}

export interface StartInput {
  /** That of the brew; undefined while none is connected. */
  readonly machine: ChosenMachine | undefined;
  /** It was looked for in vain, or has gone since: what it would do then begins no brew. */
  readonly machineAway: boolean;
  /** See holdsUpStart(). */
  readonly looksForMachine: boolean;
  readonly barista: boolean;
  readonly espresso: boolean;
  readonly devices: {
    /** One that the brew has its weight from. Another one beside it starts nothing. */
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

/**
 * What starts the clock of a brew besides somebody who taps in the app or
 * presses the button of its scale.
 */
export type StartTriggers = Readonly<
  Record<Exclude<StartCause, 'button' | 'startNow' | 'scaleButton'>, boolean>
>;

/**
 * A device beside the machine only starts what the app sees no other way: of
 * a shot the app starts, or the machine reports, the first weight is too late,
 * and a start from it would reach the machine in the middle of the shot. Nor does
 * a pressure sensor where the machine tells the pressure itself, as a Xenia does
 * that tells nobody of its shot: the brew takes nothing from that sensor, and the same goes for a
 * thermometer. While the machine is looked for nobody knows which of these it is, and in the place
 * of one that is away each device starts what it measures.
 */
export function startTriggers(input: StartInput): StartTriggers {
  const { looksForMachine, machine, devices, settings } = input;
  const shot = shotStart(machine);
  const { machineAway } = input;
  const isSeen = shot !== 'unseen' && !machineAway;
  const unseen = !input.barista && !looksForMachine && !isSeen;
  const measures = (value: MachineReading) =>
    !machineAway && readingsOf(machine?.type).includes(value);
  return {
    machine: shot === 'machine',
    scaleWeight:
      unseen &&
      devices.scale &&
      settings.bluetooth_scale_listening_threshold_active === true,
    pressure:
      unseen &&
      input.espresso &&
      devices.pressureSensor &&
      !measures('pressure') &&
      settings.pressure_threshold_active === true,
    temperature:
      unseen &&
      devices.thermometer &&
      !measures('temperature') &&
      settings.temperature_threshold_active === true,
  };
}

/**
 * Whether the start button of a scale starts the clock of the brew, or lets it go on: only
 * of a scale that weighs the brew, so not beside a machine that does. And not in the
 * barista mode, which records the shots of its machine: without one, the button would
 * only store an empty shot.
 */
export function scaleButtonStarts({
  weight,
  kind,
}: Pick<MeasureSources, 'weight' | 'kind'>): boolean {
  return weight === 'scale' && !kind.barista;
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
  readonly suppliers: Suppliers & Pick<MeasureSources, 'machine'>;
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
  const { weight, pressure, temperature, machine } = time.suppliers;
  if (
    [weight, pressure, temperature].some(
      (device) => device !== null && device !== 'machine',
    )
  ) {
    return 'lockedByDevice';
  }
  // The clock begins at 0 with the shot that such a machine reports.
  return machine && MACHINE_CAPABILITIES[machine].reportsShot
    ? 'lockedByMachine'
    : 'goesOn';
}

/**
 * Whether the time of the brew begins anew with this event, so that what was timed since the tap is
 * none of its shot: with the report of the machine, or by hand in the wait for that. One whose
 * machine turned out to be out of reach goes on from the tap.
 */
export function countsFromZero(event: BrewEvent): boolean {
  if (event.kind === 'started') {
    const { by, waitedFor } = event;
    return waitedFor === 'machine' && (by === 'machine' || by === 'startNow');
  }
  return event.kind === 'countsAnew';
}

/** What is known of the shot of a brew when its machine is out of reach. */
export interface ShotOutOfReach {
  readonly barista: boolean;
  /** The brew waits for a shot that is started at the machine. */
  readonly waits: boolean;
  /** The machine has told that the shot is still to come. */
  readonly toCome: boolean;
}

/**
 * Whether the brew counts from the tap on then, so that a shot that shows later
 * joins it: the app may have missed its begin. A brew whose shot is still to
 * come begins with that all the same, as does each of the barista mode.
 */
export function countsFromTap(shot: ShotOutOfReach): boolean {
  return !shot.barista && !shot.waits && !shot.toCome;
}
