import { PeripheralData } from '../classes/devices/ble.types';
import { FakeBle } from './fake-ble';
import { hex } from './hex';

/** The calls of the Bluetooth plugin that name a device, as services and drivers make them. */
interface DeviceCalls {
  connect(
    id: string,
    connected: (peripheral: object) => void,
    broken: (reason: object) => void,
  ): void;
  autoConnect: DeviceCalls['connect'];
  disconnect(id: string, done: () => void): void;
  write(
    id: string,
    service: string,
    characteristic: string,
    data: ArrayBuffer,
    ok: () => void,
    failed?: (reason: string) => void,
  ): void;
  writeWithoutResponse: DeviceCalls['write'];
  startNotification(
    id: string,
    service: string,
    characteristic: string,
    onData: (data: ArrayBuffer) => void,
  ): void;
  stopNotification(id: string, service: string, characteristic: string): void;
  requestMtu(id: string, mtu: number, ok: () => void): void;
}

const CALLS = [
  'connect',
  'autoConnect',
  'disconnect',
  'write',
  'writeWithoutResponse',
  'startNotification',
  'stopNotification',
  'requestMtu',
] as const satisfies readonly (keyof DeviceCalls)[];

/** What the plugin does for the phone itself: it tells a scan of each device in reach. */
interface PhoneCalls {
  startScanWithOptions(
    services: string[],
    options: object,
    found: (peripheral: object) => void,
  ): void;
}

const page = window as unknown as { ble?: DeviceCalls & PhoneCalls };

/** The plugin as `ble` answers it, which leaves the one of the page in its place. */
function answersOf(ble: FakeBle): DeviceCalls {
  const before = page.ble;
  ble.install();
  const answers = page.ble;
  ble.uninstall();
  if (before) {
    page.ble = before;
  }
  return answers;
}

/**
 * Puts one more device around a phone whose plugin is there already: a call
 * goes to the device it names, and a scan finds this one too. The returned
 * function takes it away again; without such a phone there is none.
 */
export function addToPhone(
  ble: FakeBle,
  peripheral: { readonly id: string; readonly name: string },
): (() => void) | undefined {
  const phone = page.ble;
  if (!phone) {
    return undefined;
  }
  type Calls = Record<string, (id: string, ...rest: unknown[]) => void>;
  const own = answersOf(ble) as unknown as Calls;
  const others = phone as unknown as Calls;
  page.ble = {
    ...phone,
    ...Object.fromEntries(
      Object.keys(own)
        // The calls with a promise stay those of the phone.
        .filter((call) => call !== 'withPromises')
        .map((call) => [
          call,
          (id: string, ...rest: unknown[]) =>
            (id === peripheral.id ? own : others)[call](id, ...rest),
        ]),
    ),
    startScanWithOptions: (services, options, found) => {
      phone.startScanWithOptions(services, options, found);
      if (ble.inReach) {
        found(peripheral);
      }
    },
  };
  return () => (page.ble = phone);
}

/** A command as a device understands it, with the time it got there. */
interface Received {
  readonly at: number;
  readonly command: string;
}

/** Commands with the milliseconds from the beginning of the step they came in. */
export type Told = readonly (readonly [ms: number, command: string])[];

/**
 * A Bluetooth device around the phone, with a FakeBle of its own. Switched off,
 * it breaks its connection; one that is asked for meanwhile waits until the
 * device is back, as the plugin does on an iPhone.
 */
export abstract class FakeBleDevice {
  /** It takes no writes, although it is connected. */
  public refusesWrites = false;
  /** Called when the device comes into reach. */
  public onSwitchedOn: () => void = () => undefined;
  /** What the plugin does for a call that names this device. */
  public readonly calls: DeviceCalls;

  private readonly ble = new FakeBle();
  private readonly heardOn = new Set<string>();
  /** What the app has told the device. */
  private readonly received: Received[] = [];
  private stepBegan = 0;
  private connected = false;
  private asked: (() => void) | undefined;

  protected constructor(public readonly peripheral: PeripheralData) {
    const answers = answersOf(this.ble);
    this.calls = {
      ...this.connecting(answers),
      ...this.listening(answers),
      write: (...write) => this.takeOrRefuse(answers, write),
      writeWithoutResponse: (...write) => this.takeOrRefuse(answers, write),
      requestMtu: (_id, _mtu, ok) => ok(),
    };
  }

  public get inReach(): boolean {
    return this.ble.inReach;
  }

  public get isConnected(): boolean {
    return this.connected;
  }

  public get commands(): string[] {
    return this.received.map(({ command }) => command);
  }

  /** What the app tells it during `step`. */
  public async toldDuring(step: () => Promise<void>): Promise<Told> {
    this.stepBegan = Date.now();
    const { length } = this.received;
    await step();
    return this.received
      .slice(length)
      .map(({ at, command }) => [at - this.stepBegan, command]);
  }

