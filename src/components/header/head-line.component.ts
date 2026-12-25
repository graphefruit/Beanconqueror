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
  styles: `
    button {
      position: relative;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: inherit;
      cursor: pointer;
    }

    button::after {
      content: '';
      position: absolute;
      inset: calc(-1 * var(--bq-space-6)) calc(-1.5 * var(--bq-space-1))
        calc(-1.5 * var(--bq-space-1));
    }

    /* Around the line, but clear of the title above it. */
    button:focus-visible {
      outline: none;
    }

    button:focus-visible::before {
      content: '';
      position: absolute;
      inset: calc(-0.25 * var(--bq-space-1)) calc(-1.5 * var(--bq-space-1))
        calc(-1 * var(--bq-space-1));
      border: calc(var(--bq-space-1) / 2) solid var(--bq-focus-ring);
      border-radius: var(--bq-radius-control);
    }

    /* The arrow has its room at the end of the last word, so it never stands in a line
       of its own. */
    .text {
      padding-inline-end: 1.12em;
    }

    ion-icon {
      position: absolute;
      width: 1em;
      height: 1em;
      margin-inline-start: -1em;
      color: inherit;
      transform: translateY(0.14em);
    }
  `,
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
