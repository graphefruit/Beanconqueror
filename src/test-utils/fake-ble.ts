interface Listener {
  readonly onData: (data: ArrayBuffer) => void;
  readonly onEnd: ((reason: string) => void) | undefined;
  /** The connection it was started on, as `connects` counts them. */
  readonly connection: number;
}

/** Writes to a characteristic of a device, and tells whether that has arrived. */
type Write = (
  id: string,
  service: string,
  characteristic: string,
  data: ArrayBuffer,
  ok: () => void,
  failed?: (reason: string) => void,
) => void;

/**
 * Stands in for the global `ble` of the Bluetooth plugin: writes succeed and
 * the notifications a device starts can be sent from the test. Connecting
 * answers as the plugin does on Android.
 */
export class FakeBle {
  /** Told of each write that reaches the device. */
  public onWrite: (characteristic: string, data: Uint8Array) => void = () =>
    undefined;
  /** Told when a connection is asked for, and when it is given up. */
  public onLink: (asked: 'connect' | 'disconnect') => void = () => undefined;
  /** Which writes fail, although the device is connected. */
  public refuses: (data: Uint8Array) => boolean = () => false;
  /** Which writes neither arrive nor fail. */
  public ignores: (data: Uint8Array) => boolean = () => false;
  /** Milliseconds until a write has reached the device, or has failed. */
  public writesTake = 0;
  /** Milliseconds until the plugin has begun to listen to a notification. */
  public listeningTakes = 0;
  private readonly listeners = new Map<string, Listener>();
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

  /** The notifications of a characteristic arrive; a new connection starts without any. */
  public hears(characteristic: string): boolean {
    const listener = this.listeners.get(characteristic);
    return listener?.connection === this.connects && !this.lost;
  }

  /**
   * On iOS the plugin tells who listens that a lost connection has ended the
   * notifications, before it reports the loss itself. On Android nobody
   * hears of it.
   */
  public endNotifications(): void {
    const ended = [...this.listeners.values()];
    this.listeners.clear();
    ended.forEach(({ onEnd }) => onEnd?.('Peripheral disconnected'));
  }

  /** There was a connection, and it is gone. */
  private get lost(): boolean {
    return this.connects > 0 && !this.broken;
  }

  private readonly write: Write = (...args) => {
    if (this.writesTake > 0) {
      setTimeout(() => this.arrive(...args), this.writesTake);
    } else {
      this.arrive(...args);
    }
  };

  private readonly arrive: Write = (
    id,
    _service,
    characteristic,
    data,
    ok,
    failed,
  ) => {
    const bytes = new Uint8Array(data);
    if (this.ignores(bytes)) {
      return;
    }
    if (this.lost || this.refuses(bytes)) {
      failed?.(`Peripheral ${id} is not connected.`);
      return;
    }
    this.take(characteristic, bytes);
    ok();
  };

  private take(characteristic: string, bytes: Uint8Array): void {
    this.written.push(bytes);
    this.onWrite(characteristic, bytes);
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
    listener.onData(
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

  private readonly startNotification = (
    _id: string,
    _service: string,
    characteristic: string,
    onData: Listener['onData'],
    onEnd?: Listener['onEnd'],
  ): void => {
    this.listeners.set(characteristic, {
      onData,
      onEnd,
      connection: this.connects,
    });
  };

  private readonly stopNotification = (
    _id: string,
    _service: string,
    characteristic: string,
    done?: () => void,
  ): void => {
    this.listeners.delete(characteristic);
    done?.();
  };

  /** The calls of the plugin that answer with a promise. */
  private withPromises() {
    return {
      startNotification: (
        ...args: Parameters<FakeBle['startNotification']>
      ): Promise<void> =>
        new Promise((resolve) => {
          const begin = () => {
            this.startNotification(...args);
            resolve();
          };
          if (this.listeningTakes > 0) {
            setTimeout(begin, this.listeningTakes);
          } else {
            begin();
          }
        }),
      stopNotification: (
        id: string,
        service: string,
        characteristic: string,
      ): Promise<void> =>
        new Promise((resolve) =>
          this.stopNotification(id, service, characteristic, resolve),
        ),
      write: (
        id: string,
        service: string,
        characteristic: string,
        data: ArrayBuffer,
      ): Promise<void> =>
        new Promise((resolve, reject) =>
          // The plugin rejects with a bare text.
          this.write(id, service, characteristic, data, resolve, reject),
        ),
    };
  }

  private api() {
    return {
      withPromises: this.withPromises(),
      connect: (
        id: string,
        connected: (peripheral: object) => void,
        broken: (reason: object) => void,
      ) => {
        this.connects++;
        this.onLink('connect');
        if (this.inReach) {
          this.broken = broken;
          connected({ id });
        }
      },
      // Whoever leaves the device hears no more of the connection.
      disconnect: (_id: string, done: () => void) => {
        this.onLink('disconnect');
        this.broken = undefined;
        done();
      },
      write: this.write,
      writeWithoutResponse: this.write,
      startNotification: this.startNotification,
      stopNotification: this.stopNotification,
      isConnected: (_id: string, yes: () => void, no: () => void) =>
        this.broken ? yes() : no(),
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
