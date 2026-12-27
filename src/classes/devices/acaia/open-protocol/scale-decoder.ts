/**
 * Turns notification bytes from one connected scale into readings, applying the model
 * rules: the unit offset of status messages (section 6.5), weight decimals from the status
 * unit on Cinco and Pyxis (section 6.7), the timer after a reset (section 6.3) and Pyxis2
 * timer messages (section 6.8).
 *
 * The decoder is a value: `feed` and `noteTimerCommand` return the decoder to use next.
 * Create a new one for every connection. The behaviour follows Acaia's reference session
 * (python/src/acaia_sdk/_session/core.py at the pinned commit).
 *
 * That reference is Acaia SDK, Copyright 2026 Acaia Corp., licensed under the Apache
 * License 2.0: see `__tests__/vectors/NOTICE` and `__tests__/vectors/LICENSE`.
 */
import { TimerAction } from './commands';
import { MessageType } from './frame';
import { FrameError, FrameReader } from './frame-reader';
import {
  BatteryReading,
  readEventItems,
  readStatus,
  readTimerMessage,
  StatusReading,
  TimerReading,
  TimerState,
  WeightReading,
  WeightUnit,
  withStatusDecimals,
} from './messages';
import { ModelRules } from './models';

export type ScaleReading =
  | WeightReading
  | TimerReading
  | BatteryReading
  | { readonly kind: 'status'; readonly status: StatusReading }
  | { readonly kind: 'timer-state'; readonly state: TimerState };

export interface DecodeResult {
  readonly decoder: ScaleDecoder;
  readonly readings: ScaleReading[];
  /** Number of valid frames, to feed the connection-lost check (section 4). */
  readonly validFrames: number;
  readonly errors: FrameError[];
}

/** What the decoder remembers between notifications. */
interface DecoderState {
  readonly reader: FrameReader;
  /** Unit from the most recent status message, if the model reports it. */
  readonly statusUnit: WeightUnit | null;
  /**
   * Timer state from the most recent timer message (section 6.8). Null before the first
   * one and after every timer command, since the scale reports only changes made on it.
   */
  readonly timerState: TimerState | null;
  /**
   * State byte of the most recent timer item (Onyx sends one, section 6.3). Null when the
   * model sends none, and after every timer command until the next item.
   */
  readonly itemTimerState: TimerState | null;
  /** The last timer command sent on this connection. */
  readonly lastTimerCommand: TimerAction | null;
  /** A reset was sent and its first zero reading has not arrived yet (section 6.3). */
  readonly awaitsResetReading: boolean;
  /** The timer item the scale keeps repeating after a reset, shown as zero. */
  readonly resetResidue: TimerReading | null;
}

const INITIAL_STATE: DecoderState = {
  reader: new FrameReader(),
  statusUnit: null,
  timerState: null,
  itemTimerState: null,
  lastTimerCommand: null,
  awaitsResetReading: false,
  resetResidue: null,
};

export class ScaleDecoder {
  constructor(
    public readonly rules: ModelRules,
    private readonly state: DecoderState = INITIAL_STATE,
  ) {}

  /** Unit from the most recent status message, if the model reports it. */
  public get statusUnit(): WeightUnit | null {
    return this.state.statusUnit;
  }

  /**
   * The timer state the scale last reported, or null when it is not known: before its first
   * report, and after every timer command until the next one. Pyxis2 reports it in timer
   * messages (section 6.8), Onyx in the state byte of its timer items (section 6.3).
   */
  public get timerState(): TimerState | null {
    return this.state.timerState ?? this.state.itemTimerState;
  }

  /**
   * Whether a start must be preceded by a reset (section 5.5): on Onyx and Pyxis2 a stopped
   * timer ignores start. Uses the reported state when known, otherwise the last command
   * sent. When neither is known it returns false, since resetting a running timer would
   * restart it. Evaluate it when the start is about to be written.
   */
  public needsResetBeforeStart(): boolean {
    if (!this.rules.resetBeforeStart) {
      return false;
    }
    const known = this.timerState;
    if (known !== null) {
      return known === 'stopped';
    }
    return this.state.lastTimerCommand === TimerAction.STOP;
  }

