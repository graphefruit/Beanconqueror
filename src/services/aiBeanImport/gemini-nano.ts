import { InjectionToken } from '@angular/core';

import {
  AndroidNativeCalls,
  BCAndroidNativeCalls,
} from '../../native/android-native-calls-plugin';

export type GeminiNanoStatus = Awaited<
  ReturnType<BCAndroidNativeCalls['geminiNanoStatus']>
>['status'];

/** Gemini Nano of the Android app; prompts and answers stay on the device. */
export interface GeminiNano {
  status: () => Promise<GeminiNanoStatus>;
  /** Starts the one-time model download through AICore. */
  download: () => Promise<void>;
}

/** Plugin proxies cannot be spied on, so tests replace Gemini Nano at this token. */
export const GEMINI_NANO = new InjectionToken<GeminiNano>('GEMINI_NANO', {
  providedIn: 'root',
  factory: () => ({
    status: async () => (await AndroidNativeCalls.geminiNanoStatus()).status,
    download: () => AndroidNativeCalls.geminiNanoDownload(),
  }),
});

/** What the bean import waits for; nothing once the model is on the device. */
export function geminiNanoNotReadyKey(
  status: GeminiNanoStatus,
): string | undefined {
  switch (status) {
    case 'available':
      return undefined;
    case 'downloadable':
      return 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_STARTED';
    case 'downloading':
      return 'AI_IMPORT_GEMINI_NANO_DOWNLOADING';
    default:
      return 'AI_IMPORT_REQUIRES_GEMINI_NANO';
  }
}
