/**
 * Stands in for the global `ble` of the Bluetooth plugin: writes succeed and
 * the notifications a device starts can be sent from the test.
 *
 * Every call a device makes is kept in `calls`, in order, with the time on
 * the (fake) clock it was made at, so a spec can check what was written, how,
 * where and when.
 */

/** The plugin methods the fake records. */
export type BleMethod =
  | 'requestMtu'
  | 'startNotification'
  | 'stopNotification'
  | 'write'
  | 'writeWithoutResponse'
  | 'disconnect';

/** One call a device made on the plugin. */
export interface BleCall {
  readonly method: BleMethod;
  readonly deviceId: string;
  /** The service, for notifications and writes. */
  readonly service?: string;
  /** The characteristic, for notifications and writes. */
  readonly characteristic?: string;
  /** The bytes, for writes. */
  readonly bytes?: Uint8Array;
  /** For writes: whether the data was an ArrayBuffer, as the plugin needs. */
  readonly arrayBuffer?: boolean;
  /** The MTU asked for, for `requestMtu`. */
  readonly mtu?: number;
  /** `Date.now()` when the call was made. */
  readonly at: number;
}

const WRITE_METHODS: ReadonlySet<BleMethod> = new Set<BleMethod>([
  'write',
  'writeWithoutResponse',
]);

type Done = (value?: unknown) => void;

export class FakeBle {
  private readonly listeners = new Map<string, (data: ArrayBuffer) => void>();
  /** The bytes of every write, whatever its method. */
  public readonly written: Uint8Array[] = [];
  /** Every recorded call, in the order the device made them. */
  public readonly calls: BleCall[] = [];
  /** When set, `requestMtu` fails with this error instead of succeeding. */
  public mtuError: unknown = null;
  /** When set, `requestMtu` answers after this many ms instead of at once. */
  public mtuDelayMs: number | null = null;

  public install(): void {
    (window as unknown as { ble: unknown }).ble = this.api();
  }

  public uninstall(): void {
    delete (window as unknown as { ble?: unknown }).ble;
  }

  /** The writes, whatever their method, in order. */
  public get writes(): BleCall[] {
    return this.calls.filter((call) => WRITE_METHODS.has(call.method));
  }

  /** Sends a notification on a characteristic, or the only one started. */
  public notify(
    bytes: number[] | ArrayBuffer | Uint8Array,
    characteristic?: string,
  ): void {
    const listener =
      characteristic === undefined
        ? [...this.listeners.values()][0]
        : this.listeners.get(characteristic);
    if (!listener) {
      throw new Error('The device listens to no notification');
    }
    listener(
      bytes instanceof ArrayBuffer ? bytes : Uint8Array.from(bytes).buffer,
    );
  }

  /** Whether a notification is started on any characteristic. */
  public get listening(): boolean {
    return this.listeners.size > 0;
  }

  private record(call: Omit<BleCall, 'at'>): void {
    this.calls.push({ ...call, at: Date.now() });
  }

  private api() {
    return {
      write: this.writer('write'),
      writeWithoutResponse: this.writer('writeWithoutResponse'),
      requestMtu: this.requestMtu,
      startNotification: this.startNotification,
      stopNotification: this.stopNotification,
      disconnect: (deviceId: string, ok?: Done) => {
        this.record({ method: 'disconnect', deviceId });
        ok?.();
      },
    };
  }

  private writer(method: 'write' | 'writeWithoutResponse') {
    return (
      deviceId: string,
      service: string,
      characteristic: string,
      data: ArrayBuffer,
      ok: Done,
    ) => {
      const arrayBuffer = data instanceof ArrayBuffer;
      const bytes = arrayBuffer
        ? new Uint8Array(data.slice(0))
        : Uint8Array.from(data as unknown as ArrayLike<number>);
      this.written.push(bytes);
      this.record({
        method,
        deviceId,
        service,
        characteristic,
        bytes,
        arrayBuffer,
      });
      ok();
    };
  }

  private readonly requestMtu = (
    deviceId: string,
    mtu: number,
    ok: Done,
    fail: Done,
  ) => {
    this.record({ method: 'requestMtu', deviceId, mtu });
    const answer = () =>
      this.mtuError === null ? ok(mtu) : fail(this.mtuError);
    if (this.mtuDelayMs === null) {
      answer();
    } else {
      setTimeout(answer, this.mtuDelayMs);
    }
  };

  private readonly startNotification = (
    deviceId: string,
    service: string,
    characteristic: string,
    onData: (data: ArrayBuffer) => void,
  ) => {
    this.record({
      method: 'startNotification',
      deviceId,
      service,
      characteristic,
    });
    this.listeners.set(characteristic, onData);
  };

  private readonly stopNotification = (
    deviceId: string,
    service: string,
    characteristic: string,
    ok?: Done,
  ) => {
    this.record({
      method: 'stopNotification',
      deviceId,
      service,
      characteristic,
    });
    this.listeners.delete(characteristic);
    ok?.();
  };
}

/** Lets pending promises and mocked timers of a connecting device run. */
export async function settle(ms = 1_000): Promise<void> {
  for (let elapsed = 0; elapsed <= ms; elapsed += 50) {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
    jasmine.clock().tick(50);
  }
}
