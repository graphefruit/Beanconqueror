import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { imageOutline, star } from 'ionicons/icons';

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

/** What the user chose for a photo of a form. */
export type PhotoAction = 'cover' | 'delete';

/**
 * Shows the photos of an entry (`data`), or one photo of a form (`photos` and
 * `index`) with what can be done to it.
 */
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
    IonButton,
    IonIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PhotoPopoverComponent {
  private readonly modalController = inject(ModalController);

  public static COMPONENT_ID = 'photo-popover';

  // Set by UIImage.viewPhotos and UIImage.openPhoto through componentProps.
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
  public readonly photos = input<readonly string[]>();
  public readonly index = input<number>();

  protected readonly attachments = computed(
    () => this.photos() ?? this.data()?.attachments ?? [],
  );
  /** The photo of a form; none while the photos of an entry are shown. */
  protected readonly photo = computed(() => {
    const index = this.index();
    return index === undefined
      ? undefined
      : { path: this.attachments()[index], cover: index === 0 };
  });
  protected readonly heading = computed(() => {
    const index = this.index();
    return index === undefined
      ? { key: 'BACK', params: {} }
      : {
          key: 'PHOTO_OF',
          params: { index: index + 1, count: this.attachments().length },
        };
  });

  constructor() {
    addIcons({ imageOutline, star });
  }

  public dismiss(action?: PhotoAction): void {
    void this.modalController.dismiss(
      action ? { dismissed: true, action } : { dismissed: true },
      undefined,
      PhotoPopoverComponent.COMPONENT_ID,
    );
  }
}
