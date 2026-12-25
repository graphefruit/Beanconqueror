import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, removeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HoldRepeatDirective } from '../../../../components/ui/hold-repeat/hold-repeat.directive';
import type { GrindStep } from '../../../../stores/brews/grind-step-rules';

interface StepKey {
  readonly by: GrindStep;
  readonly icon: string;
  /** The key of the word below its circle. */
  readonly word: string;
  /** The key of its name while it leads somewhere. */
  readonly name: string;
  readonly leadsTo: string | undefined;
}

/**
 * Finer and coarser, for the thumb: a step for each tap, and one after the other while a key is
 * held down. Each says where it leads. At the end of the scale it stays where it is and does
 * nothing, so neither the other one nor the focus moves.
 */
@Component({
  selector: 'app-step-buttons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HoldRepeatDirective, IonIcon, TranslatePipe],
  template: `
    @for (key of keys(); track key.by) {
      <button
        type="button"
        [attr.aria-label]="
          key.leadsTo ? (key.name | translate: { grind: key.leadsTo }) : null
        "
        [attr.aria-disabled]="!key.leadsTo"
        (appHoldRepeat)="step(key)"
      >
        <span class="ring"
          ><ion-icon [name]="key.icon" aria-hidden="true"
        /></span>
        <span class="word">{{ key.word | translate }}</span>
      </button>
    }
  `,
  styleUrl: './step-buttons.component.scss',
})
export class StepButtonsComponent {
  /** What a step leads to, as it is said; left out where there is none. */
  public readonly finer = input<string>();
  public readonly coarser = input<string>();
  public readonly stepped = output<GrindStep>();

  protected readonly keys = computed<readonly StepKey[]>(() => [
    {
      by: -1,
      icon: 'remove-outline',
      word: 'BREW_GRIND.FINER',
      name: 'BREW_GRIND.FINER_TO',
      leadsTo: this.finer(),
    },
    {
      by: 1,
      icon: 'add-outline',
      word: 'BREW_GRIND.COARSER',
      name: 'BREW_GRIND.COARSER_TO',
      leadsTo: this.coarser(),
    },
  ]);

  public constructor() {
    addIcons({ addOutline, removeOutline });
  }

  protected step({ by, leadsTo }: StepKey): void {
    if (leadsTo) {
      this.stepped.emit(by);
    }
  }
}
