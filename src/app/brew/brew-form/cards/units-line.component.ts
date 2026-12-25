import { ChangeDetectionStrategy, Component, output } from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import type { Told } from '../told';

/** The last line of a card with results: the units of the amounts, and their calculator. */
@Component({
  selector: 'app-units-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    <button
      type="button"
      aria-haspopup="dialog"
      (click)="told.emit({ do: 'open', sheet: 'amounts' })"
    >
      <span class="text" [textContent]="'BREW_AMOUNT.UNITS' | translate"></span
      ><ion-icon
        class="arrow"
        name="chevron-forward-outline"
        aria-hidden="true"
      />
    </button>
  `,
  styleUrl: './units-line.component.scss',
})
export class UnitsLineComponent {
  public readonly told = output<Told>();

  constructor() {
    addIcons({ chevronForwardOutline });
  }
}
