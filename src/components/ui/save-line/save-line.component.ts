import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * "Save" across the width of a form's footer. It stays off while `busy`, so a
 * second tap cannot store the same entry twice.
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
      >{{ 'SAVE' | translate }}</ion-button
    >
  `,
})
export class SaveLineComponent {
  public readonly busy = input(false);
  public readonly save = output();
}
