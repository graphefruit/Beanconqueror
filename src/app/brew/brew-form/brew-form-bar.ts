import { computed, inject, Injectable } from '@angular/core';

import { MACHINE_CAPABILITIES } from '../../../brew-session/rules/machine-capabilities';
import { keptView } from '../../../classes/angular/kept-view';
import type { BrewBarMark } from '../../../interfaces/brew/brew-bar';
import { barOf, brewBarClock } from '../../../stores/brews/brew-bar-rules';
import type { FieldOfKind } from '../../../stores/brews/brew-fields';
import { timeIn } from '../../../stores/brews/field-text-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormView } from './brew-form-view';

/** The fields that a key of the bar sets while the brew runs. */
export const MARK_FIELDS = {
  bloom: 'coffee_blooming_time',
  drip: 'coffee_first_drip_time',
} as const satisfies Record<BrewBarMark, FieldOfKind<'time'>>;

/** The bar of the form, which is that of its live view as well. */
@Injectable()
export class BrewFormBar {
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly devices = inject(BrewFormDevices);
  private readonly view = inject(BrewFormView);

  public readonly buttons = keptView(() => {
    const { machine } = this.devices.facts();
    const { startLabel } = this.view.machine();
    const isImported =
      machine?.connected === true &&
      MACHINE_CAPABILITIES[machine.type]?.importOnly === true;
    return barOf(this.session.state(), this.session.offers(), {
      sources: this.session.sources(),
      busy: this.session.busy(),
      canTare: this.devices.canTare(),
      marks: this.marks(),
      importOffered: isImported,
      ...(startLabel && { startLabel }),
      ...(machine && { machine: machine.name }),
    });
  });

  /** "0:24" on "Done". */
  public readonly clock = computed(() =>
    brewBarClock(this.session.clock.seconds()),
  );

  /** What was taken in this brew, or put right; a time taken over from an earlier one is none. */
  private marks(): Partial<Record<BrewBarMark, number>> {
    const { values, from } = this.brew.shown();
    const taken = Object.entries(MARK_FIELDS).filter(([, field]) =>
      ['measured', 'own'].includes(from[field]),
    );
    return Object.fromEntries(
      taken.map(([mark, field]) => [mark, timeIn(field, values).seconds]),
    );
  }
}
