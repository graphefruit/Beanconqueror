import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A button of an opened card: `label` is a translation key. */
export interface CardAction {
  readonly id: string;
  readonly label: string;
}

/**
 * The buttons of an opened card (V5 T1): "Edit" and the main action of the
 * entry as outlined words, then the round "…", which opens the sheet "More
 * actions" of the entry named `name`. No lines, no filled button; with large
 * text "Edit" takes a line of its own. Deleting never has a button here.
 */
@Component({
  selector: 'app-card-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './card-actions.component.scss',
  template: `
    <div
      class="actions"
      role="group"
      [attr.aria-label]="'ACTION_BAR_LABEL' | translate: { name: name() }"
    >
      @for (place of actions(); track place.id) {
        <button type="button" class="pill" (click)="action.emit(place.id)">
          {{ place.label | translate }}
        </button>
      }
      <button
        type="button"
        class="more"
        aria-haspopup="dialog"
        [attr.aria-expanded]="menuOpen()"
        [attr.aria-label]="'A11Y.OPTIONS_FOR' | translate: { name: name() }"
        (click)="more.emit()"
      >
        <ion-icon name="ellipsis-horizontal" aria-hidden="true" />
      </button>
    </div>
  `,
})
export class CardActionsComponent {
  public readonly actions = input.required<readonly CardAction[]>();
  /** The name of the entry, for the names of the group and of "…". */
  public readonly name = input.required<string>();
  public readonly menuOpen = input(false);
  /** The id of the action chosen. */
  public readonly action = output<string>();
  /** "…" was chosen. */
  public readonly more = output<void>();

  public constructor() {
    addIcons({ ellipsisHorizontal });
  }
}
