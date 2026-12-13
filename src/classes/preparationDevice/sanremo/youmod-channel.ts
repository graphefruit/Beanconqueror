import { SANREMO_PROFILE_SIZE } from '../../../stores/sanremo/profile-codec';
import { sleep } from '../../devices/common/util';
import { SanremoApiError } from './sanremo-api';
import { YOUMOD_REV_FINAL_WEIGHT, YoumodEcoMode } from './youmod-telemetry';

/**
 * Commands of the custom firmware YOUmod over the standard tea dose
 * (`GET /api/doses/keyTea/<value>`): 244, the command, its value, each a
 * request of its own and in this order. The Wi-Fi module cuts values above
 * 250. A profile upload knocks with 241, 242, 243, sends the 256 bytes
 * (a byte from 240 as 240 and byte − 240) and commits a slot 0–15.
 *
 * Single values need no escape (from Power rev 156): 245 stops any shot and
 * counts as a weight stop (idempotent, without effect when idle); 246 every
 * ~8 s while idle tells the machine that the app holds the target weight, so
 * a shot starting within 20 s raises its volumetric limit and keeps that as
 * the fallback; 0 clears it again. From rev 158 the cup weight of a shot the
 * app ended goes back as cmd 13 and 14 for the history of the machine.
 *
 * All writes go through one queue, so two sequences never mix; rapid writes
 * (100 or 500 ms apart) stall the Modbus queue of the module. During a shot
 * the firmware takes only the stop; during an upload nothing else is sent.
 * A stop goes ahead of waiting writes but after the running one: inside a 244
 * sequence or an upload a stop value would be read as its command or a byte
 * (an upload ends itself when a shot starts). Not built: cmd 6 (steam
 * temperature; the official API sets the steam pressure) and cmd 10 (USB
 * update, destructive).
 */

export const YOUMOD_ESCAPE = 244;
export const YOUMOD_WEIGHT_STOP = 245;
export const YOUMOD_HEARTBEAT = 246;
export const YOUMOD_DISARM = 0;
export const YOUMOD_HEARTBEAT_MS = 8000;
/** The machine looks 20 s back at the shot start, so a lost 246 is repeated soon. */
export const YOUMOD_HEARTBEAT_RETRY_MS = 2000;
/** A 246 counts for a shot starting within this time; after it no 0 is needed. */
export const YOUMOD_ARM_WINDOW_MS = 20000;
/** The firmware wants the six values of the final weight 400–550 ms apart. */
export const YOUMOD_FINAL_WEIGHT_STEP_MS = 450;
export const YOUMOD_FINAL_WEIGHT_TIMEOUT_MS = 1500;
/** The firmware takes it up to 30 s after the shot end. */
export const YOUMOD_FINAL_WEIGHT_LATEST_MS = 25000;
/** 245 does not toggle, so a write without answer is sent once more. */
const WEIGHT_STOP_ATTEMPTS = 2;
/** A 2 s answer is what the YOUmod app waits per request. */
export const YOUMOD_COMMAND_TIMEOUT_MS = 2000;
/** The firmware drops the knock when its steps are 1.5 s apart. */
export const YOUMOD_KNOCK_TIMEOUT_MS = 1400;
/** The firmware drops an upload when bytes are 5 s apart. */
export const YOUMOD_BYTE_TIMEOUT_MS = 2000;
/**
 * °C. Up to 105 °C would encode as 241–250, the values of the upload knock
 * and escape; until the firmware author confirms the command reads them as a
 * value, the group stays at 104.0 °C or below.
 */
export const YOUMOD_MAX_GROUP_CELSIUS = 104;
export const YOUMOD_UPLOAD_SLOTS = 16;

const KNOCK = [241, 242, 243];
const UPLOAD_ESCAPE = 240;

export type YoumodCommand =
  | { readonly kind: 'eco'; readonly mode: YoumodEcoMode }
  | { readonly kind: 'brewSlot'; readonly slot: number }
  | { readonly kind: 'stop' }
  | { readonly kind: 'coffeeTemperature'; readonly celsius: number }
  | { readonly kind: 'groupTemperature'; readonly celsius: number }
  | { readonly kind: 'deckLights'; readonly percent: number }
  | { readonly kind: 'backflush' }
  | { readonly kind: 'purge'; readonly seconds: number };

const ECO_VALUE: Readonly<Record<YoumodEcoMode, number>> = {
  ready: 0,
  lowReady: 1,
  coffeeEco: 2,
};

/**
 * [244, command, value]. A value outside the range of the command is refused,
 * never cut: a cut slot would brew another profile, a cut temperature would
 * be shown as sent while the machine holds a different one.
 */
