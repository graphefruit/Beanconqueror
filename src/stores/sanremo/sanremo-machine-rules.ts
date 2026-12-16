import {
  sanremoAlarmKeys,
  SanremoApiError,
  SanremoScheduler,
  SanremoSchedulerSlot,
  sanremoWarningKeys,
} from '../../classes/preparationDevice/sanremo/sanremo-api';
import { isSanremoBrewing } from '../../classes/preparationDevice/sanremo/sanremo-stop-rules';

/**
 * The machine page of a Sanremo YOU (concept K9 V4, frames k9-sanremo and
 * k9-sr-*): which firmware it runs, what its socket reports, and what its
 * temperatures, scheduler and care may do.
 */

/** The firmware the user says the machine runs; custom is YOUmod Power. */
export type SanremoFirmware = 'standard' | 'custom';

export function firmwareOf(
  params: Readonly<Record<string, unknown>> | undefined,
): SanremoFirmware {
  return params?.firmware === 'custom' ? 'custom' : 'standard';
}

/**
 * Care and energy work only when custom is chosen and the machine has
 * reported YOUmod on this connection; until then the page says so.
 */
export type SanremoFirmwareState = 'standard' | 'notDetected' | 'detected';

export function firmwareState(
  choice: SanremoFirmware,
  detected: boolean,
): SanremoFirmwareState {
  if (choice === 'standard') {
    return 'standard';
  }
  return detected ? 'detected' : 'notDetected';
}

/** The wizard proposes custom when the machine sends YOUmod values. */
export function suggestedFirmware(detected: boolean): SanremoFirmware {
  return detected ? 'custom' : 'standard';
}

/** Whether the setpoints were read: the page shows only what the machine said. */
export type SanremoReach = 'reading' | 'read' | 'away';

/** A part of the page: usable, greyed out with the reason, or not there. */
export type SanremoPartState = 'open' | 'locked' | 'hidden';

export interface SanremoParts {
  readonly temperatures: SanremoPartState;
  readonly schedule: SanremoPartState;
  readonly profiles: SanremoPartState;
  readonly care: SanremoPartState;
}

/**
 * Every part stays in view, greyed out while the machine cannot answer, so
 * the page does not change its shape when it connects. Profiles live in
 * BeanConqueror and are open with custom chosen; only loading one onto the
 * machine waits for YOUmod, and care waits for it and for the machine.
 */
export function sanremoParts(
  firmware: SanremoFirmwareState,
  reach: SanremoReach,
): SanremoParts {
  const custom = firmware !== 'standard';
  let care: SanremoPartState = 'hidden';
  if (custom) {
    care = careLock(firmware, reach) ? 'locked' : 'open';
  }
  return {
    temperatures: reach === 'read' ? 'open' : 'locked',
    schedule: reach === 'away' ? 'locked' : 'open',
    profiles: custom ? 'open' : 'hidden',
    care,
  };
}

/** Why care waits, as a text key; empty when it may send. Away is said first. */
export function careLock(
  firmware: SanremoFirmwareState,
  reach: SanremoReach,
): string {
  if (reach === 'away') {
    return 'SANREMO_MACHINE_AWAY';
  }
  return firmware === 'detected' ? '' : 'SANREMO_MACHINE_CARE_NOT_DETECTED';
}

/** A dropped socket makes what was read old: it may have changed at the machine. */
export function goesAway(reach: SanremoReach, wentOffline: boolean): boolean {
  return reach === 'read' && wentOffline;
}

/**
 * Whether a signal (the socket coming up, Check again, a tap on a value it
 * could not read) asks the machine again: when nothing answered or something
 * is missing. Only signals ask, so a machine that keeps refusing is not
 * asked in a loop.
 */
export function readsAgain(reach: SanremoReach, incomplete: boolean): boolean {
  return reach === 'away' || (reach === 'read' && incomplete);
}

/** What the page shows of the latest socket status. */
export interface SanremoTelemetry {
  /** 0 off, 1 on, 2 standby (eco). */
  readonly status: number;
  readonly alarms: number;
  readonly warnings: number;
  readonly coffeeCelsius: number;
  /** Undefined when the frame does not carry it, so no 0 °C is shown. */
  readonly steamCelsius?: number;
  /** Steam boiler pressure now, in bar. */
  readonly steamBar?: number;
  /** A shot, rinse or paddle runs: care waits. */
  readonly brewing: boolean;
}

