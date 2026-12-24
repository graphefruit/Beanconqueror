/**
 * Frames, commands and messages of the Acaia Open Protocol 1.0
 * (https://github.com/acaia/AcaiaSDK/blob/main/protocol/acaia-open-protocol.md, CC BY 4.0,
 * Copyright 2026 Acaia Corp.). Section numbers below refer to that document.
 */

export type AcaiaModel =
  | 'cinco'
  | 'cosmo'
  | 'lunar'
  | 'onyx'
  | 'other'
  | 'pearl'
  | 'pearl_or_lunar'
  | 'pearl_s'
  | 'pyxis'
  | 'pyxis_2'
  | 'umbra';

export type AcaiaUnit = 'g' | 'oz';

export interface AcaiaTraits {
  /** null for a name LunarScale.test accepted before the protocol, such as LUNAR1234. */
  model: AcaiaModel | null;
  heartbeat: boolean;
  hasTimer: boolean;
  timerItemLength: 3 | 4;
  /** Offset of the unit byte in the status message, null when it is not reported. */
  unitOffset: 2 | 4 | null;
  decimalsFromStatus: boolean;
}

const HEADER = [0xef, 0xdd] as const;
const HEARTBEAT_PREFIX = 'PROCHBT';
const OUNCE_IN_GRAMS = 28.349523125;

// Section 7.
const PREFIXES: readonly (readonly [string, AcaiaModel])[] = [
  ['ACAIAL', 'lunar'],
  ['ACAIAM-O', 'onyx'],
  ['ACAIAP', 'pearl'],
  ['ACAIAS', 'other'],
  ['ACAIAS-P', 'pyxis_2'],
  ['CINCO', 'cinco'],
  ['COSMO', 'cosmo'],
  ['INFOS', 'pearl_or_lunar'],
  ['LUNAR-', 'lunar'],
  ['PEARL', 'pearl'],
  ['PEARLS', 'pearl_s'],
  [HEARTBEAT_PREFIX, 'pearl_or_lunar'],
  ['PYXIS', 'pyxis'],
  ['UMBRA', 'umbra'],
];

