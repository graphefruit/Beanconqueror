/**
 * The official Sanremo Local API (state 2024/09): GET requests to
 * http://<ip>/api/…; setters answer {"result": true|false}. Paths are built
 * and answers read here as pure functions; a value outside the documented
 * range is refused, never cut, and every failure is a SanremoApiError with a
 * code the UI shows as text.
 *
 * Privacy: /api/id also returns the MAC address, the serial number, the
 * Wi-Fi name and the password of the machine's access point. Only the
 * firmware versions are taken from it; nothing else is kept or logged.
 */

export const SANREMO_API_ERROR_CODES = [
  'UNREACHABLE',
  'HTTP_STATUS',
  'REJECTED',
  'BAD_ANSWER',
  'OUT_OF_RANGE',
  'BREWING',
  'UPLOAD_RUNNING',
  'NOT_CUSTOM',
  'ABORTED',
  'INVALID_PROFILE',
] as const;

export type SanremoApiErrorCode = (typeof SANREMO_API_ERROR_CODES)[number];

export class SanremoApiError extends Error {
  constructor(
    public readonly code: SanremoApiErrorCode,
    detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'SanremoApiError';
  }
}

const ERROR_KEY = 'PREPARATION_DEVICE.SANREMO_YOU_ERROR.';

export function sanremoErrorKey(error: unknown): string {
  return (
    ERROR_KEY + (error instanceof SanremoApiError ? error.code : 'UNKNOWN')
  );
}

export const SANREMO_PATH = {
  id: '/api/id',
  runtime: '/api/runtime',
  name: '/api/name',
  counters: '/api/counters',
  scheduler: '/api/scheduler',
  steamPressure: '/api/pressure/steamPressure',
} as const;

/** The spelling of the API: coffe, not coffee. */
export type SanremoTemperatureTarget = 'group' | 'coffeBoiler';

/** °C, documented for both targets. */
export const SANREMO_TEMPERATURE_RANGE = { min: 80, max: 110 } as const;

/**
 * bar. The documentation names no range for the steam pressure; until
 * Sanremo or the firmware author confirm one, only this band around the
 * documented example (1.5 bar) is sent, and 0 is never tried as "boiler off".
 */
export const SANREMO_STEAM_PRESSURE_RANGE = { min: 0.5, max: 2.5 } as const;

export function sanremoTemperaturePath(
  target: SanremoTemperatureTarget,
): string {
  return '/api/temperature/' + target;
}

export function sanremoSetTemperaturePath(
  target: SanremoTemperatureTarget,
  celsius: number,
): string {
  return `${sanremoTemperaturePath(target)}/${tenths(celsius, SANREMO_TEMPERATURE_RANGE)}`;
}

export function sanremoSetSteamPressurePath(bar: number): string {
  return `${SANREMO_PATH.steamPressure}/${tenths(bar, SANREMO_STEAM_PRESSURE_RANGE)}`;
}

export type SanremoButton = 'p1' | 'p2' | 'p3' | 'man' | 'pad';

/** With start or stop the machine checks the state; without, the button toggles. */
export function sanremoActionPath(
  button: SanremoButton,
  action: 'start' | 'stop',
): string {
  return `/api/action/${button}/${action}`;
}

export interface SanremoIdInfo {
  readonly fwVerWifi: string;
  readonly fwType: string;
  readonly fwBoard: string;
  readonly fwDisplay: string;
}

/** Takes the four version fields and nothing else of the answer. */
export function parseSanremoIdInfo(data: unknown): SanremoIdInfo {
  const answer = record(data);
  const text = (key: keyof SanremoIdInfo) =>
    typeof answer[key] === 'string' ? answer[key] : '';
  return {
    fwVerWifi: text('fwVerWifi'),
    fwType: text('fwType'),
    fwBoard: text('fwBoard'),
    fwDisplay: text('fwDisplay'),
  };
}

/** A setter succeeded only with result true. */
export function parseSanremoResult(data: unknown): void {
  const result = record(data).result;
  if (result === false) {
    throw new SanremoApiError('REJECTED');
  }
  if (result !== true) {
    throw new SanremoApiError('BAD_ANSWER', 'no result');
  }
}

export function parseSanremoTemperature(
  data: unknown,
  target: SanremoTemperatureTarget,
): number {
  return number(
    record(data),
    target === 'group' ? 'tempGroup' : 'coffeeBoiler',
  );
}

