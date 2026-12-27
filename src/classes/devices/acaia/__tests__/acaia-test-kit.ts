/**
 * Shared set-up for the specs of the Acaia driver built on the Open Protocol module:
 * the advertised names and services of each model, frames built with the module's
 * encoder, readable names for the bytes written, and a harness that connects an
 * `AcaiaScale` to the fake Bluetooth plugin on the fake clock.
 *
 * Every time in the harness is in ms after t0, the moment `startNotification` was
 * called (the spec's t0).
 */
import { Capacitor } from '@capacitor/core';

import { FakeBle } from '../../../../test-utils/fake-ble';
import { advance } from '../../../../test-utils/fake-clock';
import { Characteristic, PeripheralData, Property } from '../../ble.types';
import { AcaiaScale, EventType } from '../acaia';
import {
  encodeFrame,
  heartbeatCommand,
  identifyCommand,
  MessageType,
  notificationRequestCommand,
  sameUuid,
  SCALE_SERVICES,
  ScaleService,
  statusRequestCommand,
  tareCommand,
  TimerAction,
  timerCommand,
} from '../open-protocol';

/** Synthetic device id. */
export const DEVICE_ID = 'AA:BB:CC:DD:EE:FF';

/** One advertised name per model, from the official model vectors. */
export const NAMES = {
  PYXIS2: 'ACAIAS-P1A2B',
  PEARL_PROCHBT: 'PROCHBT001',
  PEARL: 'PEARL-1A2B',
  LUNAR: 'LUNAR-1A2B',
  ONYX: 'ACAIAM-O1A2B',
  UMBRA: 'UMBRA-1A2B',
  OTHER: 'ACAIAS-1A2B',
  CINCO: 'CINCO1A2B',
  PYXIS: 'PYXIS-1A2B',
  /** Found by the old name prefixes, unknown to the module: the fallback rules. */
  UNKNOWN: 'ACAIA123',
} as const;

/** The three services of the module's table. */
export const LEGACY_SERVICE: ScaleService = SCALE_SERVICES[0];
export const ISSC_SERVICE: ScaleService = SCALE_SERVICES[1];
export const ST_SERVICE: ScaleService = SCALE_SERVICES[2];

const BASE_UUID_SUFFIX = '-0000-1000-8000-00805f9b34fb';

/** A 16-bit UUID in the 128-bit form Android reports, lowercase. */
export function longForm(uuid: string): string {
  return uuid.length === 4
    ? `0000${uuid.toLowerCase()}${BASE_UUID_SUFFIX}`
    : uuid.toLowerCase();
}

/**
 * The characteristics a scale offering `set` reports, as the plugin lists them.
 * `form` 'short' keeps the table's own spelling (16-bit for the legacy service, as
 * iOS reports it); 'long' gives the lowercase 128-bit form Android reports.
 */
export function characteristicsOf(
  set: ScaleService,
  form: 'short' | 'long' = 'long',
  writeProperties: Property[] = [Property.WRITE_WITHOUT_RESPONSE],
): Characteristic[] {
  const spell = form === 'long' ? longForm : (uuid: string) => uuid;
  if (sameUuid(set.notify, set.write)) {
    return [
      {
        service: spell(set.service),
        characteristic: spell(set.notify),
        properties: [Property.NOTIFY, ...writeProperties],
      },
    ];
  }
  return [
    {
      service: spell(set.service),
      characteristic: spell(set.notify),
      properties: [Property.NOTIFY],
    },
    {
      service: spell(set.service),
      characteristic: spell(set.write),
      properties: writeProperties,
    },
  ];
}

/** What the plugin reports for a scale: the name may be missing. */
export function peripheral(
  name: string | undefined,
  characteristics: Characteristic[] = characteristicsOf(ST_SERVICE),
): PeripheralData {
  return {
    id: DEVICE_ID,
    name,
    advertising: {},
    rssi: -50,
    characteristics,
  };
}

/** Makes Capacitor report `platform`, also when a spec already spied on it. */
export function usePlatform(platform: 'android' | 'ios'): void {
  const getPlatform = jasmine.isSpy(Capacitor.getPlatform)
    ? Capacitor.getPlatform
    : spyOn(Capacitor, 'getPlatform');
  getPlatform.and.returnValue(platform);
}

// ----- Frames a scale sends, built with the module's encoder -----

/** An event message (0C) holding `items`; the length byte counts itself. */
export function eventFrame(...items: number[][]): Uint8Array {
  const body = items.flat();
  return encodeFrame({
    type: MessageType.EVENT,
    payload: Uint8Array.from([body.length + 1, ...body]),
  });
}

