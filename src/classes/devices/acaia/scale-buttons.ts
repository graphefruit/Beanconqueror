/**
 * Scale buttons. The Open Protocol module passes over key items (section 6.1), so the
 * driver reads them from the frames itself, as the old decoder did: an event message whose
 * first item is a key item (08), told apart by its data byte and the id of the next item.
 */
import {
  Frame,
  FrameReader,
  MessageType,
  readEventItems,
  TimerReading,
} from './open-protocol';

export enum ScaleButton {
  TARE = 'tare',
  START = 'start',
  STOP = 'stop',
  RESET = 'reset',
  UNKNOWN = 'unknown',
}

export interface ButtonPress {
  readonly button: ScaleButton;
  /** For stop and reset: the timer item of the message in ms, else 0. */
  readonly timeMs: number;
}

const KEY_ITEM = 0x08;
const WEIGHT_ITEM = 0x05;
const TIMER_ITEM = 0x07;
/** The length byte, the key item's id and its data byte. */
const KEY_MESSAGE_MIN_LENGTH = 3;

/** Key data and next item id of each button, as in decoder.ts before the rewrite. */
const BUTTONS: readonly (readonly [number, number, ScaleButton])[] = [
  [0x00, WEIGHT_ITEM, ScaleButton.TARE],
  [0x08, WEIGHT_ITEM, ScaleButton.START],
  [0x0a, TIMER_ITEM, ScaleButton.STOP],
  [0x09, TIMER_ITEM, ScaleButton.RESET],
];

/** Reads the button presses of a notification; returns the reader for the next one. */
export function readButtons(
  reader: FrameReader,
  notification: ArrayLike<number>,
  timerItemLength: 3 | 4,
): { reader: FrameReader; presses: ButtonPress[] } {
  const fed = reader.feed(notification);
  const presses: ButtonPress[] = [];
  for (const result of fed.results) {
    if (result.kind === 'frame') {
      const press = buttonOf(result.frame, timerItemLength);
      if (press !== null) {
        presses.push(press);
      }
    }
  }
  return { reader: fed.reader, presses };
}

/** The button an event message reports, or null when it holds no key item first. */
export function buttonOf(
  frame: Frame,
  timerItemLength: 3 | 4,
): ButtonPress | null {
  const payload = frame.payload;
  if (
    frame.type !== MessageType.EVENT ||
    payload.length < KEY_MESSAGE_MIN_LENGTH ||
    payload[0] < KEY_MESSAGE_MIN_LENGTH ||
    payload[1] !== KEY_ITEM
  ) {
    return null;
  }
  const data = payload[2];
  const next =
    payload[0] > KEY_MESSAGE_MIN_LENGTH ? payload[KEY_MESSAGE_MIN_LENGTH] : -1;
  const match = BUTTONS.find(([key, item]) => key === data && item === next);
  const button = match ? match[2] : ScaleButton.UNKNOWN;
  const timed = button === ScaleButton.STOP || button === ScaleButton.RESET;
  return {
    button,
    timeMs: timed ? timerMs(payload, timerItemLength) : 0,
  };
}

function timerMs(payload: Uint8Array, timerItemLength: 3 | 4): number {
  const timer = readEventItems(payload, timerItemLength).find(
    (item): item is TimerReading => item.kind === 'timer',
  );
  if (timer === undefined) {
    return 0;
  }
  return timer.minutes * 60_000 + timer.seconds * 1_000 + timer.tenths * 100;
}