export function encodeYoumodCommand(command: YoumodCommand): number[] {
  switch (command.kind) {
    case 'eco':
      return [YOUMOD_ESCAPE, 1, ECO_VALUE[command.mode]];
    case 'brewSlot':
      return [YOUMOD_ESCAPE, 2, scaled(whole(command.slot), 0, 1, 0, 27)];
    case 'stop':
      return [YOUMOD_ESCAPE, 3, 1];
    case 'coffeeTemperature':
      return [YOUMOD_ESCAPE, 4, scaled(command.celsius, 80, 0.1, 0, 200)];
    case 'groupTemperature':
      return [
        YOUMOD_ESCAPE,
        5,
        scaled(
          command.celsius,
          80,
          0.1,
          0,
          (YOUMOD_MAX_GROUP_CELSIUS - 80) * 10,
        ),
      ];
    case 'deckLights':
      return [YOUMOD_ESCAPE, 7, scaled(command.percent, 0, 1, 0, 100)];
    case 'backflush':
      return [YOUMOD_ESCAPE, 8, 1];
    case 'purge':
      return [YOUMOD_ESCAPE, 9, scaled(command.seconds, 0, 0.1, 10, 100)];
  }
}

export function youmodAllowedWhileBrewing(command: YoumodCommand): boolean {
  return command.kind === 'stop';
}

export function youmodKeyTeaPath(value: number): string {
  return '/api/doses/keyTea/' + value;
}

/**
 * The answer to a keyTea write: an explicit result false is a refusal; the
 * YOUmod app only checks the HTTP status, so an answer without result counts.
 */
export function parseYoumodWrite(data: unknown): void {
  if ((data as { result?: unknown } | null)?.result === false) {
    throw new SanremoApiError('REJECTED', 'keyTea');
  }
}

/** The values of an upload of a full 256 byte image into slot 0–15. */
export function encodeYoumodUpload(image: Uint8Array, slot: number): number[] {
  if (image.length !== SANREMO_PROFILE_SIZE) {
    throw new SanremoApiError('INVALID_PROFILE', `${image.length} bytes`);
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= YOUMOD_UPLOAD_SLOTS) {
    throw new SanremoApiError('OUT_OF_RANGE', `slot ${slot}`);
  }
  const values = [...KNOCK];
  image.forEach((byte) =>
    byte < UPLOAD_ESCAPE
      ? values.push(byte)
      : values.push(UPLOAD_ESCAPE, byte - UPLOAD_ESCAPE),
  );
  values.push(slot);
  return values;
}

/**
 * The cup weight in tenths, 50–1999, as cmd 13 (hundreds) and cmd 14 (the
 * rest), each + 1.
 */
export function encodeYoumodFinalWeight(grams: number): number[] {
  const tenths = scaled(grams, 0, 0.1, 50, 1999);
  return [
    YOUMOD_ESCAPE,
    13,
    1 + Math.trunc(tenths / 100),
    YOUMOD_ESCAPE,
    14,
    1 + (tenths % 100),
  ];
}

export type YoumodFinalWeightStep =
  'wait' | 'send' | 'oldFirmware' | 'newShot' | 'tooLate';

/** After the shot ends, while no new one runs and the machine still takes it. */
export function youmodFinalWeightStep(state: {
  /** Undefined until the tag came; it pauses during a shot. */
  readonly powerRev: number | undefined;
  readonly brewing: boolean;
  readonly newShot: boolean;
  /** Since the shot end, or since the request while no end was seen. */
  readonly sinceEndMs: number;
}): YoumodFinalWeightStep {
  if (state.newShot) {
    return 'newShot';
  }
  if (state.sinceEndMs > YOUMOD_FINAL_WEIGHT_LATEST_MS) {
    return 'tooLate';
  }
  if (state.brewing || state.powerRev === undefined) {
    return 'wait';
  }
  return state.powerRev >= YOUMOD_REV_FINAL_WEIGHT ? 'send' : 'oldFirmware';
}

export type YoumodHoldStep = 'none' | 'heartbeat' | 'disarm';

/**
 * 246 while idle and the app holds the target, every 8 s (2 s after a failed
 * one); 0 when it let go, after the write on its way, until the machine took
 * it. Nothing during a shot, which keeps what the machine learned at its
 * start, nor during an upload.
 */
export function youmodHoldStep(state: {
  readonly held: boolean;
  /** YOUmod from Power rev 156 on this connection. */
  readonly armable: boolean;
  readonly brewing: boolean;
  readonly uploading: boolean;
  /** A heartbeat is still on its way. */
  readonly sending: boolean;
  /** A 246 went out since the last 0. */
  readonly armedOnMachine: boolean;
  /** Undefined before the first heartbeat of this hold. */
  readonly sinceLastMs: number | undefined;
  readonly lastFailed: boolean;
}): YoumodHoldStep {
  if (!state.armable || state.brewing || state.uploading) {
    return 'none';
  }
  if (!state.held) {
    return state.armedOnMachine && !state.sending ? 'disarm' : 'none';
  }
  const interval = state.lastFailed
    ? YOUMOD_HEARTBEAT_RETRY_MS
    : YOUMOD_HEARTBEAT_MS;
  return !state.sending &&
    (state.sinceLastMs === undefined || state.sinceLastMs >= interval)
    ? 'heartbeat'
    : 'none';
}

export interface YoumodQueueHost {
  /** One GET of a keyTea value; rejects unless the machine took it. */
  write(value: number, timeoutMs: number): Promise<void>;
  /** A shot, rinse or paddle is running (groupStatus not 0). */
  isBrewing(): boolean;
}