/** A weight item (05): the raw integer, low byte first, its decimals and flags. */
export function weightItem(
  raw: number,
  decimals: number,
  { negative = false, changing = false } = {},
): number[] {
  const flags = (changing ? 0x01 : 0) | (negative ? 0x02 : 0);
  return [
    0x05,
    raw & 0xff,
    (raw >>> 8) & 0xff,
    (raw >>> 16) & 0xff,
    (raw >>> 24) & 0xff,
    decimals,
    flags,
  ];
}

/** A timer item (07), with a state byte for Onyx (0 ready, 1 running, 2 stopped). */
export function timerItem(
  minutes: number,
  seconds: number,
  tenths: number,
  state?: number,
): number[] {
  return state === undefined
    ? [0x07, minutes, seconds, tenths]
    : [0x07, minutes, seconds, tenths, state];
}

/** A battery item (06). */
export function batteryItem(percent: number): number[] {
  return [0x06, percent];
}

/** A key item (08): a scale button, with its one data byte. */
export function keyItem(data: number): number[] {
  return [0x08, data];
}

/** The key data of each scale button, as scale-buttons.ts reads them. */
export const KEY = { TARE: 0x00, START: 0x08, STOP: 0x0a, RESET: 0x09 };

/** A weight event message of one weight item. */
export function weightFrame(
  raw: number,
  decimals = 1,
  flags: { negative?: boolean; changing?: boolean } = {},
): Uint8Array {
  return eventFrame(weightItem(raw, decimals, flags));
}

export const GRAMS_UNIT = 0x02;
export const OUNCES_UNIT = 0x05;

/**
 * A status message (08) of 13 payload bytes: length, battery, then zeros, with the unit
 * byte at `unitOffset` (2 on most models, 4 on the Umbra family and Pyxis2).
 */
export function statusFrame(
  battery: number,
  unitOffset: number,
  unit: number,
): Uint8Array {
  const payload = new Uint8Array(13);
  payload[0] = payload.length;
  payload[1] = battery;
  payload[unitOffset] = unit;
  return encodeFrame({ type: MessageType.STATUS, payload });
}

/**
 * A status message (08) whose payload ends after the battery level: too short to hold
 * the unit at offset 2 or 4, so it reports no unit.
 */
export function shortStatusFrame(battery: number): Uint8Array {
  return encodeFrame({
    type: MessageType.STATUS,
    payload: Uint8Array.of(2, battery),
  });
}

const TIMER_STATE_BYTES = { running: 0x00, ready: 0x01, stopped: 0x02 };

/** A Pyxis2 timer message (0D): the timer changed on the scale. */
export function timerMessage(
  state: keyof typeof TIMER_STATE_BYTES,
): Uint8Array {
  return encodeFrame({
    type: MessageType.TIMER,
    payload: Uint8Array.of(0x00, TIMER_STATE_BYTES[state]),
  });
}

/** A frame whose checksum is wrong: not a valid frame. */
export function corrupted(frame: Uint8Array): Uint8Array {
  const bad = Uint8Array.from(frame);
  bad[bad.length - 1] ^= 0xff;
  return bad;
}

// ----- Naming the bytes written -----