interface SanremoFrame {
  readonly status?: number;
  readonly alarms?: number;
  readonly warnings?: number;
  readonly tempBoilerCoffe?: number;
  /** Spelled so by the machine. */
  readonly tempBolierServices?: number;
  readonly pumpServicesPress?: number;
  readonly groupStatus?: number;
  readonly statusPhase?: number;
}

/** Undefined until the socket has sent a status. */
export function sanremoTelemetry(
  frame: SanremoFrame | undefined,
): SanremoTelemetry | undefined {
  if (!frame) {
    return undefined;
  }
  return {
    status: frame.status ?? 0,
    alarms: frame.alarms ?? 0,
    warnings: frame.warnings ?? 0,
    coffeeCelsius: frame.tempBoilerCoffe ?? 0,
    steamCelsius: finite(frame.tempBolierServices),
    // The documentation shows bar (1.92), the Wi-Fi module sends hundredths:
    // 80 at 116.5 °C and 202 at 134.3 °C, as saturated steam has it.
    steamBar: divided(finite(frame.pumpServicesPress), 100),
    brewing: isSanremoBrewing(frame.groupStatus, frame.statusPhase),
  };
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function divided(value: number | undefined, by: number): number | undefined {
  return value === undefined ? undefined : value / by;
}

/** The alarm and warning bits as text keys; an alarm makes it an alert. */
export function machineReport(
  telemetry: SanremoTelemetry | undefined,
): { readonly alarm: boolean; readonly keys: readonly string[] } | undefined {
  if (!telemetry) {
    return undefined;
  }
  const alarms = sanremoAlarmKeys(telemetry.alarms);
  const keys = [...alarms, ...sanremoWarningKeys(telemetry.warnings)];
  return keys.length > 0 ? { alarm: alarms.length > 0, keys } : undefined;
}

/** Backflush and purge need the machine on and no shot running. */
export type SanremoCareState = 'ready' | 'standby' | 'brewing' | 'unknown';

export function careState(
  telemetry: SanremoTelemetry | undefined,
): SanremoCareState {
  if (!telemetry) {
    return 'unknown';
  }
  if (telemetry.status !== 1) {
    return 'standby';
  }
  return telemetry.brewing ? 'brewing' : 'ready';
}

/** Seconds of a purge (YOUmod cmd 9 takes 1.0–10.0 s). */
export const SANREMO_PURGE_SECONDS = { min: 1, max: 10, step: 1 } as const;
export const SANREMO_PURGE_DEFAULT = 3;

/** Deck light levels in percent (cmd 7); the machine does not report them. */
export const SANREMO_DECK_LIGHT = [0, 30, 60, 100] as const;
export const SANREMO_DECK_LIGHT_DEFAULT = 60;

export type SanremoSetpointKey = 'coffee' | 'group' | 'steam';

export type SanremoSetpoints = Readonly<Record<SanremoSetpointKey, number>>;

const SETPOINT_KEYS: readonly SanremoSetpointKey[] = [
  'coffee',
  'group',
  'steam',
];

/** A setpoint or the scheduler the machine did not give; nothing read yet is no gap. */
export function readIncomplete(
  setpoints: Partial<SanremoSetpoints> | undefined,
  scheduleUnreadable: boolean,
): boolean {
  return (
    scheduleUnreadable ||
    (!!setpoints && SETPOINT_KEYS.some((key) => setpoints[key] === undefined))
  );
}

/**
 * The three setpoints are read one by one: a value the machine refuses or
 * answers unreadably stays out, the others are shown. It counts as reached
 * only with a value or a Sanremo refusal ({"result":false}); another device
 * at the address answers too, but not like that.
 */
export function setpointsRead(
  results: Readonly<Record<SanremoSetpointKey, PromiseSettledResult<number>>>,
): { reach: 'read' | 'away'; values: Partial<SanremoSetpoints> } {
  const values: Partial<Record<SanremoSetpointKey, number>> = {};
  let answered = false;
  for (const key of SETPOINT_KEYS) {
    const result = results[key];
    if (result.status === 'fulfilled') {
      values[key] = result.value;
      answered = true;
    } else {
      const reason: unknown = result.reason;
      answered ||=
        reason instanceof SanremoApiError && reason.code === 'REJECTED';
    }
  }
  return { reach: answered ? 'read' : 'away', values };
}

/** Steps are tenths; anything smaller is no change. */
const SAME = 0.05;

/** Only values both sides hold; a value the machine did not give is never sent. */
export function changedSetpoints(
  before: Partial<SanremoSetpoints>,
  after: Partial<SanremoSetpoints>,
): SanremoSetpointKey[] {
  return SETPOINT_KEYS.filter(
    (key) =>
      before[key] !== undefined &&
      after[key] !== undefined &&
      Math.abs(after[key] - before[key]) >= SAME,
  );
}

/**
 * After the machine took a value, BeanConqueror reads it back: what it now
 * holds is either what was sent, or something else that the sheet names. A
 * read back the machine refuses leaves the value taken but unconfirmed; one
 * that fails otherwise, e.g. over the connection, leaves it unverified.
 */
export function setpointOutcome(
  sent: number,
  readBack: PromiseSettledResult<number>,
): 'accepted' | 'differs' | 'unconfirmed' | 'unverified' {
  if (readBack.status === 'rejected') {
    const reason: unknown = readBack.reason;
    return reason instanceof SanremoApiError && reason.code === 'REJECTED'
      ? 'unconfirmed'
      : 'unverified';
  }
  return Math.abs(readBack.value - sent) < SAME ? 'accepted' : 'differs';
}

/** "06:45". */
export function clockText(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * The days of a window, Monday first: three days or more in a row as
 * "Mo–Fr", the others separated by commas.
 */
export function daysText(mask: number, names: readonly string[]): string {
  const parts: string[] = [];
  let day = 0;
  while (day < 7) {
    if (!(mask & (1 << day))) {
      day++;
      continue;
    }
    let end = day;
    while (end + 1 < 7 && mask & (1 << (end + 1))) {
      end++;
    }
    if (end - day >= 2) {
      parts.push(`${names[day]}–${names[end]}`);
    } else {
      for (let each = day; each <= end; each++) {
        parts.push(names[each]);
      }
    }
    day = end + 1;
  }
  return parts.join(', ');
}

export interface SanremoWindow {
  /** 1 to 6, the slot of the machine. */
  readonly slot: number;
  readonly value: SanremoSchedulerSlot;
}

/** A window without days never switches; it counts as a free slot. */
function used(slot: SanremoSchedulerSlot | null): slot is SanremoSchedulerSlot {
  return !!slot && slot.days > 0;
}

export function scheduleWindows(scheduler: SanremoScheduler): SanremoWindow[] {
  return scheduler.slots.flatMap((value, index) =>
    used(value) ? [{ slot: index + 1, value }] : [],
  );
}

/** The slot a new window goes to; undefined when all six are used. */
export function freeWindow(scheduler: SanremoScheduler): number | undefined {
  const index = scheduler.slots.findIndex((slot) => !used(slot));
  return index < 0 ? undefined : index + 1;
}

/** Both switch alike, or both are free slots. */
export function sameWindow(
  a: SanremoSchedulerSlot | null,
  b: SanremoSchedulerSlot | null,
): boolean {
  if (!used(a) || !used(b)) {
    return !used(a) && !used(b);
  }
  return (Object.keys(a) as (keyof SanremoSchedulerSlot)[]).every(
    (key) => a[key] === b[key],
  );
}

/**
 * What the machine holds after it took a window. `afterSwapped` is the
 * contradiction of the documentation on ecoMode showing on a machine.
 */
export type SanremoWindowOutcome = 'accepted' | 'afterSwapped' | 'differs';

export function windowOutcome(
  sent: SanremoSchedulerSlot,
  held: SanremoSchedulerSlot | null,
): SanremoWindowOutcome {
  if (sameWindow(sent, held)) {
    return 'accepted';
  }
  return held && sameWindow({ ...sent, after: held.after }, held)
    ? 'afterSwapped'
    : 'differs';
}
