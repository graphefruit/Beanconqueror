import { ChangeDetectionStrategy, Component, output } from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, optionsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import type { Told } from '../told';

/** The quiet last line of the form, which leads to the fields that its method can have. */
@Component({
  selector: 'app-adjust-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    <button
      type="button"
      aria-haspopup="dialog"
      (click)="told.emit({ do: 'open', sheet: 'fields' })"
    >
      <ion-icon class="sign" name="options-outline" aria-hidden="true" />
      <span
        ><span
          class="text"
          [textContent]="'BREW_FORM.ADJUST_FIELDS' | translate"
        ></span
        ><ion-icon
          class="arrow"
          name="chevron-forward-outline"
          aria-hidden="true"
      /></span>
    </button>
  `,
  styles: `
    :host {
      display: block;
    }

    button {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--bq-space-2);
      min-height: var(--bq-touch-target);
      margin-inline: auto;
      padding: var(--bq-space-1) calc(var(--bq-space-1) * 3.5);
      border: 0;
      border-radius: var(--bq-radius-pill);
      background: none;
      color: var(--bq-text-secondary);
      font: inherit;
      font-size: var(--bq-type-group);
      font-weight: 600;
      text-align: start;
      cursor: pointer;
    }

    button:active {
      background: var(--bq-surface-card);
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
    }

    .sign {
      flex: none;
      width: calc(var(--bq-space-1) * 5);
      height: calc(var(--bq-space-1) * 5);
    }

    /* The arrow has its room at the end of the last word, so it never stands in a line of its
       own. */
    .text {
      padding-inline-end: 1.12em;
    }

    .arrow {
      position: absolute;
      width: 1em;
      height: 1em;
      margin-inline-start: -1em;
      transform: translateY(0.14em);
    }
  `,
})
export class AdjustLineComponent {
  public readonly told = output<Told>();

  public constructor() {
    addIcons({ chevronForwardOutline, optionsOutline });
  }
}
