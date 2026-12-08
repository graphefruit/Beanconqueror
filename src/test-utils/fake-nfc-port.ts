import type {
  NfcPort,
  NfcReadEnd,
  NfcReading,
  NfcState,
  NfcTag,
} from '../services/ports/nfc-port';
import type { PortResult } from '../services/ports/port-result';

/** NFC_PORT without hardware for unit tests; set the answers, then call the code under test. */
export class FakeNfcPort implements NfcPort {
  public current: NfcState = 'on';
  /** When set, starting to read or write fails with this message. */
  public startError: string | undefined;
  /** When set, writing fails with this message. */
  public writeError: string | undefined;
  public readonly written: string[] = [];
  /** The prompts of the iPhone's sheet, one per reading or writing. */
  public readonly prompts: string[] = [];
  public settingsOpened = 0;
  private session: NfcReading | undefined;
  private readonly listeners = new Set<(state: NfcState) => void>();

  /** Whether a reading or writing waits for a tag. */
  public get reading(): boolean {
    return this.session !== undefined;
  }

  public state(): Promise<NfcState> {
    return Promise.resolve(this.current);
  }

  public onStateChange(listener: (state: NfcState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public read(
    prompt: string,
    reading: NfcReading,
  ): Promise<PortResult<() => Promise<void>>> {
    this.prompts.push(prompt);
    if (this.startError !== undefined) {
      return Promise.resolve({ ok: false, error: this.startError });
    }
    this.session = reading;
    return Promise.resolve({
      ok: true,
      value: () => {
        if (this.session === reading) {
          this.session = undefined;
        }
        return Promise.resolve();
      },
    });
  }

  public writeUri(
    uri: string,
    prompt: string,
    signal?: AbortSignal,
  ): Promise<PortResult<void>> {
    this.prompts.push(prompt);
    if (this.startError !== undefined) {
      return Promise.resolve({ ok: false, error: this.startError });
    }
    if (signal?.aborted) {
      return Promise.resolve({ ok: false, error: 'cancelled' });
    }
    return new Promise((resolve) => {
      const session: NfcReading = {
        onTag: () => {
          this.session = undefined;
          if (this.writeError !== undefined) {
            resolve({ ok: false, error: this.writeError });
            return;
          }
          this.written.push(uri);
          resolve({ ok: true, value: undefined });
        },
        onEnd: (reason) => resolve({ ok: false, error: reason }),
      };
      this.session = session;
      signal?.addEventListener(
        'abort',
        () => {
          if (this.session === session) {
            this.session = undefined;
          }
          resolve({ ok: false, error: 'cancelled' });
        },
        { once: true },
      );
    });
  }

  public openSettings(): Promise<PortResult<void>> {
    this.settingsOpened++;
    return Promise.resolve({ ok: true, value: undefined });
  }

  /** NFC is switched on or off in the system. */
  public switchState(state: NfcState): void {
    this.current = state;
    for (const listener of this.listeners) {
      listener(state);
    }
  }

  /** Holds a tag to the phone; false if nothing reads. */
  public present(tag: NfcTag): boolean {
    const session = this.session;
    session?.onTag(tag);
    return session !== undefined;
  }

  /** Closes the iPhone's system sheet. */
  public end(reason: NfcReadEnd): void {
    const session = this.session;
    this.session = undefined;
    session?.onEnd(reason);
  }
}
