import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import type { IBrew } from '../../../interfaces/brew/iBrew';

/** A stored brew that is edited; id and input as with BrewNewPage. */
@Component({
  selector: 'app-brew-stored',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonContent,
    IonHeader,
    TranslatePipe,
  ],
  template: `
    <ion-header>
      <app-header singleLine [title]="'EDIT_BREW' | translate">
        <app-header-dismiss-button header-slot="start" (dismissed)="close()" />
      </app-header>
    </ion-header>
    <ion-content />
  `,
})
export class BrewStoredPage {
  public static readonly COMPONENT_ID = 'brew-edit';

  public readonly brew = input<IBrew>();

  private readonly modalController = inject(ModalController);

  protected close(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      BrewStoredPage.COMPONENT_ID,
    );
  }
}