  /** The same without the times. */
  public async commandsDuring(step: () => Promise<void>): Promise<string[]> {
    return (await this.toldDuring(step)).map(([, command]) => command);
  }

  /** What came up to now is no part of the step, which only begins here. */
  public forgetCommands(): void {
    this.received.splice(0);
    this.stepBegan = Date.now();
  }

  public switchOff(): void {
    this.connected = false;
    this.heardOn.clear();
    this.ble.goOutOfReach();
  }

  public switchOn(): void {
    this.ble.inReach = true;
    const asked = this.asked;
    this.asked = undefined;
    asked?.();
    this.onSwitchedOn();
  }

  /** What the bytes, in hex, say to this device; undefined for what no test asks about. */
  protected abstract commandOf(bytes: string): string | undefined;

  /** The app asks for the values of the device, or for no more of them. */
  protected heard?(on: boolean): void;

  protected note(command: string): void {
    this.received.push({ at: Date.now(), command });
  }

  /** Reports to the app; nobody hears a device that nobody listens to. */
  protected send(bytes: number[] | ArrayBuffer): void {
    if (this.connected && this.heardOn.size > 0) {
      this.ble.notify(bytes);
    }
  }

  private connecting(
    answers: DeviceCalls,
  ): Pick<DeviceCalls, 'connect' | 'autoConnect' | 'disconnect'> {
    const connect: DeviceCalls['connect'] = (id, connected, broken) => {
      const ask = () =>
        answers.connect(
          id,
          () => {
            this.connected = true;
            connected(this.peripheral);
          },
          broken,
        );
      if (this.inReach) {
        ask();
      } else {
        this.asked = ask;
      }
    };
    /** Connects anew by itself, as often as the device comes back. */
    const autoConnect: DeviceCalls['connect'] = (id, connected, broken) =>
      connect(id, connected, (reason) => {
        this.asked = () => autoConnect(id, connected, broken);
        broken(reason);
      });
    return {
      connect,
      autoConnect,
      disconnect: (id, done) => {
        this.connected = false;
        this.heardOn.clear();
        this.asked = undefined;
        answers.disconnect(id, done);
      },
    };
  }

  private listening(
    answers: DeviceCalls,
  ): Pick<DeviceCalls, 'startNotification' | 'stopNotification'> {
    return {
      startNotification: (id, service, characteristic, onData) => {
        answers.startNotification(id, service, characteristic, onData);
        this.heardOn.add(characteristic);
        this.tell(true);
      },
      stopNotification: (id, service, characteristic) => {
        answers.stopNotification(id, service, characteristic);
        this.heardOn.delete(characteristic);
        this.tell(false);
      },
    };
  }

  private tell(on: boolean): void {
    if (this.connected) {
      this.heard?.(on);
    }
  }

  private takeOrRefuse(
    answers: DeviceCalls,
    write: Parameters<DeviceCalls['write']>,
  ): void {
    const [id, , , data, , failed] = write;
    if (!this.connected || this.refusesWrites) {
      failed?.(`Peripheral ${id} takes no write.`);
      return;
    }
    const command = this.commandOf(hex(new Uint8Array(data)));
    if (command !== undefined) {
      this.note(command);
    }
    answers.write(...write);
  }
}

/** Stands in for the global `ble` of a phone with several devices around it. */
export class FakeBluetooth {
  private readonly around = new Map<string, FakeBleDevice>();
  /** Whoever scans hears of each device in reach, also of one that comes later. */
  private seen: ((peripheral: object) => void) | undefined;

  public install(devices: readonly FakeBleDevice[]): void {
    for (const device of devices) {
      this.around.set(device.peripheral.id, device);
      device.onSwitchedOn = () => this.seen?.(device.peripheral);
    }
    page.ble = {
      ...Object.fromEntries(CALLS.map((call) => [call, this.answer(call)])),
      ...this.ofThePhone(),
    } as unknown as DeviceCalls & PhoneCalls;
  }

  public uninstall(): void {
    delete page.ble;
  }

  /** Hands a call on to the device it names. */
  private answer(call: keyof DeviceCalls) {
    return (id: string, ...rest: unknown[]) => {
      const { calls } = this.around.get(id);
      (calls[call] as (...args: unknown[]) => void)(id, ...rest);
    };
  }

  private ofThePhone() {
    return {
      startScanWithOptions: (
        _services: string[],
        _options: object,
        found: (peripheral: object) => void,
      ) => {
        this.seen = found;
        [...this.around.values()]
          .filter((device) => device.inReach)
          .forEach((device) => found(device.peripheral));
      },
      withPromises: {
        isEnabled: () => Promise.resolve(),
        stopScan: () => {
          this.seen = undefined;
          return Promise.resolve();
        },
        disconnect: (id: string) =>
          new Promise<void>((resolve) =>
            this.around.get(id).calls.disconnect(id, resolve),
          ),
      },
    };
  }
}
