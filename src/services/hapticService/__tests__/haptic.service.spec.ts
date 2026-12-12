import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ISettings } from '../../../interfaces/settings/iSettings';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { HapticService, IONIC_HAPTICS_CONFIG } from '../haptic.service';

describe('HapticService', () => {
  let settings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;
  let ionicConfig: jasmine.Spy;

  function create(hapticOn?: boolean): HapticService {
    settings = signal({
      haptic_feedback_active: hapticOn,
    } as DeepReadonly<ISettings>);
    ionicConfig = jasmine.createSpy('set');
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: { settings } },
        {
          provide: IONIC_HAPTICS_CONFIG,
          useValue: () => ({ set: ionicConfig }),
        },
      ],
    });
    const service = TestBed.inject(HapticService);
    TestBed.tick();
    return service;
  }

  it('vibrates for one second', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);

    await create(true).vibrate();

    expect(vibrate).toHaveBeenCalledOnceWith([1000]);
  });

  it('gives a short tick on every call', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);
    const haptics = create(true);

    await haptics.tick();
    await haptics.tick();

    expect(vibrate.calls.allArgs()).toEqual([[[70]], [[70]]]);
  });

  it('stays still where vibration is not supported', async () => {
    spyOn(navigator, 'vibrate').and.throwError('not supported');

    await expectAsync(create(true).tick()).toBeResolved();
  });

  it('gives the feel of a success, also where vibration is not supported', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);
    const haptics = create(true);

    await haptics.success();
    vibrate.and.throwError('not supported');

    expect(vibrate).toHaveBeenCalledTimes(1);
    await expectAsync(haptics.success()).toBeResolved();
  });

  it("turns Ionic's own haptics off while the app's haptic setting is off", () => {
    create(false);

    expect(ionicConfig).toHaveBeenCalledOnceWith('haptics', false);
  });

  it("keeps Ionic's own haptics off while the settings are not read yet", () => {
    create(undefined);

    expect(ionicConfig).toHaveBeenCalledOnceWith('haptics', false);
  });

  it("follows the app's haptic setting when it changes", () => {
    create(false);

    settings.set({ haptic_feedback_active: true } as DeepReadonly<ISettings>);
    TestBed.tick();
    expect(ionicConfig).toHaveBeenCalledWith('haptics', true);

    settings.set({ haptic_feedback_active: false } as DeepReadonly<ISettings>);
    TestBed.tick();
    expect(ionicConfig.calls.mostRecent().args).toEqual(['haptics', false]);
  });

  it('copes with an Ionic that is not set up yet', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: { settings: signal({}) } },
        { provide: IONIC_HAPTICS_CONFIG, useValue: () => undefined },
      ],
    });

    expect(() => {
      TestBed.inject(HapticService);
      TestBed.tick();
    }).not.toThrow();
  });

  it("looks Ionic's config up on the window when asked", () => {
    const config = { set: jasmine.createSpy('set') };
    const win = window as Window & { Ionic?: { config?: unknown } };
    const before = win.Ionic;
    win.Ionic = { config };
    try {
      expect(TestBed.inject(IONIC_HAPTICS_CONFIG)()).toBe(config);
    } finally {
      win.Ionic = before;
    }
  });
});
