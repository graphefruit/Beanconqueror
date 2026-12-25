import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BREW_FORM } from '../../brew-session/brew-modes';
import type { BrewPlan, BrewSession } from '../../brew-session/brew-session';
import type { BrewSessions } from '../../brew-session/brew-sessions.service';
import { DeviceState } from '../../stores/devices/device-state';
import { SettingsStore } from '../../stores/settings/settings.store';
import { advance, pendingTimers, useFakeClock } from '../fake-clock';
import { BrewSessions as PlayedBrewSessions } from '../played-brew/brew-sessions.service';

describe('BrewSessions that play a recorded brew', () => {
  useFakeClock();

  let screen: EnvironmentInjector;

  function open(brew_milliseconds: boolean): BrewSession {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SettingsStore,
          useValue: { settings: signal({ brew_milliseconds }) },
        },
      ],
    });
    screen = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    // A screen that is built with one gets the other: both have the same face.
    const sessions: BrewSessions = TestBed.inject(PlayedBrewSessions);
    return runInInjectionContext(screen, () =>
      sessions.open({
        mode: BREW_FORM,
        plan: () => ({ wants: { bloom: false, firstDrip: false } }) as BrewPlan,
      }),
    );
  }

  for (const [setting, ticks] of [
    [false, 1],
    [true, 100],
  ] as const) {
    it(`count as the settings say, with ${ticks} ticks a second`, async () => {
      const session = open(setting);
      let counted = 0;
      session.clock.ticks$.subscribe(() => counted++);

      session.press('start');
      await advance(1000);

      expect(counted).toBe(ticks);
      screen.destroy();
    });
  }

  it('have a scale and a pressure sensor, which the app shows as connected', () => {
    open(false);
    const devices = TestBed.inject(DeviceState);
    expect([
      devices.scale()?.device_name,
      devices.pressureDevice()?.device_name,
    ]).toEqual(['Bookoo Themis', 'Bookoo EM']);

    screen.destroy();
    expect([devices.scale(), devices.pressureDevice()]).toEqual([null, null]);
  });

  it('end with the screen that has opened them', async () => {
    const session = open(false);
    session.press('start');
    await advance(500);

    screen.destroy();

    expect(pendingTimers()).toEqual([]);
  });
});
