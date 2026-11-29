import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  input,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonHeader,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { RoastingMachine } from '../../classes/roasting-machine/roasting-machine';
import { Water } from '../../classes/water/water';
import { AsyncImageComponent } from '../../components/async-image/async-image.component';
import { HeaderDismissButtonComponent } from '../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../components/header/header.component';

@Component({
  selector: 'photo-popover',
  templateUrl: './photo-popover.component.html',
  styleUrls: ['./photo-popover.component.scss'],
  imports: [
    AsyncImageComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonFooter,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PhotoPopoverComponent {
  private readonly modalController = inject(ModalController);

  public static COMPONENT_ID = 'photo-popover';

  // Set by UIImage.viewPhotos through the modal's componentProps.
  public readonly data = input<
    | Bean
    | GreenBean
    | Brew
    | RoastingMachine
    | Water
    | Mill
    | Preparation
    | undefined
  >();
  protected readonly attachments = computed(
    () => this.data()?.attachments ?? [],
  );

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PhotoPopoverComponent.COMPONENT_ID,
    );
  }
}
