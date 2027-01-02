import { FrameReader, framesOf } from '../classes/devices/bookooMottoFrames';

/** What a Motto 80 tells in rest while no preset is chosen. */
const PERIOD = {
  bladeGap: 262,
  grindRpm: 800,
  feedingRpm: 40,
  feedingRpmDynamicMax: 65,
  selectPreset: -1,
  devState: 'IDLE',
};

type Period = typeof PERIOD;

interface Link {
  readonly lost: (reason: object) => void;
  readonly written: FrameReader;
  heard?: (value: ArrayBuffer) => void;
}

/**
 * Stands in for the global `ble` of a phone with Motto 80 grinders around it. A
 * scan sees those in reach, and one that is connected tells its values as soon
 * as the app says hello.
 */
export class FakeGrinderRadio {
  /** In reach: the names by the ids. */
  public readonly around = new Map<string, string>();
  public readonly scannedAt: number[] = [];
  public readonly connected: string[] = [];
  public readonly disconnected: string[] = [];
  /** Left while the app still listened; that has to end first. */
  public readonly leftListening: string[] = [];
  public autoConnects = 0;
  public isOn = true;
  /** Connects, but tells no values. */
  public isMute = false;
  /** A connection that is asked for waits for answer(). */
  public holdsConnect = false;
  public takesWrites = true;
  public refusesDisconnect = false;
  public failsToConnect = false;
  /** The preset that is chosen on it; -1 for none, which it calls N. */
  public preset = PERIOD.selectPreset;
  /** What was sent to be set, in the order in which it came. */
  public readonly settings: Partial<Period>[] = [];
  /** Takes what it is sent; if not, it answers all the same and stays as it is. */
  public isObedient = true;
  public failsToWrite = false;
  /** What it tells otherwise than in rest; undefined for what it does not tell. */
  private changed: Partial<Period> = {};
  private seen: ((device: object) => void) | undefined;
  private readonly links = new Map<string, Link>();
  private waiting: (() => void) | undefined;

  public install(): void {
    (window as unknown as { ble: unknown }).ble = this.api();
  }

  public uninstall(): void {
    delete (window as unknown as { ble?: unknown }).ble;
  }

  public get isScanning(): boolean {
    return this.seen !== undefined;
  }

  public isConnected(id: string): boolean {
    return this.links.has(id);
  }

  public isHeard(id: string): boolean {
    return this.links.get(id)?.heard !== undefined;
  }

  /** The running scan sees any device. */
  public see(device: { id: string; name: string }): void {
    this.seen?.(device);
  }

  /** The held connection comes about. */
  public answer(): void {
    this.waiting?.();
  }

  public lose(id: string): void {
    const link = this.links.get(id);
    this.links.delete(id);
    link?.lost({ id, errorMessage: 'Peripheral Disconnected' });
  }

  /** Is set otherwise by hand, and tells so where it is connected. */
  public turn(changed: Partial<Period>): void {
    this.changed = { ...this.changed, ...changed };
    this.preset = changed.selectPreset ?? this.preset;
    this.links.forEach((link) => this.tell(link));
  }

  /** As on a device: the highest feed follows the speed and takes the feed along. */
  private set(data: Partial<Period>): void {
    this.settings.push(data);
    if (!this.isObedient || this.preset !== PERIOD.selectPreset) {
      return;
    }
    this.changed = { ...this.changed, ...data };
    if (data.grindRpm !== undefined) {
      const highest = data.grindRpm < 650 ? 40 : 65;
      const { feedingRpm = PERIOD.feedingRpm } = this.changed;
      this.changed.feedingRpmDynamicMax = highest;
      this.changed.feedingRpm = Math.min(feedingRpm, highest);
    }
  }

  /** What was written, once it is whole. */
  private hear(link: Link | undefined, frame: ArrayBuffer): void {
    const message = link?.written.read(new Uint8Array(frame));
    if (!message) {
      return;
    }
    const { request } = JSON.parse(new TextDecoder().decode(message)) as {
      request: { geneSetting?: { data: Partial<Period> } };
    };
    if (request.geneSetting) {
      this.set(request.geneSetting.data);
    }
  }

  private tell(link: Link | undefined): void {
    const text = JSON.stringify({
      broadcast: {
        periodInfo: {
          ...PERIOD,
          ...this.changed,
          selectPreset: this.preset,
        },
      },
    });
    framesOf(new TextEncoder().encode(text), 1).forEach((frame) =>
      link?.heard?.(frame.slice().buffer),
    );
  }

  private connect(
    id: string,
    connected: (device: object) => void,
    lost: Link['lost'],
  ): void {
    this.connected.push(id);
    if (this.failsToConnect) {
      throw new Error('Bluetooth is gone');
    }
    const answer = () => {
      this.links.set(id, { lost, written: new FrameReader() });
      connected({ id, characteristics: [] });
    };
    if (this.holdsConnect) {
      this.waiting = answer;
    } else {
      answer();
    }
  }

  private api() {
    return {
      startScanWithOptions: (
        _services: string[],
        _options: object,
        found: (device: object) => void,
      ) => {
        this.seen = found;
        this.scannedAt.push(Date.now());
        queueMicrotask(() =>
          this.around.forEach((name, id) => {
            if (this.seen === found) {
              found({ id, name, advertising: {}, rssi: -50 });
            }
          }),
        );
      },
      connect: (
        id: string,
        connected: (device: object) => void,
        lost: Link['lost'],
      ) => this.connect(id, connected, lost),
      autoConnect: () => this.autoConnects++,
      // A scale beside them listens without a promise.
      startNotification: () => undefined,
      stopNotification: () => undefined,
      withPromises: { ...this.ofThePhone(), ...this.ofALink() },
    };
  }

  private ofThePhone() {
    return {
      isEnabled: () =>
        this.isOn ? Promise.resolve() : Promise.reject(new Error('off')),
      stopScan: () => {
        this.seen = undefined;
        return Promise.resolve();
      },
      disconnect: (id: string) => {
        if (this.refusesDisconnect) {
          return Promise.reject(new Error('refused'));
        }
        if (this.isHeard(id)) {
          this.leftListening.push(id);
        }
        this.disconnected.push(id);
        this.links.delete(id);
        return Promise.resolve();
      },
    };
  }

  private ofALink() {
    return {
      startNotification: (
        id: string,
        _service: string,
        _characteristic: string,
        heard: (value: ArrayBuffer) => void,
      ) => {
        const link = this.links.get(id);
        if (link) {
          link.heard = heard;
        }
        return Promise.resolve();
      },
      stopNotification: (id: string) => {
        const link = this.links.get(id);
        if (link) {
          link.heard = undefined;
        }
        return Promise.resolve();
      },
      write: (
        id: string,
        _service: string,
        _characteristic: string,
        frame: ArrayBuffer,
      ) => {
        if (!this.takesWrites) {
          return new Promise<void>(() => undefined);
        }
        if (this.failsToWrite) {
          return Promise.reject(new Error('Not written'));
        }
        this.hear(this.links.get(id), frame);
        if (!this.isMute) {
          this.tell(this.links.get(id));
        }
        return Promise.resolve();
      },
    };
  }
}
