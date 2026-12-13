import { inject, Service, signal } from '@angular/core';

import { Platform } from '@ionic/angular';

import { CapgoLLM } from '@capgo/capacitor-llm';

import {
  canRunAppleIntelligence,
  canRunGeminiNano,
  OnDeviceAi,
} from '../../stores/settings/ai-provider-rules';
import { describeError } from '../describe-error';
import { UILog } from '../uiLog';
import { GEMINI_NANO } from './gemini-nano';

/**
 * Which on-device model this device can run, asked once per app run: whether a
 * device has the model does not change while the app runs.
 */
@Service()
export class OnDeviceAiCapability {
  private readonly platform = inject(Platform);
  private readonly geminiNano = inject(GEMINI_NANO);
  private readonly uiLog = inject(UILog);
  private readonly state = signal<OnDeviceAi>({
    appleIntelligence: false,
    geminiNano: false,
  });
  public readonly onDevice = this.state.asReadonly();

  public constructor() {
    if (!this.platform.is('capacitor')) {
      return;
    }
    if (this.platform.is('android')) {
      this.geminiNano.status().then(
        (status) =>
          this.state.update((s) => ({
            ...s,
            geminiNano: canRunGeminiNano(status),
          })),
        (error: unknown) =>
          this.uiLog.error(
            'Gemini Nano status failed: ' + describeError(error),
          ),
      );
    } else if (this.platform.is('ios')) {
      CapgoLLM.getReadiness().then(
        ({ readiness }) =>
          this.state.update((s) => ({
            ...s,
            appleIntelligence: canRunAppleIntelligence(readiness),
          })),
        (error: unknown) =>
          this.uiLog.error(
            'Apple Intelligence readiness failed: ' + describeError(error),
          ),
      );
    }
  }
}
