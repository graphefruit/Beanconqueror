/**
 * The custom firmware YOUmod Power (12.13+) reports through the standard
 * field `doses.keyTea` of the socket status: tagged values far above the
 * tea dose of the standard firmware (0–250). Ranges from the YOUmod app:
 * 10000–15500 group temperature with energy mode, 16000+ USB state,
 * 20000–28250 pro mode values, 30000/31000 profile order and hidden profiles,
 * 32000+ the revision of the Power firmware (since rev 148; 156 is 12.36).
 *
 * The first group temperature or revision proves the custom firmware. The
 * tags pause during a shot and an upload, so the detection is kept for the
 * connection and starts again with every new connection.
 */

export type YoumodEcoMode = 'ready' | 'lowReady' | 'coffeeEco';

export type YoumodTag =
  | {
      readonly kind: 'group';
      readonly celsius: number;
      readonly eco: YoumodEcoMode;
    }
  | {
      readonly kind: 'usb';
      readonly host: number;
      readonly busy: boolean;
      readonly stick: number;
      /** What the power board needs for an update: host 2, stick 1, not busy. */
      readonly ready: boolean;
    }
  | { readonly kind: 'proDose'; readonly halfGrams: number }
  | { readonly kind: 'proFlags'; readonly flags: number }
  | { readonly kind: 'proOutput'; readonly tenthGrams: number }
  | { readonly kind: 'proLoss'; readonly ml: number }
  | { readonly kind: 'proVolume'; readonly ml: number }
  | {
      readonly kind: 'order';
      readonly position: number;
      readonly selection: number;
    }
  | { readonly kind: 'hidden'; readonly block: number; readonly bits: number }
  | { readonly kind: 'powerRev'; readonly rev: number };

const GROUP_RANGES: readonly (readonly [number, YoumodEcoMode])[] = [
  [10000, 'ready'],
  [12000, 'lowReady'],
  [14000, 'coffeeEco'],
];
const GROUP_SPAN = 1500;
/** Slots of the machine, for the order tags. */
const SLOTS = 28;

/** Null for standard values, echoes of writes and anything unknown. */
export function decodeYoumodTag(value: unknown): YoumodTag | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return null;
  }
  for (const [base, eco] of GROUP_RANGES) {
    if (value >= base && value <= base + GROUP_SPAN) {
      return { kind: 'group', celsius: (value - base) / 10, eco };
    }
  }
  const raw = (base: number, max: number) =>
    value >= base && value <= base + max ? value - base : null;
  const usb = raw(16000, 255);
  if (usb !== null) {
    const host = (usb >> 5) & 7;
    const busy = ((usb >> 4) & 1) === 1;
    const stick = usb & 0x0f;
    return {
      kind: 'usb',
      host,
      busy,
      stick,
      ready: host === 2 && stick === 1 && !busy,
    };
  }
  const simple: readonly [number, number, (v: number) => YoumodTag][] = [
    [20000, 255, (v) => ({ kind: 'proDose', halfGrams: v })],
    [22000, 31, (v) => ({ kind: 'proFlags', flags: v })],
    [24000, 1200, (v) => ({ kind: 'proOutput', tenthGrams: v })],
    [26000, 120, (v) => ({ kind: 'proLoss', ml: v })],
    [28000, 250, (v) => ({ kind: 'proVolume', ml: v })],
    [32000, 999, (v) => ({ kind: 'powerRev', rev: v })],
  ];
  for (const [base, max, tag] of simple) {
    const v = raw(base, max);
    if (v !== null) {
      return tag(v);
    }
  }
  const order = raw(30000, 891);
  if (order !== null) {
    const position = Math.trunc(order / 32);
    const selection = order % 32;
    return position < SLOTS && selection < SLOTS
      ? { kind: 'order', position, selection }
      : null;
  }
  const hidden = raw(31000, 511);
  return hidden !== null
    ? { kind: 'hidden', block: Math.trunc(hidden / 128), bits: hidden % 128 }
    : null;
}

/** `doses.keyTea` of a socket status, or undefined. */
export function readKeyTea(frame: unknown): number | undefined {
  const doses =
    frame && typeof frame === 'object'
      ? (frame as { doses?: unknown }).doses
      : undefined;
  const keyTea =
    doses && typeof doses === 'object'
      ? (doses as { keyTea?: unknown }).keyTea
      : undefined;
  return typeof keyTea === 'number' ? keyTea : undefined;
}

export interface YoumodState {
  readonly detected: boolean;
  /** Last reported group temperature in °C. */
  readonly groupCelsius?: number;
  readonly eco?: YoumodEcoMode;
  /** Revision of the Power firmware; unknown until its tag came on this connection. */
  readonly powerRev?: number;
}

/** Stop over the socket with value 0, 245 and the heartbeat 246. */
export const YOUMOD_REV_WIFI_STOP = 156;
/** The final weight after a shot (cmd 13/14). */
export const YOUMOD_REV_FINAL_WEIGHT = 158;

export function youmodRevAtLeast(state: YoumodState, rev: number): boolean {
  return state.detected && (state.powerRev ?? -1) >= rev;
}

/** Start of every connection. */
export const YOUMOD_NOT_SEEN: YoumodState = { detected: false };

/** Returns the same state when the frame changes nothing. */
export function noteYoumodFrame(
  state: YoumodState,
  frame: unknown,
): YoumodState {
  const tag = decodeYoumodTag(readKeyTea(frame));
  if (tag?.kind === 'group') {
    return {
      ...state,
      detected: true,
      groupCelsius: tag.celsius,
      eco: tag.eco,
    };
  }
  if (tag?.kind === 'powerRev' && tag.rev !== state.powerRev) {
    return { ...state, detected: true, powerRev: tag.rev };
  }
  return state;
}
