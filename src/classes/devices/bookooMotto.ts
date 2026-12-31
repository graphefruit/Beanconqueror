import { computed, signal } from '@angular/core';

import { firstValueFrom, Subject } from 'rxjs';
import { filter, map, startWith, takeUntil } from 'rxjs/operators';

import { TimeLimitError, withinTime } from '../withinTime';
import { LimitedPeripheralData, PeripheralData } from './ble.types';
import { FrameReader, framesOf } from './bookooMottoFrames';
import { Logger } from './common/logger';
import {
  GrinderDevice,
  GrinderLimit,
  GrinderReading,
  GrinderValues,
  SentValue,
} from './grinderBluetoothDevice';

/** The calls of the Bluetooth plugin this grinder uses. */
interface BlePlugin {
  readonly withPromises: {
    startNotification(
      id: string,
      service: string,
      characteristic: string,
      heard: (value: ArrayBuffer) => void,
      failed: (error: unknown) => void,
    ): Promise<void>;
    stopNotification(
      id: string,
      service: string,
      characteristic: string,
    ): Promise<void>;
    write(
      id: string,
      service: string,
      characteristic: string,
      value: ArrayBufferLike,
    ): Promise<void>;
  };
}

const ble = () => (window as unknown as { ble: BlePlugin }).ble.withPromises;

const SERVICE = '4d543830-0001-4b80-8f00-424f4f4b4f4f';
const WRITTEN = '4d543830-0002-4b80-8f00-424f4f4b4f4f';
const NOTIFIED = '4d543830-0003-4b80-8f00-424f4f4b4f4f';

// Measured on a device: it told its first values 0.45 s after the connection,
// and a value it took after 0.55 s at the latest.
const ANSWER_MS = 5_000;
const LOG_EVERY_MS = 1_000;
const STUCK_AFTER = 2;

// Measured on a device: 300 was refused as out of range, 500 to 1500 were
// taken. The smallest step was not measured.
const SPEED: GrinderLimit = { min: 500, max: 1500, step: 1 };
const LOWEST_FEED = 10;
// Measured on a device: "N" on its display is no preset.
const NO_PRESET = -1;
const PRESETS: readonly unknown[] = [0, 1, 2];
const TURNING = 'ADJUSTMENTPURGE';

const SENT_AS: Readonly<Record<SentValue, string>> = {
  speed: 'grindRpm',
  feed: 'feedingRpm',
};

type Fields = Readonly<Record<string, unknown>>;

function fieldsOf(value: unknown): Fields {
  return typeof value === 'object' && value !== null ? (value as Fields) : {};
}

/** A finite number, also written as text; undefined for everything else. */
function numberOf(value: unknown): number | undefined {
  const isNumber =
    typeof value === 'number' ||
    (typeof value === 'string' && value.trim() !== '');
  const number = isNumber ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
}

function isSame(one: GrinderReading, other: GrinderReading): boolean {
  return (
    one.grind === other.grind &&
    one.speed === other.speed &&
    one.feed === other.feed
  );
}

/**
 * Its name, the only thing that tells it: it does not advertise its service.
 * An iPhone may have it in the advert alone.
 */
function nameOf(device: LimitedPeripheralData): string | undefined {
  const { kCBAdvDataLocalName } = fieldsOf(device.advertising);
  return [device.name, kCBAdvDataLocalName].find(
    (name): name is string =>
      typeof name === 'string' &&
      /^bookoo mt80 [0-9a-f]{8}$/i.test(name.trim()),
  );
}

/**
 * The Bookoo Motto 80. It takes speed and feed only while no preset is chosen
 * on it. A grind size sent to it is answered with "success" and ignored, so
 * none is sent. Its answers to writes prove nothing: what is set is only in the
 * `periodInfo` it sends about every 0.2 s, with gaps of up to 11 s.
 *
 * With it the grinder also sends its serial number and the name of the Wi-Fi.
 * Both are left unread, and no message may get into the log.
 */