/** bar, as the documented example shows (1.5). */
export function parseSanremoSteamPressure(data: unknown): number {
  return number(record(data), 'steamPressure');
}

export function parseSanremoName(data: unknown): string {
  const name = record(data).name;
  if (typeof name !== 'string') {
    throw new SanremoApiError('BAD_ANSWER', 'name');
  }
  return name;
}

const COUNTER_KEYS = [
  'key1',
  'key2',
  'key3',
  'keyM',
  'lever',
  'steam',
  'tea',
  'totals',
] as const;

export type SanremoCounters = Readonly<
  Record<(typeof COUNTER_KEYS)[number], number | null>
>;

export function parseSanremoCounters(data: unknown): SanremoCounters {
  const answer = record(data);
  return Object.fromEntries(
    COUNTER_KEYS.map((key) => [
      key,
      Number.isFinite(answer[key]) ? (answer[key] as number) : null,
    ]),
  ) as SanremoCounters;
}

/** What the machine does when a scheduler window ends. */
export type SanremoSchedulerEnd = 'off' | 'eco';

/**
 * The documentation contradicts itself on `ecoMode`: reading says 0 = off,
 * 1 = eco; writing says 0 = eco, 1 = off. Its write example
 * (slot1/10/45/11/50/3/1) is exactly its read example of slot 4 with
 * ecoMode 1, so the same number goes both ways. Writing stays locked in the
 * UI until a machine has confirmed it.
 */
export const SANREMO_SCHEDULER_END_MODE: Readonly<
  Record<SanremoSchedulerEnd, number>
> = { off: 0, eco: 1 };

export const SANREMO_SCHEDULER_SLOTS = 6;

/**
 * Windows are written once a machine has shown which ecoMode is "off" and
 * how an unused window reads (see above); until then the app shows them.
 * Switching the scheduler on and off is documented and stays writable.
 */
export const SANREMO_SCHEDULER_SLOT_WRITES = false;

export interface SanremoSchedulerSlot {
  readonly onHour: number;
  readonly onMinute: number;
  readonly offHour: number;
  readonly offMinute: number;
  /** Bit mask, Monday = 1 … Sunday = 64. */
  readonly days: number;
  readonly after: SanremoSchedulerEnd;
}

export interface SanremoScheduler {
  readonly enabled: boolean;
  /** Six windows; null where the machine holds no valid window (unused slots read e.g. 255:254). */
  readonly slots: readonly (SanremoSchedulerSlot | null)[];
}

export function parseSanremoScheduler(data: unknown): SanremoScheduler {
  const answer = record(data);
  const slots: (SanremoSchedulerSlot | null)[] = [];
  for (let n = 1; n <= SANREMO_SCHEDULER_SLOTS; n++) {
    const raw = answer['slot' + n];
    const fields =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const slot = fields && {
      onHour: fields.onHH,
      onMinute: fields.onMM,
      offHour: fields.offHH,
      offMinute: fields.offMM,
      days: fields.maskDays,
      after:
        fields.ecoMode === SANREMO_SCHEDULER_END_MODE.eco
          ? ('eco' as const)
          : ('off' as const),
    };
    slots.push(
      slot && isValidSlot(slot) ? (slot as SanremoSchedulerSlot) : null,
    );
  }
  return { enabled: answer.enabled === 1 || answer.enabled === true, slots };
}

export function sanremoSchedulerSwitchPath(on: boolean): string {
  return `${SANREMO_PATH.scheduler}/${on ? 'on' : 'off'}`;
}

/** Window 1 to 6; the machine keeps the others as they are. */
export function sanremoSetSchedulerSlotPath(
  slot: number,
  value: SanremoSchedulerSlot,
): string {
  if (
    !Number.isInteger(slot) ||
    slot < 1 ||
    slot > SANREMO_SCHEDULER_SLOTS ||
    !isValidSlot(value)
  ) {
    throw new SanremoApiError('OUT_OF_RANGE', 'scheduler');
  }
  return [
    `${SANREMO_PATH.scheduler}/slot${slot}`,
    value.onHour,
    value.onMinute,
    value.offHour,
    value.offMinute,
    value.days,
    SANREMO_SCHEDULER_END_MODE[value.after],
  ].join('/');
}

