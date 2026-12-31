import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

/**
 * The name of what a brew is made with, and the arrow behind its last word that leads to the
 * others. A line of brass draws itself under one that the last choice has brought along.
 */
@Component({
  selector: 'app-chosen-name',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { '[class.fresh]': 'fresh()', '[class.locked]': 'locked()' },
  template: `
    @for (name of names(); track $index) {
      @if (!$first) {
        <span class="bq-dot"><span class="visually-hidden">,</span>&ngsp;</span>
      }
      <span class="part">
        @if ($last) {
          <span class="last"
            ><bdi>{{ name }}</bdi></span
          >
          <ion-icon
            name="chevron-forward-outline"
            aria-hidden="true"
            [flipRtl]="true"
          />
        } @else {
          <bdi>{{ name }}</bdi>
        }
      </span>
    }
  `,
  styleUrl: './chosen-name.component.scss',
})
export class ChosenNameComponent {
  /** Its name, and what else tells it apart, such as the burrs of a grinder. */
  public readonly names = input.required<readonly string[]>();
  public readonly fresh = input(false, { transform: booleanAttribute });
  /** Nothing can be chosen now, so nothing leads on. */
  public readonly locked = input(false, { transform: booleanAttribute });

  public constructor() {
    addIcons({ chevronForwardOutline });
  }
}