export class BookooMotto extends GrinderDevice {
  private readonly told = signal<GrinderReading>({}, { equal: isSame });
  private readonly highestFeed = signal<number | undefined>(undefined);
  private readonly preset = signal<number | undefined>(undefined);
  private readonly state = signal<unknown>(undefined);
  private readonly unanswered = signal(0);

  public readonly reading = this.told.asReadonly();
  public readonly limits = computed(() => {
    const max = this.highestFeed();
    return max === undefined || max < LOWEST_FEED
      ? { speed: SPEED }
      : { speed: SPEED, feed: { min: LOWEST_FEED, max, step: 1 } };
  });
  public readonly takesValues = computed(() => {
    const preset = this.preset();
    if (preset === NO_PRESET) {
      return true;
    }
    return PRESETS.includes(preset) ? false : undefined;
  });
  public readonly isTurning = computed(() => this.state() === TURNING);
  public readonly isStuck = computed(() => this.unanswered() >= STUCK_AFTER);

  private readonly logger = new Logger('Bookoo Motto 80');
  /** Counts starts and stops; what belongs to an earlier one changes nothing more. */
  private run = 0;
  private isReady = false;
  private starting: Promise<boolean> | undefined;
  private stopping: Promise<void> = Promise.resolve();
  private subscribing: Promise<void> | undefined;
  private readonly heard = new Subject<void>();
  private readonly ended = new Subject<void>();
  private frames = new FrameReader();
  private sequence = 0;
  private writing: Promise<boolean> = Promise.resolve(true);
  private logged: GrinderReading | undefined;
  private loggedAt = 0;

  constructor(data: PeripheralData) {
    super({ ...data, name: nameOf(data) ?? data.name });
  }

  public static test(device: LimitedPeripheralData): boolean {
    return nameOf(device) !== undefined;
  }

  public start(): Promise<boolean> {
    if (this.starting === undefined) {
      this.starting = this.begin(++this.run);
    }
    return this.starting;
  }

  public stop(): Promise<void> {
    this.run++;
    this.starting = undefined;
    this.isReady = false;
    this.ended.next();
    this.stopping = this.stopping.then(() => this.unsubscribe());
    return this.stopping;
  }

  public async write({
    speed,
    feed,
  }: Readonly<Partial<Pick<GrinderValues, SentValue>>>): Promise<boolean> {
    if (speed !== undefined && !(await this.set('speed', speed))) {
      return false;
    }
    if (feed === undefined) {
      return speed !== undefined;
    }
    // The highest feed follows the speed and is told together with it.
    const isSpeedSet =
      speed === undefined ||
      (await this.until(() => this.reading().speed === speed));
    return isSpeedSet ? this.set('feed', feed) : false;
  }

  private async begin(run: number): Promise<boolean> {
    this.told.set({});
    this.highestFeed.set(undefined);
    this.preset.set(undefined);
    this.state.set(undefined);
    this.unanswered.set(0);
    this.frames = new FrameReader();
    this.writing = Promise.resolve(true);
    // The time for it also counts while the last stop is still open.
    const told = this.until(() => this.isReady);
    const isReady = await Promise.race([
      told,
      this.stopping.then(() => this.open(run)).then((isOpen) => isOpen && told),
    ]);
    if (!isReady && run === this.run) {
      this.logger.error('It told no values');
      void this.stop();
    }
    return isReady;
  }

  /** Listens and says hello, whereupon the grinder begins to tell its values. */
  private async open(run: number): Promise<boolean> {
    if (run !== this.run) {
      return false;
    }
    try {
      this.subscribing = ble().startNotification(
        this.device_id,
        SERVICE,
        NOTIFIED,
        (value) => {
          if (run === this.run) {
            this.hear(new Uint8Array(value));
          }
        },
        (error) => this.logger.error('Listening failed', error),
      );
      await this.subscribing;
    } catch (error) {
      this.logger.error('Listening could not start', error);
      return false;
    }
    return run === this.run && this.send({ appHello: { op: 'handshake' } });
  }

