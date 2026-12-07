import type {
  CapacitorNfcPlugin,
  NdefRecord,
  NfcSessionEndEvent,
  NfcStatus,
} from '@capgo/capacitor-nfc';

import type { NfcPort, NfcReadEnd, NfcReading, NfcState } from './nfc-port';
import { messageOf, type PortResult } from './port-result';

/** The part of @capgo/capacitor-nfc the app uses. */
export type NfcPlugin = Pick<
  CapacitorNfcPlugin,
  | 'isSupported'
  | 'getStatus'
  | 'startScanning'
  | 'stopScanning'
  | 'write'
  | 'showSettings'
  | 'addListener'
>;

/** A tag held for writing must come within this time; the sheet of the iPhone ends at 60 s. */
export const WRITE_TIMEOUT_MS = 30_000;

const END_REASONS: Record<NfcSessionEndEvent['reason'], NfcReadEnd> = {
  userCancelled: 'cancelled',
  sessionTimeout: 'timeout',
  invalidated: 'failed',
};

const DONE: PortResult<void> = { ok: true, value: undefined };
const CANCELLED: PortResult<void> = { ok: false, error: 'cancelled' };

function stateOf(status: NfcStatus): NfcState {
  if (status === 'NFC_DISABLED') {
    return 'off';
  }
  return status === 'NO_NFC' ? 'none' : 'on';
}

/** A URI record without an abbreviated prefix (NFC Forum URI RTD, code 0). */
function uriRecord(uri: string): NdefRecord {
  return {
    tnf: 1,
    type: [0x55],
    id: [],
    payload: [0, ...new TextEncoder().encode(uri)],
  };
}

function failure(error: unknown): PortResult<never> {
  return { ok: false, error: messageOf(error) };
}

/** NFC_PORT over @capgo/capacitor-nfc: the only code that calls the plugin. */
export class CapacitorNfcAdapter implements NfcPort {
  /** The reading or writing that receives the plugin's events; one at a time. */
  private session: NfcReading | undefined;
  private readonly stateListeners = new Set<(state: NfcState) => void>();
  private listening: Promise<void> | undefined;

  constructor(private readonly plugin: NfcPlugin) {}

  public async state(): Promise<NfcState> {
    try {
      const { supported } = await this.plugin.isSupported();
      return supported
        ? stateOf((await this.plugin.getStatus()).status)
        : 'none';
    } catch {
      return 'none';
    }
  }

  public onStateChange(listener: (state: NfcState) => void): () => void {
    this.stateListeners.add(listener);
    void this.listen();
    return () => this.stateListeners.delete(listener);
  }

  public async read(
    prompt: string,
    reading: NfcReading,
  ): Promise<PortResult<() => Promise<void>>> {
    await this.listen();
    this.session = reading;
    try {
      await this.plugin.startScanning({
        alertMessage: prompt,
        invalidateAfterFirstRead: true,
      });
    } catch (error) {
      this.release(reading);
      return failure(error);
    }
    return { ok: true, value: () => this.stop(reading) };
  }

  public async writeUri(
    uri: string,
    prompt: string,
    signal?: AbortSignal,
  ): Promise<PortResult<void>> {
    await this.listen();
    if (signal?.aborted) {
      return CANCELLED;
    }
    return new Promise((resolve) => {
      let writing = false;
      let done = false;
      const finish = (result: PortResult<void>) => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        void this.stop(session);
        resolve(result);
      };
      // The caller went away: no later tag may get this link.
      const abort = () => finish(CANCELLED);
      const session: NfcReading = {
        // Android keeps handing over the tag while it stays in the field.
        onTag: () => {
          if (writing) {
            return;
          }
          writing = true;
          this.plugin.write({ records: [uriRecord(uri)] }).then(
            () => finish(DONE),
            (error: unknown) => finish(failure(error)),
          );
        },
        onEnd: (reason) =>
          finish({ ok: false, error: reason === 'failed' ? 'failed' : reason }),
      };
      const timer = setTimeout(
        () => finish({ ok: false, error: 'timeout' }),
        WRITE_TIMEOUT_MS,
      );
      signal?.addEventListener('abort', abort, { once: true });
      this.session = session;
      this.plugin
        .startScanning({
          alertMessage: prompt,
          invalidateAfterFirstRead: false,
        })
        .catch((error: unknown) => finish(failure(error)));
    });
  }

  public async openSettings(): Promise<PortResult<void>> {
    try {
      await this.plugin.showSettings();
      return DONE;
    } catch (error) {
      return failure(error);
    }
  }

  private release(session: NfcReading): void {
    if (this.session === session) {
      this.session = undefined;
    }
  }

  private async stop(session: NfcReading): Promise<void> {
    if (this.session !== session) {
      return;
    }
    this.session = undefined;
    try {
      await this.plugin.stopScanning();
    } catch {
      // Nothing to stop any more, e.g. after the system sheet closed.
    }
  }

  /**
   * The plugin keeps an event that finds no listener and hands it to the next one, so a tag
   * read during one visit would arrive in the next. The listeners therefore stay for the
   * lifetime of the app and pass events on only to the reading that runs.
   */
  private listen(): Promise<void> {
    this.listening ??= Promise.all([
      this.plugin.addListener('nfcEvent', (event) =>
        this.session?.onTag(event.tag),
      ),
      this.plugin.addListener('nfcSessionEnd', (event) => {
        const session = this.session;
        this.session = undefined;
        session?.onEnd(END_REASONS[event.reason] ?? 'failed');
      }),
      this.plugin.addListener('nfcStateChange', (event) => {
        for (const listener of this.stateListeners) {
          listener(stateOf(event.status));
        }
      }),
    ]).then(
      () => undefined,
      // The browser has no NFC and refuses listeners.
      () => undefined,
    );
    return this.listening;
  }
}
