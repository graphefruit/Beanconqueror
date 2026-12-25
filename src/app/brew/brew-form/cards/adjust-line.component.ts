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
  styleUrl: './adjust-line.component.scss',
})
export class AdjustLineComponent {
  public readonly told = output<Told>();

  public constructor() {
    addIcons({ chevronForwardOutline, optionsOutline });
  }
}