  private async unsubscribe(): Promise<void> {
    const subscribing = this.subscribing;
    if (subscribing === undefined) {
      return;
    }
    this.subscribing = undefined;
    try {
      // Stopped before it has begun, listening would begin all the same.
      await withinTime(subscribing, ANSWER_MS, 'It never began').catch(
        () => undefined,
      );
      await withinTime(
        ble().stopNotification(this.device_id, SERVICE, NOTIFIED),
        ANSWER_MS,
        'No answer',
      );
    } catch (error) {
      this.logger.error('Listening could not be stopped', String(error));
    }
  }

  /** False when it does not come true in time, or the grinder is stopped before. */
  private until(isIt: () => boolean): Promise<boolean> {
    const comesTrue = firstValueFrom(
      this.heard.pipe(
        startWith(undefined),
        filter(isIt),
        map(() => true),
        takeUntil(this.ended),
      ),
      { defaultValue: false },
    );
    return withinTime(comesTrue, ANSWER_MS, 'Not told').catch(() => false);
  }

  private set(value: SentValue, wanted: number): Promise<boolean> {
    const limit: GrinderLimit | undefined = this.limits()[value];
    const isTaken =
      this.isReady &&
      this.takesValues() !== false &&
      limit !== undefined &&
      wanted >= limit.min &&
      wanted <= limit.max;
    return isTaken
      ? this.send({
          geneSetting: { op: 'set', data: { [SENT_AS[value]]: wanted } },
        })
      : Promise.resolve(false);
  }

  /** One whole message after the other, or their frames would mix. */
  private send(request: object): Promise<boolean> {
    const run = this.run;
    this.sequence = (this.sequence + 1) & 0xffff;
    const message = new TextEncoder().encode(JSON.stringify({ request }));
    const frames = framesOf(message, this.sequence);
    this.writing = this.writing.then(() => this.sendFrames(frames, run));
    return this.writing;
  }

  private async sendFrames(
    frames: readonly Uint8Array[],
    run: number,
  ): Promise<boolean> {
    for (const frame of frames) {
      if (run !== this.run || !(await this.sendFrame(frame, run))) {
        return false;
      }
    }
    return true;
  }

  private async sendFrame(frame: Uint8Array, run: number): Promise<boolean> {
    let isUnanswered = false;
    try {
      await withinTime(
        ble().write(this.device_id, SERVICE, WRITTEN, frame.buffer),
        ANSWER_MS,
        'No answer',
      );
      return true;
    } catch (error) {
      isUnanswered = error instanceof TimeLimitError;
      this.logger.error('Writing failed', String(error));
      return false;
    } finally {
      if (run === this.run) {
        this.unanswered.update((count) => (isUnanswered ? count + 1 : 0));
      }
    }
  }

  private hear(frame: Uint8Array): void {
    try {
      const message = this.frames.read(frame);
      if (message) {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(message);
        this.take(JSON.parse(text));
      }
    } catch {
      // The error of a broken message quotes from it.
      this.logger.error('A message could not be read');
    }
  }

  private take(message: unknown): void {
    const { broadcast } = fieldsOf(message);
    const period = fieldsOf(fieldsOf(broadcast).periodInfo);
    if (Object.keys(period).length === 0) {
      return;
    }
    const grind = numberOf(period.bladeGap);
    const speed = numberOf(period.grindRpm);
    const feed = numberOf(period.feedingRpm);
    this.told.update((last) => ({
      ...last,
      ...(grind !== undefined && { grind }),
      ...(speed !== undefined && { speed }),
      ...(feed !== undefined && { feed }),
    }));
    this.highestFeed.update(
      (last) => numberOf(period.feedingRpmDynamicMax) ?? last,
    );
    this.preset.set(numberOf(period.selectPreset));
    this.state.update((last) =>
      typeof period.devState === 'string' ? period.devState : last,
    );
    this.isReady = true;
    this.logReading();
    this.heard.next();
  }

  private logReading(): void {
    const reading = this.told();
    const now = Date.now();
    if (reading !== this.logged && now - this.loggedAt >= LOG_EVERY_MS) {
      this.logged = reading;
      this.loggedAt = now;
      this.logger.log('It tells', reading);
    }
  }
}
