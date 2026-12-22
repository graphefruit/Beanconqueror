/**
 * Stands in for the global `ble` of the Bluetooth plugin: writes succeed and
 * the notifications a device starts can be sent from the test. Connecting
 * answers as the plugin does on Android.
 */
export class FakeBle {
  private readonly listeners = new Map<string, (data: ArrayBuffer) => void>();
  public readonly written: Uint8Array[] = [];
  /** Out of reach, a device leaves a connection asked for without an answer. */
  public inReach = true;
  /** How often a connection was asked for. */
  public connects = 0;
  private broken: ((reason: object) => void) | undefined;

  public install(): void {
    (window as unknown as { ble: unknown }).ble = this.api();
  }

  public uninstall(): void {
    delete (window as unknown as { ble?: unknown }).ble;
  }

  /** Sends a notification on a characteristic, or the only one started. */
  public notify(bytes: number[] | ArrayBuffer, characteristic?: string): void {
    const listener =
      characteristic === undefined
        ? [...this.listeners.values()][0]
        : this.listeners.get(characteristic);
    if (!listener) {
      throw new Error('The device listens to no notification');
    }
    listener(
      bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer,
    );
  }

  /** The device is switched off or carried away, which breaks its connection. */
  public goOutOfReach(): void {
    this.inReach = false;
    const broken = this.broken;
    this.broken = undefined;
    broken?.({ errorMessage: 'Peripheral Disconnected' });
  }

  private api() {
    const success = (
      _id: string,
      _service: string,
      _char: string,
      data: ArrayBuffer,
      ok: () => void,
    ) => {
      this.written.push(new Uint8Array(data));
      ok();
    };
    return {
      connect: (
        id: string,
        connected: (peripheral: object) => void,
        broken: (reason: object) => void,
      ) => {
        this.connects++;
        if (this.inReach) {
          this.broken = broken;
          connected({ id });
        }
      },
      // Whoever leaves the device hears no more of the connection.
      disconnect: (_id: string, done: () => void) => {
        this.broken = undefined;
        done();
      },
      write: success,
      writeWithoutResponse: success,
      startNotification: (
        _id: string,
        _service: string,
        characteristic: string,
        onData: (data: ArrayBuffer) => void,
      ) => this.listeners.set(characteristic, onData),
      stopNotification: (
        _id: string,
        _service: string,
        characteristic: string,
      ) => this.listeners.delete(characteristic),
    };
  }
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
