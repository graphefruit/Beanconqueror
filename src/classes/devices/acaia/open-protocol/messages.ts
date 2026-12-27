/**
 * Decodes the messages a scale sends (section 6 of the Acaia Open Protocol): event
 * messages (type 0C), status messages (type 08) and timer messages (type 0D).
 */

export type WeightUnit = 'g' | 'oz';
export type TimerState = 'ready' | 'running' | 'stopped';

/** A weight item (section 6.2). The value is kept as an integer to avoid rounding. */
export interface WeightReading {
  readonly kind: 'weight';
  /** The unsigned integer the scale sent. */
  readonly raw: number;
  /** Decimal places in `raw`. */
  readonly decimals: number;
  readonly stable: boolean;
  readonly negative: boolean;
}

/** A timer item (section 6.3). `state` is null when the item has no state byte. */
export interface TimerReading {
  readonly kind: 'timer';
  readonly minutes: number;
  readonly seconds: number;
  readonly tenths: number;
  readonly state: TimerState | null;
}

/** A battery item (section 6.4). */
export interface BatteryReading {
  readonly kind: 'battery';
  readonly percent: number;
}

export type EventItem = WeightReading | TimerReading | BatteryReading;

/** A status message (section 6.5). */
export interface StatusReading {
  readonly batteryPercent: number;
  /** Null when the model does not report the unit or the payload is too short. */
  readonly unit: WeightUnit | null;
}

const ITEM_WEIGHT = 0x05;
const ITEM_BATTERY = 0x06;
const ITEM_TIMER = 0x07;
const ITEM_KEY = 0x08;
const ITEM_ACKNOWLEDGEMENT = 0x0b;

const WEIGHT_DATA_LENGTH = 6;
const MAX_DECIMALS = 5;
const OUNCES_FROM_DECIMALS = 3;
const FLAG_CHANGING = 0x01;
const FLAG_NEGATIVE = 0x02;

const TIMER_STATES: readonly TimerState[] = ['ready', 'running', 'stopped'];

const STATUS_BATTERY_OFFSET = 1;
const SEVEN_BIT_MASK = 0x7f;
const OUNCE_UNIT_VALUES: ReadonlySet<number> = new Set([1, 5]);

/** Decimal places Cinco and Pyxis use, by status unit (section 6.7). */
const STATUS_DECIMALS: Readonly<Record<WeightUnit, number>> = { g: 2, oz: 4 };

/**
 * Read the items of an event message.
 *
 * Key and acknowledgement items are passed over by their length. Reading stops at the
 * first item whose id is not listed, whose data is cut short, or whose content is not
 * valid; the items before it are returned (sections 6.1 and 6.2).
 *
 * @param payload the payload, beginning with its length byte
 * @param timerItemLength 3 or 4, from the model rules
 */
export function readEventItems(
  payload: Uint8Array,
  timerItemLength: 3 | 4,
): EventItem[] {
  if (payload.length === 0) {
    return [];
  }
  const items: EventItem[] = [];
  let remaining = payload.subarray(1, payload[0]);
  while (remaining.length > 0) {
    const size = itemDataLength(remaining[0], timerItemLength);
    if (size === null) {
      break;
    }
    const data = remaining.subarray(1, 1 + size);
    if (data.length !== size) {
      break;
    }
    const decoded = decodeItem(remaining[0], data);
    if (decoded === undefined) {
      break;
    }
    if (decoded !== null) {
      items.push(decoded);
    }
    remaining = remaining.subarray(1 + size);
  }
  return items;
}

function itemDataLength(id: number, timerItemLength: number): number | null {
  switch (id) {
    case ITEM_WEIGHT:
      return WEIGHT_DATA_LENGTH;
    case ITEM_BATTERY:
    case ITEM_KEY:
      return 1;
    case ITEM_TIMER:
      return timerItemLength;
    case ITEM_ACKNOWLEDGEMENT:
      return 2;
    default:
      return null;
  }
}

