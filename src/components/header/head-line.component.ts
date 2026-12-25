import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

/**
 * The line below the title of a dark head that leads somewhere, e.g. "Filled like today,
 * 07:42 ›": it stands in the place `header-line` of an `app-header`. A tap on the title
 * above it counts as well, so that its target is 44 high.
 */
@Component({
  selector: 'app-head-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './head-line.component.scss',
  template: `<button
    type="button"
    [attr.aria-haspopup]="opens() ? 'dialog' : null"
    (click)="pressed.emit()"
  >
    <span class="text"><ng-content /></span
    ><ion-icon name="chevron-forward-outline" aria-hidden="true" />
  </button>`,
})
export class HeadLineComponent {
  /** It opens a sheet instead of leading away. */
  public readonly opens = input(false, { transform: booleanAttribute });
  public readonly pressed = output<void>();

  public constructor() {
    addIcons({ chevronForwardOutline });
  }
}
