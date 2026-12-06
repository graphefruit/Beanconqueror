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

/** A place of the bar: `label` is a translation key, `icon` an icon name. */
export interface BarAction {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
}

/**
 * The actions of an opened card in one line of equal places, and "More"
 * last, which opens the other actions of the entry named `name`. Deleting
 * never has a place of its own.
 */
@Component({
  selector: 'app-action-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './action-bar.component.scss',
  template: `
    <div
      class="bar"
      role="group"
      [attr.aria-label]="'ACTION_BAR_LABEL' | translate: { name: name() }"
    >
      <div class="places">
        @for (place of actions(); track place.id) {
          <button type="button" class="place" (click)="action.emit(place.id)">
            <ion-icon [name]="place.icon" aria-hidden="true" />
            <span>{{ place.label | translate }}</span>
          </button>
        }
        <button
          type="button"
          class="place"
          aria-haspopup="menu"
          [attr.aria-expanded]="menuOpen()"
          [attr.aria-label]="'A11Y.OPTIONS_FOR' | translate: { name: name() }"
          (click)="more.emit($event)"
        >
          <ion-icon name="ellipsis-horizontal" aria-hidden="true" />
          <span>{{ 'ACTION_BAR_MORE' | translate }}</span>
        </button>
      </div>
    </div>
  `,
})
export class ActionBarComponent {
  public readonly actions = input.required<readonly BarAction[]>();
  /** The name of the entry, for the name of "…". */
  public readonly name = input.required<string>();
  public readonly menuOpen = input(false);
  /** The id of the action chosen. */
  public readonly action = output<string>();
  /** "More" was chosen; the click, so the menu can take the name of the button. */
  public readonly more = output<MouseEvent>();

  public constructor() {
    addIcons({ ellipsisHorizontal });
  }
}
