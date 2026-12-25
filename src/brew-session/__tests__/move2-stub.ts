import { Capacitor } from '@capacitor/core';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { FakeBle } from '../../test-utils/fake-ble';
import { addToPhone } from '../../test-utils/fake-bluetooth';
import { noteOnWire } from './fake-network';
import { Command, MachineStub } from './machine-stubs';

/** What the app writes to a Move 2: a register and its value. */
export const MOVE2 = {
  WAKE_UP: '102=1',
  START: '101=8',
  STOP: '101=10',
  PREINFUSION: '3022=1',
  REMOTE_PREINFUSION: '2011=1',
  NO_REMOTE_PREINFUSION: '2011=0',
  /** Of its own characteristic: written on each connection, and taken back at its end. */
  OVERWRITE_SHOT_TIME: 'overwrite shot time=1',
  LEAVE_SHOT_TIME: 'overwrite shot time=0',
} as const;
/** What each start without a pause of its own consists of. */
export const MOVE2_STARTED: readonly string[] = [
  MOVE2.WAKE_UP,
  MOVE2.PREINFUSION,
  MOVE2.NO_REMOTE_PREINFUSION,
  MOVE2.START,
];

const PRESSURE = Move2Device.PRESSURE_CHAR_UUID;
const TEMPERATURE = Move2Device.TEMPERATURE_CHAR_UUID;
const REPORT_MS = 200;
/** What the water of a shot cools the boiler down to. */
const COOLED_CELSIUS = 80;

/** The driver remembers a machine it has seen, so each test has its own. */
let machines = 0;

const word = (bytes: Uint8Array, at: number) =>
  (bytes[at] << 8) + bytes[at + 1];
const inBytes = (value: number) => [(value >> 8) & 0xff, value & 0xff];

/** A Move 2, which is started and stopped by the values of its registers. */
export class Move2Stub implements MachineStub {
  public readonly type = PREPARATION_TYPES.MOVE2;
  public readonly connection: MachineStub['connection'];
  public readonly brewParams: MachineStub['brewParams'];
  public readonly received: Command[] = [];
  /** The temperature of its boiler before a shot. */
  public celsius = 93;

  private readonly ble = new FakeBle();
  private readonly phone: 'android' | 'ios';
  private readonly foundAfter: number;
  private readonly bar: (second: number) => number;
  private from: number | undefined;
  private nextReport: ReturnType<typeof setTimeout> | undefined;
  private takeAway: () => void = () => this.ble.uninstall();

  public constructor({
    phone = 'android',
    stopAtWeight = 0,
    foundAfter = 0,
    bar = (second) => Math.min(9, second * 3),
    preinfusion,
  }: {
    phone?: 'android' | 'ios';
    stopAtWeight?: number;
    /** Milliseconds until the phone has found it. */
    foundAfter?: number;
    /** What its shot presses with in each second. */
    bar?: (second: number) => number;
    /** The seconds of the pause, set in the app; without it the machine decides. */
    preinfusion?: { readonly start: number; readonly time: number };
  } = {}) {
    machines++;
    this.phone = phone;
    this.foundAfter = foundAfter;
    this.bar = bar;
    this.connection = {
      type: PreparationDeviceType.MOVE2,
      bluetoothId: `move2-${machines}`,
      customParams: {},
    };
    this.brewParams = {
      stopAtWeight,
      remotePreinfusionEnable: preinfusion !== undefined,
      preinfusionPauseStart: preinfusion?.start ?? 0.1,
      preinfusionPauseTime: preinfusion?.time ?? 0.1,
    };
  }

  public install(): void {
    this.ble.onWrite = (characteristic, data) =>
      this.take(characteristic, data);
    this.ble.onLink = noteOnWire;
    const takeAway = addToPhone(this.ble, {
      id: this.connection.bluetoothId,
      name: Move2Device.DEVICE_NAME,
    });
    if (takeAway) {
      // The Bluetooth service of the app finds it beside the other devices.
      this.takeAway = takeAway;
      return;
    }
    this.ble.install();
    spyOn(Capacitor, 'getPlatform').and.returnValue(this.phone);
    spyOn(CoffeeBluetoothDevicesService, 'getInstance').and.returnValue({
      findDeviceWithDirectId: () => this.search(),
      enableIOSBluetooth: () => Promise.resolve(true),
    } as unknown as CoffeeBluetoothDevicesService);
  }

  public uninstall(): void {
    this.takeAway();
    // The driver leaves itself here.
    delete (window as { move2Device?: unknown }).move2Device;
  }

  /** How often the app has asked for a connection. */
  public get connects(): number {
    return this.ble.connects;
  }

  /** It is switched off or carried away. */
  public goAway(): void {
    if (this.phone === 'ios') {
      this.ble.endNotifications();
    }
    this.ble.goOutOfReach();
  }

  public comeBack(): void {
    this.ble.inReach = true;
  }

  /** Somebody ends its shot at the machine, which tells only that the pressure is gone. */
  public endShot(): void {
    this.from = undefined;
  }

  /** It stays connected, but no longer takes what the app writes. */
  public refuseCommands(): void {
    this.ble.refuses = () => true;
  }

  public takeCommands(): void {
    this.ble.refuses = () => false;
  }

  /** Each write takes so long from now on until it is there, or has failed. */
  public writeSlowly(ms: number): void {
    this.ble.writesTake = ms;
  }

  private search(): Promise<boolean> {
    return this.foundAfter > 0
      ? new Promise((resolve) =>
          setTimeout(() => resolve(this.ble.inReach), this.foundAfter),
        )
      : Promise.resolve(this.ble.inReach);
  }

  private take(characteristic: string, data: Uint8Array): void {
    if (this.connects === 0) {
      // The phone has nobody to write to yet.
      return;
    }
    const command =
      characteristic === Move2Device.OVERWRITE_SHOT_TIME_CHAR_UUID
        ? `overwrite shot time=${data[0]}`
        : `${word(data, 0)}=${word(data, 2)}`;
    this.received.push({ at: Date.now(), command });
    noteOnWire(command);
    if (command === MOVE2.OVERWRITE_SHOT_TIME) {
      this.reportSoon();
    } else if (command === MOVE2.START) {
      this.from = Date.now();
    } else if (command === MOVE2.STOP) {
      this.from = undefined;
    }
  }

  private reportSoon(): void {
    clearTimeout(this.nextReport);
    this.nextReport = setTimeout(() => this.report(), REPORT_MS);
  }

  /** Pressure and temperature, and again a moment later while somebody listens. */
  private report(): void {
    if (!this.ble.hears(PRESSURE) || !this.ble.hears(TEMPERATURE)) {
      return;
    }
    const seconds =
      this.from === undefined ? undefined : (Date.now() - this.from) / 1000;
    const millibar =
      seconds === undefined ? 0 : Math.round(this.bar(seconds) * 1000);
    const celsius =
      seconds === undefined
        ? this.celsius
        : Math.max(COOLED_CELSIUS, this.celsius - Math.floor(seconds));
    this.ble.notify(inBytes(millibar), PRESSURE);
    this.ble.notify(
      [...inBytes(12), ...Array<number>(8).fill(0), ...inBytes(celsius)],
      TEMPERATURE,
    );
    this.reportSoon();
  }
}
