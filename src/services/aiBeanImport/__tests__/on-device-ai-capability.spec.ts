import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { CapgoLLM } from '@capgo/capacitor-llm';
import { CapgoLLMWeb } from '@capgo/capacitor-llm/dist/esm/web';

import { UILog } from '../../uiLog';
import { GEMINI_NANO, GeminiNano } from '../gemini-nano';
import { OnDeviceAiCapability } from '../on-device-ai-capability';

describe('OnDeviceAiCapability', () => {
  let nano: jasmine.SpyObj<GeminiNano>;
  let readiness: jasmine.Spy;
  let platforms: string[];
  const logError = jasmine.createSpy('error');

  // The plugin loads its web part on the first call, which takes longer than the one tick the tests wait.
  beforeAll(() => CapgoLLM.getReadiness());

  beforeEach(() => {
    platforms = [];
    logError.calls.reset();
    nano = jasmine.createSpyObj<GeminiNano>('GeminiNano', {
      status: Promise.resolve('available'),
      download: Promise.resolve(),
    });
    readiness = spyOn(CapgoLLMWeb.prototype, 'getReadiness').and.resolveTo({
      readiness: 'ready',
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: GEMINI_NANO, useValue: nano },
        { provide: UILog, useValue: { error: logError } },
        {
          provide: Platform,
          useValue: { is: (name: string) => platforms.includes(name) },
        },
      ],
    });
  });

  async function onDevice(): Promise<OnDeviceAiCapability['onDevice']> {
    const capability = TestBed.inject(OnDeviceAiCapability);
    await new Promise((resolve) => setTimeout(resolve));
    return capability.onDevice;
  }

  it('offers Gemini Nano on an Android phone that has it', async () => {
    platforms = ['android', 'capacitor'];

    expect((await onDevice())()).toEqual({
      appleIntelligence: false,
      geminiNano: true,
    });
    expect(readiness).not.toHaveBeenCalled();
  });

  it('leaves Gemini Nano out on an Android phone without it', async () => {
    platforms = ['android', 'capacitor'];
    nano.status.and.resolveTo('unavailable');

    expect((await onDevice())().geminiNano).toBeFalse();
  });

  it('leaves Gemini Nano out when the phone cannot tell, and logs why', async () => {
    platforms = ['android', 'capacitor'];
    nano.status.and.rejectWith(new Error('AICore missing'));

    expect((await onDevice())().geminiNano).toBeFalse();
    expect(logError).toHaveBeenCalled();
  });

  it('offers Apple Intelligence on an iPhone that has it switched off', async () => {
    platforms = ['ios', 'capacitor'];
    readiness.and.resolveTo({ readiness: 'Apple Intelligence is not enabled' });

    expect((await onDevice())()).toEqual({
      appleIntelligence: true,
      geminiNano: false,
    });
    expect(nano.status).not.toHaveBeenCalled();
  });

  it('leaves Apple Intelligence out on an iPhone that is too old', async () => {
    platforms = ['ios', 'capacitor'];
    readiness.and.resolveTo({
      readiness: 'Apple Intelligence requires iOS 26.0 or later',
    });

    expect((await onDevice())().appleIntelligence).toBeFalse();
  });

  it('leaves Apple Intelligence out when the iPhone cannot tell', async () => {
    platforms = ['ios', 'capacitor'];
    readiness.and.rejectWith(new Error('plugin missing'));

    expect((await onDevice())().appleIntelligence).toBeFalse();
    expect(logError).toHaveBeenCalled();
  });

  it('asks nothing outside the app', async () => {
    platforms = ['android'];

    expect((await onDevice())()).toEqual({
      appleIntelligence: false,
      geminiNano: false,
    });
    expect(nano.status).not.toHaveBeenCalled();
    expect(readiness).not.toHaveBeenCalled();
  });

  it('asks the device once per app run', async () => {
    platforms = ['android', 'capacitor'];

    await onDevice();
    await onDevice();

    expect(nano.status).toHaveBeenCalledTimes(1);
  });
});
