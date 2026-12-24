import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import type { BrewFlow } from '../../../classes/brew/brewFlow';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import type { IBean } from '../../../interfaces/bean/iBean';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { IPreparation } from '../../../interfaces/preparation/iPreparation';

/**
 * A new brew. Its id and the names of its inputs are those the app opens the form of a
 * new brew with, however that is built (UIBrewHelper).
 */
@Component({
  selector: 'app-brew-new',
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
      <app-header singleLine [title]="'ADD_BREW' | translate">
        <app-header-dismiss-button header-slot="start" (dismissed)="close()" />
      </app-header>
    </ion-header>
    <ion-content />
  `,
})
export class BrewNewPage {
  public static readonly COMPONENT_ID = 'brew-add';

  /** The brew to repeat. */
  public readonly brew_template = input<IBrew>();
  /** The curve that a link brings, to compare the brew with. */
  public readonly brew_flow_preset = input<BrewFlow>();
  /** The bean that the brew was begun at. */
  public readonly bean_preset = input<IBean>();
  /** The method that the brew was begun at. */
  public readonly loadSpecificLastPreparation = input<IPreparation>();

  private readonly modalController = inject(ModalController);

  protected close(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      BrewNewPage.COMPONENT_ID,
    );
  }
}
