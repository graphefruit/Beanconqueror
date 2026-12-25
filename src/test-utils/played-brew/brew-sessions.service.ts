import { DestroyRef, inject, Service } from '@angular/core';

import type {
  BrewSession,
  BrewSessionOptions,
} from '../../brew-session/brew-session';
import { DeviceState } from '../../stores/devices/device-state';
import { SettingsStore } from '../../stores/settings/settings.store';
import { PlayedSession } from './played-session';

/**
 * Opens a session that plays a recorded brew, under the name of the service
 * that will open one that runs it. The builds "new-brew" take this file in the
 * place of brew-session/brew-sessions.service.ts until then, so a screen can be
 * looked at in a browser with something to show.
 */
@Service()
export class BrewSessions {
  private readonly settings = inject(SettingsStore).settings;
  private readonly devices = inject(DeviceState);

  /** To be called in an injection context: the session ends with the screen. */
  public open(options: BrewSessionOptions): BrewSession {
    const session = new PlayedSession(options);
    session.pace = this.settings().brew_milliseconds
      ? { tickMs: 10, withMilliseconds: true }
      : { tickMs: 1000, withMilliseconds: false };
    // The app shows them as connected, as it does with real ones.
    session.scale.device_name = 'Bookoo Themis';
    session.sensor.device_name = 'Bookoo EM';
    this.devices.setScale(session.scale);
    this.devices.setPressureDevice(session.sensor);
    inject(DestroyRef).onDestroy(() => {
      session.dispose();
      this.devices.setScale(null);
      this.devices.setPressureDevice(null);
    });
    return session;
  }
}
