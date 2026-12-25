import { computed, inject, Injectable } from '@angular/core';

import { MACHINE_CAPABILITIES } from '../../../brew-session/rules/machine-capabilities';
import { keptView } from '../../../classes/angular/kept-view';
import type {
  BrewBarButtons,
  BrewBarMark,
} from '../../../interfaces/brew/brew-bar';
import { barOf, brewBarClock } from '../../../stores/brews/brew-bar-rules';
import type { FieldOfKind } from '../../../stores/brews/brew-fields';
import { AutomaticSave } from './automatic-save';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormSave } from './brew-form-save';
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
  private readonly countdown = inject(AutomaticSave);
  private readonly saving = inject(BrewFormSave);

  /** While the brew is stored they stay as they were at the tap. */
  public readonly buttons = keptView(
    () => this.offered(),
    () => this.saving.isSaving(),
  );

  /** "0:24" on "Done". */
  public readonly clock = computed(() =>
    brewBarClock(this.session.clock.seconds()),
  );

  private offered(): BrewBarButtons {
    const { machine } = this.devices.facts();
    const { startLabel } = this.view.machine();
    const { bloom, firstDrip } = this.brew.moments();
    const isImported =
      machine?.connected === true &&
      MACHINE_CAPABILITIES[machine.type]?.importOnly === true;
    return barOf(this.session.state(), this.session.offers(), {
      sources: this.session.sources(),
      busy: this.session.busy(),
      canTare: this.devices.canTare(),
      marks: {
        ...(bloom && { bloom: bloom.seconds }),
        ...(firstDrip && { drip: firstDrip.seconds }),
      },
      importOffered: isImported,
      savesItself: this.countdown.secondsLeft() !== undefined,
      ...(startLabel && { startLabel }),
      ...(machine && { machine: machine.name }),
    });
  }
}
