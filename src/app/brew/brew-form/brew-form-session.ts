import { inject, InjectionToken } from '@angular/core';

import type { BrewSession } from '../../../brew-session/brew-session';
import { BrewSessions } from '../../../brew-session/brew-sessions.service';
import { MachineConnections } from '../../../brew-session/machine-connections.service';
import { BrewFeedback } from '../../../components/brews/brew-feedback';
import { FlowSeriesBuffer } from '../../../components/brews/graph/flow-series-buffer';
import { leaveField } from '../../../services/a11y/leave-field';
import { BrewEntryState } from './brew-entry-state';
import { BREW_FORM_MODE } from './brew-form-mode';
import { MACHINE_OF_BREW, type MachineOfBrew } from './form-machine';

/** Of the brew in a form: open for as long as its page, and followed by BrewEntryState. */
export const BREW_SESSION = new InjectionToken<BrewSession>(
  'session of the brew in a form',
);

/** Of the form that asks for it: the machine is let go as its page ends. */
export function connectedMachine(): MachineOfBrew {
  const { methodToBrew } = inject(BrewEntryState);
  return inject(MachineConnections).of(methodToBrew);
}

export function openedSession(): BrewSession {
  const brew = inject(BrewEntryState);
  const machine = inject(MACHINE_OF_BREW);
  const mode = inject(BREW_FORM_MODE).session;
  const session = inject(BrewSessions).open({
    mode,
    chart: inject(FlowSeriesBuffer),
    plan: () => brew.plan(),
    machine,
  });
  inject(BrewFeedback).follow(session, mode);
  // Also a field of a sheet that lies over the form.
  brew.follow(session, machine, () => leaveField(document.body));
  return session;
}
