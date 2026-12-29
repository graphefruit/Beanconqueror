import { effect, Service, untracked } from '@angular/core';

import type { BrewSession, BrewSessionOptions } from './brew-session';
import { isLookedFor } from './rules/machine-capabilities';
import { runBrew } from './run-brew';

/**
 * Opens a session for a screen: `inject(BrewSessions).open({ … })` as a field, so in an
 * injection context. The devices get ready by themselves as soon as the first search for the machine
 * is over, and the session ends with the screen.
 */
@Service()
export class BrewSessions {
  public open(options: BrewSessionOptions): BrewSession {
    const run = runBrew(options, () => run.leave());
    let isOpen = false;
    effect(() => {
      if (!isOpen && !isLookedFor(options.machine?.connection())) {
        isOpen = true;
        untracked(() => void run.open());
      }
    });
    return run;
  }
}