  /** Call this for every timer command sent; it returns the decoder to use next. */
  public noteTimerCommand(action: TimerAction): ScaleDecoder {
    return new ScaleDecoder(this.rules, {
      ...this.state,
      timerState: null,
      itemTimerState: null,
      lastTimerCommand: action,
      awaitsResetReading:
        this.state.awaitsResetReading || action === TimerAction.RESET,
    });
  }

  public feed(notification: ArrayLike<number>): DecodeResult {
    const { reader, results } = this.state.reader.feed(notification);
    let state: DecoderState = { ...this.state, reader };
    const readings: ScaleReading[] = [];
    const errors: FrameError[] = [];
    let validFrames = 0;
    for (const result of results) {
      if (result.kind === 'error') {
        errors.push(result.error);
        continue;
      }
      validFrames++;
      const decoded = this.decodeFrame(
        state,
        result.frame.type,
        result.frame.payload,
      );
      state = decoded.state;
      readings.push(...decoded.readings);
    }
    return {
      decoder: new ScaleDecoder(this.rules, state),
      readings,
      validFrames,
      errors,
    };
  }

  private decodeFrame(
    state: DecoderState,
    type: MessageType,
    payload: Uint8Array,
  ): { state: DecoderState; readings: ScaleReading[] } {
    switch (type) {
      case MessageType.STATUS: {
        const status = readStatus(payload, this.rules.statusUnitOffset);
        if (status === null) {
          return { state, readings: [] };
        }
        return {
          state: { ...state, statusUnit: status.unit ?? state.statusUnit },
          readings: [{ kind: 'status', status }],
        };
      }
      case MessageType.EVENT:
        return this.decodeEvent(state, payload);
      case MessageType.TIMER: {
        const timerState = this.rules.sendsTimerMessages
          ? readTimerMessage(payload)
          : null;
        if (timerState === null) {
          return { state, readings: [] };
        }
        return {
          state: { ...state, timerState },
          readings: [{ kind: 'timer-state', state: timerState }],
        };
      }
      default:
        return { state, readings: [] };
    }
  }

  private decodeEvent(
    initial: DecoderState,
    payload: Uint8Array,
  ): { state: DecoderState; readings: ScaleReading[] } {
    let state = initial;
    const readings: ScaleReading[] = [];
    for (const item of readEventItems(payload, this.rules.timerItemLength)) {
      if (item.kind === 'weight') {
        readings.push(
          this.rules.decimalsFromStatus
            ? withStatusDecimals(item, state.statusUnit)
            : item,
        );
      } else if (item.kind === 'timer') {
        const timer = this.decodeTimer(state, item);
        state = timer.state;
        readings.push(timer.reading);
      } else {
        readings.push(item);
      }
    }
    return { state, readings };
  }

  /**
   * Report the timer as zero after a reset while the scale repeats the same item: Pearl
   * sends `00 00 02` after every reset, which would read 0.2 s (section 6.3). A timer item
   * without a state byte takes the state of the last timer message.
   */
  private decodeTimer(
    initial: DecoderState,
    item: TimerReading,
  ): { state: DecoderState; reading: TimerReading } {
    // A 4-byte item always reports a state; an unlisted state byte makes it unknown.
    let state =
      this.rules.timerItemLength === 4
        ? { ...initial, itemTimerState: item.state }
        : initial;
    if (state.awaitsResetReading && item.minutes === 0 && item.seconds === 0) {
      state = { ...state, awaitsResetReading: false, resetResidue: item };
    }
    let reading = item;
    if (sameTimer(item, state.resetResidue)) {
      reading = { ...item, tenths: 0 };
    } else {
      state = { ...state, resetResidue: null };
    }
    if (this.rules.sendsTimerMessages && reading.state === null) {
      reading = { ...reading, state: state.timerState };
    }
    return { state, reading };
  }
}

function sameTimer(a: TimerReading, b: TimerReading | null): boolean {
  return (
    b !== null &&
    a.minutes === b.minutes &&
    a.seconds === b.seconds &&
    a.tenths === b.tenths &&
    a.state === b.state
  );
}
