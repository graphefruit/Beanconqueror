import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A chip of what narrows a list, e.g. "Archive ×". */
export interface ActiveChip {
  readonly key: string;
  /** Shown: "Archive", "Espresso, Pourover". */
  readonly label: string;
}

/**
 * What narrows a list, under its search (V4 2.1): a chip for each, which
 * removes it, and how many entries show, "4 of 11 methods". Only while the
 * list is narrowed; the page says the count when it changes.
 */
@Component({
  selector: 'app-active-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  styleUrl: './active-chips.component.scss',
  template: `
    @if (chips().length > 0) {
      <div
        class="chips"
        role="group"
        [attr.aria-label]="'LIST_LIMITS' | translate"
      >
        @for (chip of chips(); track chip.key) {
          <button
            type="button"
            class="chip"
            [attr.aria-label]="
              'LIST_LIMIT_REMOVE' | translate: { name: chip.label }
            "
            (click)="removed.emit(chip.key)"
          >
            <span>{{ chip.label }}</span>
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        }
      </div>
    }
    <p class="status">{{ status() }}</p>
  `,
})
export class ActiveChipsComponent {
  public readonly chips = input.required<readonly ActiveChip[]>();
  /** "4 of 11 methods". */
  public readonly status = input.required<string>();
  /** The key of the chip removed. */
  public readonly removed = output<string>();

  public constructor() {
    addIcons({ closeOutline });
  }
}