/** The item, null for an item that is passed over, undefined for content that is not valid. */
function decodeItem(
  id: number,
  data: Uint8Array,
): EventItem | null | undefined {
  switch (id) {
    case ITEM_WEIGHT:
      return decodeWeight(data);
    case ITEM_BATTERY:
      return { kind: 'battery', percent: data[0] };
    case ITEM_TIMER:
      return {
        kind: 'timer',
        minutes: data[0],
        seconds: data[1],
        tenths: data[2],
        state: data.length > 3 ? (TIMER_STATES[data[3]] ?? null) : null,
      };
    default:
      return null;
  }
}

function decodeWeight(data: Uint8Array): WeightReading | undefined {
  const decimals = data[4];
  if (decimals > MAX_DECIMALS) {
    return undefined;
  }
  const raw =
    (data[0] | (data[1] << 8) | (data[2] << 16) | (data[3] << 24)) >>> 0;
  return {
    kind: 'weight',
    raw,
    decimals,
    stable: (data[5] & FLAG_CHANGING) === 0,
    negative: (data[5] & FLAG_NEGATIVE) !== 0,
  };
}

/** The unit a weight item indicates by its decimal places (section 6.2). */
export function weightUnit(weight: WeightReading): WeightUnit {
  return weight.decimals >= OUNCES_FROM_DECIMALS ? 'oz' : 'g';
}

/** The signed weight as a number. A zero weight is never negative. */
export function weightValue(weight: WeightReading): number {
  const magnitude = weight.raw / 10 ** weight.decimals;
  return weight.negative && weight.raw !== 0 ? -magnitude : magnitude;
}

/** The signed weight as an exact decimal string, e.g. "2.6", "-0.1", "0.00999". */
export function formatWeight(weight: WeightReading): string {
  const digits = String(weight.raw).padStart(weight.decimals + 1, '0');
  const whole = digits.slice(0, digits.length - weight.decimals);
  const fraction = digits.slice(digits.length - weight.decimals);
  const text = weight.decimals > 0 ? `${whole}.${fraction}` : whole;
  return weight.negative && weight.raw !== 0 ? `-${text}` : text;
}

/**
 * The reading with the decimal places Cinco and Pyxis use for the status unit
 * (section 6.7). Before the first status message, use grams.
 */
export function withStatusDecimals(
  weight: WeightReading,
  statusUnit: WeightUnit | null,
): WeightReading {
  return { ...weight, decimals: STATUS_DECIMALS[statusUnit ?? 'g'] };
}

/** Elapsed time of a timer item in seconds. */
export function timerSeconds(timer: TimerReading): number {
  return timer.minutes * 60 + timer.seconds + timer.tenths / 10;
}

/**
 * Read a status message (section 6.5).
 *
 * @param payload the payload, beginning with its length byte
 * @param unitOffset the offset of the unit byte for the model, or null when not reported
 * @returns the reading, or null when the payload is too short to hold the battery level
 */
export function readStatus(
  payload: Uint8Array,
  unitOffset: number | null,
): StatusReading | null {
  if (payload.length <= STATUS_BATTERY_OFFSET) {
    return null;
  }
  const unit =
    unitOffset === null || payload.length <= unitOffset
      ? null
      : OUNCE_UNIT_VALUES.has(payload[unitOffset] & SEVEN_BIT_MASK)
        ? 'oz'
        : 'g';
  return {
    batteryPercent: payload[STATUS_BATTERY_OFFSET] & SEVEN_BIT_MASK,
    unit,
  };
}

/**
 * Read a timer message (section 6.8): the timer state after a change made on the scale.
 * Null for a value the spec does not list.
 */
export function readTimerMessage(payload: Uint8Array): TimerState | null {
  if (payload.length < 2) {
    return null;
  }
  switch (payload[1]) {
    case 0x00:
      return 'running';
    case 0x01:
      return 'ready';
    case 0x02:
      return 'stopped';
    default:
      return null;
  }
}