export interface YoumodUploadOptions {
  /** After each value: sent so far and the total. */
  readonly onProgress?: (sent: number, total: number) => void;
  readonly signal?: AbortSignal;
}

interface YoumodJob {
  /** A stop: ahead of every waiting write that is no stop. */
  readonly urgent: boolean;
  readonly run: () => Promise<void>;
}

export class YoumodWriteQueue {
  private readonly waiting: YoumodJob[] = [];
  private running = false;
  private uploading = false;

  constructor(private readonly host: YoumodQueueHost) {}

  public isUploading(): boolean {
    return this.uploading;
  }

  /** The checks before the first await run at the call, so a lock holds at once. */
  public async command(command: YoumodCommand): Promise<void> {
    const allowed = youmodAllowedWhileBrewing(command);
    if (this.uploading && !allowed) {
      throw new SanremoApiError('UPLOAD_RUNNING');
    }
    const values = encodeYoumodCommand(command);
    await this.enqueue(allowed, async () => {
      if (!allowed && this.host.isBrewing()) {
        throw new SanremoApiError('BREWING');
      }
      for (const value of values) {
        await this.host.write(value, YOUMOD_COMMAND_TIMEOUT_MS);
      }
    });
  }

  /** 245; rejects with the last error when no attempt got through. */
  public weightStop(): Promise<void> {
    return this.enqueue(true, async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          await this.host.write(YOUMOD_WEIGHT_STOP, YOUMOD_COMMAND_TIMEOUT_MS);
          return;
        } catch (error) {
          if (attempt >= WEIGHT_STOP_ATTEMPTS) {
            throw error;
          }
        }
      }
    });
  }

  /** 246 or 0, only while idle; none during an upload. */
  public async heartbeat(armed: boolean): Promise<void> {
    if (this.uploading) {
      throw new SanremoApiError('UPLOAD_RUNNING');
    }
    await this.enqueue(false, async () => {
      if (this.host.isBrewing()) {
        throw new SanremoApiError('BREWING');
      }
      await this.host.write(
        armed ? YOUMOD_HEARTBEAT : YOUMOD_DISARM,
        YOUMOD_COMMAND_TIMEOUT_MS,
      );
    });
  }

  /** The six values as one job, paced; none during a shot or an upload. */
  public async finalWeight(grams: number): Promise<void> {
    if (this.uploading) {
      throw new SanremoApiError('UPLOAD_RUNNING');
    }
    const values = encodeYoumodFinalWeight(grams);
    await this.enqueue(false, async () => {
      for (let i = 0; i < values.length; i++) {
        // A new shot may start during the ~2.3 s; it gets no half command.
        if (this.host.isBrewing()) {
          throw new SanremoApiError('BREWING');
        }
        const startedAt = Date.now();
        await this.host.write(values[i], YOUMOD_FINAL_WEIGHT_TIMEOUT_MS);
        if (i < values.length - 1) {
          await sleep(YOUMOD_FINAL_WEIGHT_STEP_MS - (Date.now() - startedAt));
        }
      }
    });
  }

  public async upload(
    image: Uint8Array,
    slot: number,
    options: YoumodUploadOptions = {},
  ): Promise<void> {
    if (this.uploading) {
      throw new SanremoApiError('UPLOAD_RUNNING');
    }
    const values = encodeYoumodUpload(image, slot);
    this.uploading = true;
    await this.enqueue(false, async () => {
      try {
        for (let i = 0; i < values.length; i++) {
          if (options.signal?.aborted) {
            throw new SanremoApiError('ABORTED');
          }
          if (this.host.isBrewing()) {
            throw new SanremoApiError('BREWING');
          }
          await this.host.write(
            values[i],
            i < KNOCK.length ? YOUMOD_KNOCK_TIMEOUT_MS : YOUMOD_BYTE_TIMEOUT_MS,
          );
          options.onProgress?.(i + 1, values.length);
        }
      } finally {
        this.uploading = false;
      }
    });
  }

  private enqueue(urgent: boolean, task: () => Promise<void>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const job = {
        urgent,
        run: () => Promise.resolve().then(task).then(resolve, reject),
      };
      const at = urgent
        ? this.waiting.findIndex((waiting) => !waiting.urgent)
        : -1;
      if (at < 0) {
        this.waiting.push(job);
      } else {
        this.waiting.splice(at, 0, job);
      }
      void this.drain();
    });
  }

  /** Takes the next job at once, so a stop asked later cannot pass it. */
  private async drain(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    while (this.waiting.length > 0) {
      await this.waiting.shift().run();
    }
    this.running = false;
  }
}

/** round((x − low) / step) within min..max, otherwise OUT_OF_RANGE. */
function scaled(
  value: number,
  low: number,
  step: number,
  min: number,
  max: number,
): number {
  const encoded = Math.round((value - low) / step);
  if (!(encoded >= min && encoded <= max)) {
    throw new SanremoApiError('OUT_OF_RANGE', String(value));
  }
  return encoded;
}

/** 1.5 is no slot; NaN is refused by scaled. */
function whole(value: number): number {
  return Number.isInteger(value) ? value : NaN;
}
