import { SANREMO_PROFILE_SIZE } from '../../../stores/sanremo/profile-codec';
import { SanremoApiError } from './sanremo-api';
import { YoumodEcoMode } from './youmod-telemetry';

/**
 * Commands of the custom firmware YOUmod over the standard tea dose
 * (`GET /api/doses/keyTea/<value>`): 244, the command, its value, each a
 * request of its own and in this order. The Wi-Fi module cuts values above
 * 250. A profile upload knocks with 241, 242, 243, sends the 256 bytes
 * (a byte from 240 as 240 and byte − 240) and commits a slot 0–15.
 *
 * All writes go through one queue, so two sequences never mix. During a shot
 * the firmware takes only the stop; during an upload nothing else is sent
 * (a stop waits and runs once the upload ends, which it does when a shot
 * starts). Not built: cmd 6 (steam temperature; the official API sets the
 * steam pressure) and cmd 10 (USB update, destructive).
 */

export const YOUMOD_ESCAPE = 244;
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

export class YoumodWriteQueue {
  private tail: Promise<unknown> = Promise.resolve();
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
    await this.enqueue(async () => {
      if (!allowed && this.host.isBrewing()) {
        throw new SanremoApiError('BREWING');
      }
      for (const value of values) {
        await this.host.write(value, YOUMOD_COMMAND_TIMEOUT_MS);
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
    await this.enqueue(async () => {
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

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.tail.then(task);
    this.tail = run.catch(() => undefined);
    return run;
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
