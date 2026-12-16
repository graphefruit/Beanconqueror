/**
 * Stands in for the global `ble` of the Bluetooth plugin: writes succeed and
 * the notifications a device starts can be sent from the test.
 */
export class FakeBle {
  private readonly listeners = new Map<string, (data: ArrayBuffer) => void>();
  public readonly written: Uint8Array[] = [];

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
