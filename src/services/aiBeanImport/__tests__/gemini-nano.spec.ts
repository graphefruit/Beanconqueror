import { TestBed } from '@angular/core/testing';

import {
  GEMINI_NANO,
  geminiNanoNotReadyKey,
  GeminiNanoStatus,
} from '../gemini-nano';

describe('geminiNanoNotReadyKey', () => {
  it('tells for each state of the model what the import waits for', () => {
    const cases: [GeminiNanoStatus, string | undefined][] = [
      ['available', undefined],
      ['downloadable', 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_STARTED'],
      ['downloading', 'AI_IMPORT_GEMINI_NANO_DOWNLOADING'],
      ['unavailable', 'AI_IMPORT_REQUIRES_GEMINI_NANO'],
    ];
    for (const [status, key] of cases) {
      expect(geminiNanoNotReadyKey(status)).withContext(status).toBe(key);
    }
  });
});

describe('GEMINI_NANO', () => {
  // The plugin proxy cannot be spied on; outside the app it answers that the
  // Android plugin is missing, which shows that the token calls it.
  it('reaches the native calls of the Android app', async () => {
    const nano = TestBed.inject(GEMINI_NANO);

    await expectAsync(nano.status()).toBeRejectedWith(
      jasmine.objectContaining({ code: 'UNIMPLEMENTED' }),
    );
    await expectAsync(nano.download()).toBeRejectedWith(
      jasmine.objectContaining({ code: 'UNIMPLEMENTED' }),
    );
  });
});
