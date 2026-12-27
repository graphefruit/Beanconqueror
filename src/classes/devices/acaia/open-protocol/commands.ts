/**
 * The commands an application sends (section 5 of the Acaia Open Protocol).
 *
 * These are the only messages an application may send, with exactly these payloads
 * (section 9): other message types can change the scale's settings.
 */
import { encodeFrame, MessageType } from './frame';

/** The identification string every application sends (section 5.2). */
const IDENTITY = '012345678901234';

/** What a timer command asks the scale to do (section 5.5). */
export enum TimerAction {
  START = 0x00,
  RESET = 0x01,
  STOP = 0x02,
}

/** Event intervals for the notification request, in seconds (section 5.3). */
export interface EventIntervals {
  readonly weight: number;
  readonly battery: number;
  readonly timer: number;
}

/** The usual intervals: weight every 0.1 s, battery every 20 s, timer every 0.5 s. */
export const USUAL_EVENT_INTERVALS: EventIntervals = {
  weight: 0.1,
  battery: 20,
  timer: 0.5,
};

const TIMER_ACTIONS: ReadonlySet<number> = new Set([
  TimerAction.START,
  TimerAction.RESET,
  TimerAction.STOP,
]);

const TENTH_OF_SECOND = 0.1;
const TEN_SECONDS = 10;
const BYTE_MAX = 0xff;

/** Heartbeat (section 5.1). Only for scales whose name begins with PROCHBT. */
export function heartbeatCommand(): Uint8Array {
  return command(MessageType.HEARTBEAT, [0x02, 0x00]);
}

/** Identify (section 5.2). */
export function identifyCommand(): Uint8Array {
  return command(
    MessageType.IDENTIFY,
    Array.from(IDENTITY, (character) => character.charCodeAt(0)),
  );
}

/** Notification request (section 5.3). */
export function notificationRequestCommand(
  intervals: EventIntervals = USUAL_EVENT_INTERVALS,
): Uint8Array {
  const weight = intervalByte(intervals.weight, TENTH_OF_SECOND);
  const battery = intervalByte(intervals.battery, TEN_SECONDS);
  const timer = intervalByte(intervals.timer, TENTH_OF_SECOND);
  return command(MessageType.EVENT, [
    0x09,
    0x00,
    weight,
    0x01,
    battery,
    0x02,
    timer,
    0x03,
    0x04,
  ]);
}

/** Tare (section 5.4). */
export function tareCommand(): Uint8Array {
  return command(MessageType.TARE, [0x00]);
}

/** Status request (section 5.6). */
export function statusRequestCommand(): Uint8Array {
  return command(MessageType.STATUS_REQUEST, [0x00]);
}

/**
 * Timer start, stop or reset (section 5.5). `counter` is 0 for the first timer command of
 * a connection and goes up by one for each one after it; use {@link TimerCounter}.
 */
export function timerCommand(action: TimerAction, counter: number): Uint8Array {
  if (!TIMER_ACTIONS.has(action)) {
    throw new RangeError(`Timer action must be 0, 1 or 2, got ${action}`);
  }
  if (!Number.isInteger(counter) || counter < 0 || counter > BYTE_MAX) {
    throw new RangeError(`Timer counter must be 0 to 255, got ${counter}`);
  }
  return command(MessageType.TIMER, [counter, action]);
}

/**
 * The per-connection counter of timer commands (section 5.5). Starts at 0 and wraps to 0
 * after 255. Create a new one for every connection.
 */
export class TimerCounter {
  private next = 0;

  /** The counter for the next timer command. */
  public take(): number {
    const value = this.next;
    this.next = (this.next + 1) % (BYTE_MAX + 1);
    return value;
  }
}

/**
 * Convert an interval in seconds to a number of units, rounded half away from zero and
 * kept between 1 and 255. A value that is not a number gives 1.
 */
export function intervalByte(seconds: number, unit: number): number {
  const units = seconds / unit;
  if (Number.isNaN(units) || units < 1) {
    return 1;
  }
  if (units >= BYTE_MAX) {
    return BYTE_MAX;
  }
  return Math.max(1, Math.floor(units + 0.5));
}

function command(type: MessageType, payload: number[]): Uint8Array {
  return encodeFrame({ type, payload: Uint8Array.from(payload) });
}