/** Section 2.1: only a to z ignore case, nothing is trimmed. */
function startsWithPrefix(name: string, prefix: string): boolean {
  if (name.length < prefix.length) {
    return false;
  }
  for (let i = 0; i < prefix.length; i++) {
    let code = name.charCodeAt(i);
    if (code >= 0x61 && code <= 0x7a) {
      code -= 0x20;
    }
    if (code !== prefix.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

function longestPrefix(name: string): readonly [string, AcaiaModel] | null {
  let best: readonly [string, AcaiaModel] | null = null;
  for (const entry of PREFIXES) {
    if (
      startsWithPrefix(name, entry[0]) &&
      entry[0].length > (best?.[0].length ?? 0)
    ) {
      best = entry;
    }
  }
  return best;
}

export function acaiaTraits(name: string): AcaiaTraits {
  const match = longestPrefix(name);
  const model = match?.[1] ?? null;
  let unitOffset: 2 | 4 | null = 2;
  if (model === 'onyx') {
    unitOffset = null;
  } else if (
    model === 'cosmo' ||
    model === 'other' ||
    model === 'pyxis_2' ||
    model === 'umbra'
  ) {
    unitOffset = 4;
  }
  return {
    model,
    heartbeat: match?.[0] === HEARTBEAT_PREFIX,
    hasTimer: model !== null && model !== 'umbra' && model !== 'other',
    timerItemLength: model === 'onyx' ? 4 : 3,
    unitOffset,
    decimalsFromStatus: model === 'cinco' || model === 'pyxis',
  };
}

/** Models that take the open protocol in every connection mode. */
const OPEN_MODELS: readonly AcaiaModel[] = [
  'pyxis_2',
  'other',
  'umbra',
  'cosmo',
  'onyx',
];

/**
 * Whether the scale with this name takes the open protocol in every connection mode, so that
 * neither the mode nor the heartbeat of the legacy modes changes anything for it.
 */
export function isAlwaysOpenAcaia(name: string): boolean {
  const { model } = acaiaTraits(name);
  return model !== null && OPEN_MODELS.includes(model);
}

export function checksum(payload: ArrayLike<number>): [number, number] {
  let even = 0;
  let odd = 0;
  for (let i = 0; i < payload.length; i++) {
    if (i % 2 === 0) {
      even = (even + payload[i]) & 0xff;
    } else {
      odd = (odd + payload[i]) & 0xff;
    }
  }
  return [even, odd];
}

function command(type: number, payload: readonly number[]): Uint8Array {
  return new Uint8Array([...HEADER, type, ...payload, ...checksum(payload)]);
}

export enum TimerAction {
  START = 0,
  RESET = 1,
  STOP = 2,
}

export const heartbeatCommand = () => command(0x00, [0x02, 0x00]);

/** The ASCII characters 012345678901234, the same for every scale (section 5.2). */
export const identifyCommand = () =>
  command(
    0x0b,
    [...'012345678901234'].map((c) => c.charCodeAt(0)),
  );

/** Weight every 0.1 s, battery every 20 s, timer every 0.5 s (section 5.3). */
export const notificationRequestCommand = () =>
  command(0x0c, [0x09, 0x00, 0x01, 0x01, 0x02, 0x02, 0x05, 0x03, 0x04]);

/** The scale answers with one status message (section 5.6). */
export const statusRequestCommand = () => command(0x06, [0x00]);

export const tareCommand = () => command(0x04, [0x00]);

export const timerCommand = (counter: number, action: TimerAction) =>
  command(0x0d, [counter & 0xff, action]);

export interface AcaiaFrame {
  type: number;
  payload: Uint8Array;
}

export type AssemblerResult =
  { frame: AcaiaFrame } | { error: 'checksum' | 'length' };

export const STATUS_MESSAGE = 0x08;
export const EVENT_MESSAGE = 0x0c;
const TIMER_MESSAGE = 0x0d;

/** Finds the frames in the stream of notification values (section 3.2). */
export class FrameAssembler {
  private buffer = new Uint8Array(0);

  public push(chunk: Uint8Array): AssemblerResult[] {
    const bytes = new Uint8Array(this.buffer.length + chunk.length);
    bytes.set(this.buffer);
    bytes.set(chunk, this.buffer.length);
    const results: AssemblerResult[] = [];
    let start = 0;
    for (;;) {
      const header = this.findHeader(bytes, start);
      if (header < 0) {
        // The DD of a final EF can arrive with the next notification.
        start =
          bytes[bytes.length - 1] === HEADER[0]
            ? bytes.length - 1
            : bytes.length;
        break;
      }
      start = header;
      const step = this.readFrame(bytes, start);
      if (step === null) {
        break;
      }
      if (step.result) {
        results.push(step.result);
      }
      start += step.consumed;
    }
    this.buffer = bytes.slice(start);
    return results;
  }

  private findHeader(bytes: Uint8Array, from: number): number {
    for (let i = from; i < bytes.length - 1; i++) {
      if (bytes[i] === HEADER[0] && bytes[i + 1] === HEADER[1]) {
        return i;
      }
    }
    return -1;
  }

  /** null while the frame is incomplete; consumed 2 skips a rejected header. */
  private readFrame(
    bytes: Uint8Array,
    start: number,
  ): { consumed: number; result?: AssemblerResult } | null {
    const available = bytes.length - start;
    if (available < 3) {
      return null;
    }
    const type = bytes[start + 2];
    let length = 2;
    if (type === STATUS_MESSAGE || type === EVENT_MESSAGE) {
      if (available < 4) {
        return null;
      }
      length = bytes[start + 3];
      if (length === 0) {
        return { consumed: 2, result: { error: 'length' } };
      }
    } else if (type !== TIMER_MESSAGE) {
      return { consumed: 2 };
    }
    if (available < 3 + length + 2) {
      return null;
    }
    const payload = bytes.slice(start + 3, start + 3 + length);
    const [even, odd] = checksum(payload);
    if (
      even !== bytes[start + 3 + length] ||
      odd !== bytes[start + 4 + length]
    ) {
      return { consumed: 2, result: { error: 'checksum' } };
    }
    return { consumed: 5 + length, result: { frame: { type, payload } } };
  }
}

export interface WeightItem {
  kind: 'weight';
  /** In the unit of the scale, see toGrams. */
  value: number;
  raw: number;
  decimals: number;
  unit: AcaiaUnit;
  stable: boolean;
  negative: boolean;
}

type TimerState = 'ready' | 'running' | 'stopped';

export type EventItem =
  | WeightItem
  | { kind: 'battery'; percent: number }
  | {
      kind: 'timer';
      minutes: number;
      seconds: number;
      tenths: number;
      state: TimerState | null;
    }
  /** The data of a key item is not part of the protocol; the app reads the buttons from it. */
  | { kind: 'key'; key: number };

const TIMER_STATES: readonly TimerState[] = ['ready', 'running', 'stopped'];

function readWeight(
  data: Uint8Array,
  traits: Pick<AcaiaTraits, 'decimalsFromStatus'>,
  statusUnit: AcaiaUnit,
): WeightItem | null {
  let decimals = data[4];
  if (decimals > 5) {
    return null;
  }
  if (traits.decimalsFromStatus) {
    // Section 6.7: Cinco and Pyxis send a wrong decimal places byte.
    decimals = statusUnit === 'oz' ? 4 : 2;
  }
  const raw =
    (data[0] | (data[1] << 8) | (data[2] << 16) | (data[3] << 24)) >>> 0;
  const negative = (data[5] & 0x02) !== 0 && raw !== 0;
  const value = raw / 10 ** decimals;
  return {
    kind: 'weight',
    value: negative ? -value : value,
    raw,
    decimals,
    unit: decimals >= 3 ? 'oz' : 'g',
    stable: (data[5] & 0x01) === 0,
    negative,
  };
}

function itemLength(id: number, timerItemLength: number): number | null {
  switch (id) {
    case 0x05:
      return 6;
    case 0x06:
    case 0x08:
      return 1;
    case 0x07:
      return timerItemLength;
    case 0x0b:
      return 2;
    default:
      return null;
  }
}

function readItem(
  id: number,
  data: Uint8Array,
  traits: Pick<AcaiaTraits, 'decimalsFromStatus'>,
  statusUnit: AcaiaUnit,
): EventItem | null | undefined {
  switch (id) {
    case 0x05:
      return readWeight(data, traits, statusUnit);
    case 0x06:
      return { kind: 'battery', percent: data[0] };
    case 0x07:
      return {
        kind: 'timer',
        minutes: data[0],
        seconds: data[1],
        tenths: data[2],
        state: data.length > 3 ? (TIMER_STATES[data[3]] ?? null) : null,
      };
    case 0x08:
      return { kind: 'key', key: data[0] };
    default:
      // The acknowledgement item is passed over.
      return undefined;
  }
}

/**
 * The items of an event message (section 6.1). Reading stops at an unknown or cut item and at
 * an invalid weight; the items before it are kept.
 */
export function parseEvent(
  payload: Uint8Array,
  traits: Pick<AcaiaTraits, 'timerItemLength' | 'decimalsFromStatus'>,
  statusUnit: AcaiaUnit = 'g',
): EventItem[] {
  const items: EventItem[] = [];
  const end = Math.min(payload[0] ?? 0, payload.length);
  let i = 1;
  while (i < end) {
    const id = payload[i];
    const length = itemLength(id, traits.timerItemLength);
    if (length === null || i + 1 + length > end) {
      break;
    }
    const item = readItem(
      id,
      payload.subarray(i + 1, i + 1 + length),
      traits,
      statusUnit,
    );
    if (item === null) {
      break;
    }
    if (item) {
      items.push(item);
    }
    i += 1 + length;
  }
  return items;
}

/** Section 6.5. */
export function parseStatus(
  payload: Uint8Array,
  unitOffset: AcaiaTraits['unitOffset'],
): { battery: number | null; unit: AcaiaUnit | null } {
  const battery = payload.length >= 2 ? payload[1] & 0x7f : null;
  if (unitOffset === null || payload.length <= unitOffset) {
    return { battery, unit: null };
  }
  const unit = payload[unitOffset] & 0x7f;
  return { battery, unit: unit === 1 || unit === 5 ? 'oz' : 'g' };
}

export function toGrams(weight: WeightItem): number {
  return weight.unit === 'oz' ? weight.value * OUNCE_IN_GRAMS : weight.value;
}
