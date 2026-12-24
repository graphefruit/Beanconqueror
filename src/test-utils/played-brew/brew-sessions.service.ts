import { DestroyRef, inject, Service } from '@angular/core';

import type {
  BrewSession,
  BrewSessionOptions,
} from '../../brew-session/brew-session';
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

  /** To be called in an injection context: the session ends with the screen. */
  public open(options: BrewSessionOptions): BrewSession {
    const session = new PlayedSession(options);
    session.pace = this.settings().brew_milliseconds
      ? { tickMs: 10, withMilliseconds: true }
      : { tickMs: 1000, withMilliseconds: false };
    inject(DestroyRef).onDestroy(() => session.dispose());
    return session;
  }
}
