import type { Provider } from '@angular/core';

import type { BrewSessionOptions } from '../brew-session/brew-session';
import { BrewSessions } from '../brew-session/brew-sessions.service';
import type { StandInSession } from './stand-in-session';

/** Gives a stand-in to the screen that opens a brew session. */
export function provideStandIn(session: StandInSession): Provider {
  const open = (options: BrewSessionOptions) => {
    session.options = options;
    return session;
  };
  return { provide: BrewSessions, useValue: { open } };
}