function same(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

const TIMER_NAMES: readonly [TimerAction, string][] = [
  [TimerAction.START, 'start'],
  [TimerAction.STOP, 'stop'],
  [TimerAction.RESET, 'reset'],
];

/** A readable name for written bytes, checked byte for byte against the builders. */
export function label(bytes: Uint8Array): string {
  const named: readonly [Uint8Array, string][] = [
    [heartbeatCommand(), 'heartbeat'],
    [identifyCommand(), 'identify'],
    [notificationRequestCommand(), 'notification request'],
    [tareCommand(), 'tare'],
    [statusRequestCommand(), 'status request'],
  ];
  for (const [command, name] of named) {
    if (same(bytes, command)) {
      return name;
    }
  }
  if (bytes.length === 7 && bytes[2] === Number(MessageType.TIMER)) {
    for (const [action, name] of TIMER_NAMES) {
      if (same(bytes, timerCommand(action, bytes[3]))) {
        return `timer ${name} #${bytes[3]}`;
      }
    }
  }
  return `unknown ${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ')}`;
}

// ----- The harness -----

export interface ScaleEvent {
  readonly type: EventType;
  readonly data: unknown;
  /** ms after t0. */
  readonly at: number;
}

export interface HarnessOptions {
  name?: string;
  characteristics?: Characteristic[];
  platform?: 'android' | 'ios';
}

/** Connects an AcaiaScale to the fake plugin. Needs the fake clock installed. */
export class AcaiaHarness {
  public readonly ble = new FakeBle();
  public readonly events: ScaleEvent[] = [];
  public stalls = 0;
  public scale!: AcaiaScale;
  /** Date.now() when startNotification was called. */
  public t0 = 0;
  private readonly options: HarnessOptions;

  constructor(options: HarnessOptions = {}) {
    this.options = options;
    this.ble.install();
    usePlatform(options.platform ?? 'android');
  }

  /** Builds the scale, connects it without awaiting, and runs to t0. */
  public async connect(): Promise<this> {
    this.scale = new AcaiaScale(
      DEVICE_ID,
      this.options.characteristics ?? characteristicsOf(ST_SERVICE),
      this.options.name,
    );
    this.scale.setStallHandler(() => this.stalls++);
    void this.scale.connect((type: EventType, data?: unknown) => {
      this.events.push({ type, data, at: Date.now() - this.t0 });
    });
    await advance(0);
    const start = this.ble.calls.find(
      (call) => call.method === 'startNotification',
    );
    this.t0 = start?.at ?? Date.now();
    return this;
  }

  /** Waits for startNotification when the MTU answer is delayed. */
  public async connectAndWait(ms: number): Promise<this> {
    await this.connect();
    await advance(ms);
    const start = this.ble.calls.find(
      (call) => call.method === 'startNotification',
    );
    if (start === undefined) {
      throw new Error('startNotification was never called');
    }
    this.t0 = start.at;
    return this;
  }

  /** ms after t0 now. */
  public get now(): number {
    return Date.now() - this.t0;
  }

  /** Runs the fake clock to `ms` after t0. */
  public async at(ms: number): Promise<void> {
    const wait = this.t0 + ms - Date.now();
    if (wait < 0) {
      throw new Error(`Already ${-wait} ms past t0 + ${ms}`);
    }
    await advance(wait);
  }

  /** Sends one notification and lets the driver handle it. */
  public async send(bytes: Uint8Array | number[]): Promise<void> {
    this.ble.notify(bytes);
    await advance(0);
  }

  /** Sends a notification if the driver still listens (it may have stopped notifications). */
  public async sendIfListening(bytes: Uint8Array | number[]): Promise<void> {
    if (this.ble.listening) {
      await this.send(bytes);
    }
  }

  /** Sends a weight frame every `every` ms until `ms` after t0, so the scale stays live. */
  public async keepAliveUntil(ms: number, every = 500): Promise<void> {
    while (this.now + every <= ms) {
      await advance(every);
      await this.send(weightFrame(0));
    }
    await this.at(ms);
  }

  /** Every write as [ms after t0, name]. */
  public writeLog(): [number, string][] {
    return this.ble.writes.map((call) => [
      call.at - this.t0,
      label(call.bytes ?? new Uint8Array(0)),
    ]);
  }

  /** The names of the writes, in order. */
  public writeNames(): string[] {
    return this.writeLog().map(([, name]) => name);
  }

  /**
   * Every write but the heartbeats, as [ms after t0, name]: the heartbeat goes to every
   * model every 2 s, from t0 or from the first notification request depending on the
   * name, and has specs of its own.
   */
  public writeLogWithoutHeartbeats(): [number, string][] {
    return this.writeLog().filter(([, name]) => name !== 'heartbeat');
  }

  /** The names of the writes but the heartbeats, in order. */
  public writeNamesWithoutHeartbeats(): string[] {
    return this.writeLogWithoutHeartbeats().map(([, name]) => name);
  }

  /** The timer commands written, as [ms after t0, name]. */
  public timerWrites(): [number, string][] {
    return this.writeLog().filter(([, name]) => name.startsWith('timer'));
  }

  /** The events of the given types, as [type, data]. */
  public eventsOf(...types: EventType[]): [EventType, unknown][] {
    return this.events
      .filter((event) => types.length === 0 || types.includes(event.type))
      .map((event) => [event.type, event.data]);
  }

  /** The weights reported. */
  public weights(): number[] {
    return this.events
      .filter((event) => event.type === EventType.WEIGHT)
      .map((event) => event.data as number);
  }

  /** Disconnects the scale, removes the fake plugin, and checks no write had a response. */
  public dispose(): void {
    try {
      this.scale?.disconnectTriggered();
    } finally {
      this.ble.uninstall();
    }
    expect(
      this.ble.calls
        .filter((call) => call.method === 'write')
        .map((call) => label(call.bytes ?? new Uint8Array(0))),
    )
      .withContext('written with response')
      .toEqual([]);
  }
}

/** The TIMER_* event types. */
export const TIMER_EVENTS = [
  EventType.TIMER_START,
  EventType.TIMER_STOP,
  EventType.TIMER_RESET,
];
