import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DeviceHardware } from '../../../stores/settings/display-rules';
import { ReducedMotion } from '../../a11y/reduced-motion.service';
import {
  DEVICE_HARDWARE,
  OVERLAY_BLUR_ATTRIBUTE,
  OverlayBackdrop,
} from '../overlay-backdrop.service';

describe('OverlayBackdrop', () => {
  const fast: DeviceHardware = {
    platform: 'android',
    osVersion: '16',
    cores: 8,
    memoryGb: 8,
  };
  const slow: DeviceHardware = { ...fast, osVersion: '11', memoryGb: 4 };
  let reduce: ReturnType<typeof signal<boolean>>;
  let read: jasmine.Spy<() => Promise<DeviceHardware>>;

  function root(): HTMLElement {
    return document.documentElement;
  }

  async function start(
    hardware: Promise<DeviceHardware>,
    reduceMotion = false,
  ): Promise<void> {
    reduce = signal(reduceMotion);
    read = jasmine.createSpy('read').and.returnValue(hardware);
    TestBed.configureTestingModule({
      providers: [
        { provide: ReducedMotion, useValue: { on: reduce } },
        { provide: DEVICE_HARDWARE, useValue: read },
      ],
    });
    TestBed.inject(OverlayBackdrop).start();
    await hardware.catch(() => undefined);
    await Promise.resolve();
    TestBed.tick();
  }

  afterEach(() => root().removeAttribute(OVERLAY_BLUR_ATTRIBUTE));

  it('marks a fast device for the blur', async () => {
    await start(Promise.resolve(fast));
    expect(root().getAttribute(OVERLAY_BLUR_ATTRIBUTE)).toBe('true');
  });

  it('marks a slow device for the darker backdrop', async () => {
    await start(Promise.resolve(slow));
    expect(root().getAttribute(OVERLAY_BLUR_ATTRIBUTE)).toBe('false');
  });

  it('reads the hardware once and follows "reduce motion" afterwards', async () => {
    await start(Promise.resolve(fast));
    reduce.set(true);
    TestBed.tick();
    expect(root().getAttribute(OVERLAY_BLUR_ATTRIBUTE)).toBe('false');
    reduce.set(false);
    TestBed.tick();
    expect(root().getAttribute(OVERLAY_BLUR_ATTRIBUTE)).toBe('true');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps the darker backdrop when the hardware cannot be read', async () => {
    await start(Promise.reject(new Error('no device plugin')));
    expect(root().getAttribute(OVERLAY_BLUR_ATTRIBUTE)).toBe('false');
  });

  it('reads platform, system version, cores and memory in the browser', async () => {
    const hardware = await TestBed.inject(DEVICE_HARDWARE)();
    expect(hardware.platform).toBe('web');
    expect(typeof hardware.osVersion).toBe('string');
    expect(hardware.cores).toBe(navigator.hardwareConcurrency);
  });
});
