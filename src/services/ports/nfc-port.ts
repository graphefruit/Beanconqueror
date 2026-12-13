import { InjectionToken } from '@angular/core';

import { CapacitorNfc } from '@capgo/capacitor-nfc';

import type { INdefRecord } from '../nfcService/nfc-tag-link';
import { CapacitorNfcAdapter } from './capacitor-nfc-adapter';
import type { PortResult } from './port-result';

/** A tag held to the phone, as far as the app reads it. */
export interface NfcTag {
  /** Missing when the tag left the field before its message was read. */
  readonly ndefMessage?: readonly INdefRecord[] | null;
  /** Android's technologies of the tag, e.g. `android.nfc.tech.Ndef`. */
  readonly techTypes?: readonly string[];
}

/** Whether the device reads tags: no NFC (iPad), switched off (Android), or on. */
export type NfcState = 'none' | 'off' | 'on';

/** Why the system sheet of the iPhone closed without a tag. */
export type NfcReadEnd = 'cancelled' | 'timeout' | 'failed';

/** Receives what a reading sees until it is stopped. */
export interface NfcReading {
  onTag(tag: NfcTag): void;
  /** The iPhone's system sheet closed on its own or by the user. */
  onEnd(reason: NfcReadEnd): void;
}

/**
 * The app's only way to NFC. Messages and explanations stay with the caller; failures arrive
 * as results.
 */
export interface NfcPort {
  state(): Promise<NfcState>;
  /** Calls `listener` whenever NFC is switched on or off; returns the function that stops it. */
  onStateChange(listener: (state: NfcState) => void): () => void;
  /**
   * Starts reading: Android hands over every tag, also while the camera runs, until stopped;
   * the iPhone opens its system sheet with `prompt`. Resolves the function that stops reading.
   */
  read(
    prompt: string,
    reading: NfcReading,
  ): Promise<PortResult<() => Promise<void>>>;
  /**
   * Writes `uri` as the only record of the next tag held to the phone (with `prompt` in the
   * iPhone's sheet). Fails with `cancelled` when the sheet was closed or `signal` aborted, which
   * ends the wait at once, and with `timeout` when no tag came.
   */
  writeUri(
    uri: string,
    prompt: string,
    signal?: AbortSignal,
  ): Promise<PortResult<void>>;
  /** Opens the system's NFC settings (Android) or the app's settings (iOS). */
  openSettings(): Promise<PortResult<void>>;
}

export const NFC_PORT = new InjectionToken<NfcPort>('NFC_PORT', {
  providedIn: 'root',
  factory: () => new CapacitorNfcAdapter(CapacitorNfc),
});
