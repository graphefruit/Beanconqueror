import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * "Save", or the main action of a detail (`label`), across the width of a
 * footer. It stays off while `busy`, so a second tap cannot store the same
 * entry twice.
 */
@Component({
  selector: 'app-save-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonButton],
  styles: `
    :host {
      display: flex;
      align-items: center;
      padding: var(--bq-space-2) var(--bq-space-3);
    }

    ion-button {
      flex: 1;
    }
  `,
  template: `
    <ion-button
      class="bq-primary"
      color="accent"
      [disabled]="busy()"
      (click)="save.emit()"
      >{{ label() | translate }}</ion-button
    >
  `,
})
export class SaveLineComponent {
  public readonly busy = input(false);
  /** The key of its text. */
  public readonly label = input('SAVE');
  public readonly save = output();
}