/** Weekdays from 0 (Monday) to 6 (Sunday). */
export function sanremoDaysMask(days: readonly number[]): number {
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export function sanremoDays(mask: number): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((day) => mask & (1 << day));
}

export type SanremoMachineState = 'off' | 'on' | 'eco' | 'unknown';

/** status of /api/runtime: 0 off, 1 on, 2 standby (ECO). */
export function sanremoMachineState(status: unknown): SanremoMachineState {
  return status === 0
    ? 'off'
    : status === 1
      ? 'on'
      : status === 2
        ? 'eco'
        : 'unknown';
}

/**
 * Alarm bits of /api/runtime. CC is a short circuit, CO an open circuit of a
 * sensor; the documentation lists 0x2000 as CC a second time, the pairs make
 * it the open circuit.
 */
export const SANREMO_ALARM_BITS: readonly (readonly [number, string])[] = [
  [0x01, 'NO_FLOWMETER_PULSES'],
  [0x02, 'TANK_EMPTY'],
  [0x04, 'FILLING_TIMEOUT'],
  [0x08, 'NO_TANK'],
  [0x10, 'STEAM_BOILER_SENSOR_SHORT'],
  [0x20, 'STEAM_BOILER_SENSOR_OPEN'],
  [0x40, 'COFFEE_BOILER_SENSOR_SHORT'],
  [0x80, 'COFFEE_BOILER_SENSOR_OPEN'],
  [0x100, 'GROUP_SENSOR_SHORT'],
  [0x200, 'GROUP_SENSOR_OPEN'],
  [0x400, 'PADDLE_SENSOR_SHORT'],
  [0x800, 'PADDLE_SENSOR_OPEN'],
  [0x1000, 'PUMP_PRESSURE_SENSOR_SHORT'],
  [0x2000, 'PUMP_PRESSURE_SENSOR_OPEN'],
  [0x4000, 'BOILER_PRESSURE_SENSOR_SHORT'],
  [0x8000, 'BOILER_PRESSURE_SENSOR_OPEN'],
];

/** The documented warning bits; the others are "ND" and shown as an unknown message. */
export const SANREMO_WARNING_BITS: readonly (readonly [number, string])[] = [
  [0x01, 'TANK_LOADING'],
  [0x20, 'FIRST_TANK_LOADING'],
  [0x40, 'FIRST_BOILER_LOADING'],
  [0x80, 'MACHINE_BLOCKED'],
  [0x100, 'LOW_BOILER_LEVEL'],
  [0x200, 'GROUP_SENSOR_OPEN'],
];

export function sanremoAlarmKeys(alarms: unknown): string[] {
  return bitKeys(alarms, SANREMO_ALARM_BITS, 'SANREMO_YOU_ALARM');
}

export function sanremoWarningKeys(warnings: unknown): string[] {
  return bitKeys(warnings, SANREMO_WARNING_BITS, 'SANREMO_YOU_WARNING');
}

function bitKeys(
  value: unknown,
  bits: readonly (readonly [number, string])[],
  group: string,
): string[] {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    return [];
  }
  const prefix = `PREPARATION_DEVICE.${group}.`;
  const keys = bits
    .filter(([bit]) => value & bit)
    .map(([, name]) => prefix + name);
  const known = bits.reduce((mask, [bit]) => mask | bit, 0);
  return value & ~known ? [...keys, prefix + 'UNKNOWN'] : keys;
}

function isValidSlot(
  slot: Record<keyof SanremoSchedulerSlot, unknown>,
): boolean {
  const within = (value: unknown, max: number) =>
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= max;
  return (
    within(slot.onHour, 23) &&
    within(slot.onMinute, 59) &&
    within(slot.offHour, 23) &&
    within(slot.offMinute, 59) &&
    within(slot.days, 127)
  );
}

function tenths(value: number, range: { min: number; max: number }): number {
  if (!(value >= range.min && value <= range.max)) {
    throw new SanremoApiError('OUT_OF_RANGE', String(value));
  }
  return Math.round(value * 10);
}

function record(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new SanremoApiError('BAD_ANSWER', typeof data);
  }
  return data as Record<string, unknown>;
}

function number(answer: Record<string, unknown>, key: string): number {
  const value = answer[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new SanremoApiError('BAD_ANSWER', key);
  }
  return value;
}
