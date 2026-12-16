import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';

/**
 * The roast mask: records a roast of a green bean, which saving turns into
 * a roasted bean, or edits the roast data of a roasted bean.
 */
@Component({
  selector: 'app-roast-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    SaveLineComponent,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <div class="bq-form-title">
          <span role="heading" aria-level="1">{{ title() | translate }}</span>
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content />
    <ion-footer class="ion-no-border">
      <app-save-line />
    </ion-footer>
  `,
})
export class RoastFormComponent {
  private readonly modalController = inject(ModalController);

  public static readonly COMPONENT_ID = 'roast-form';

  /** The green bean to record a roast of. */
  public readonly greenBeanUuid = input('');
  /** The roasted bean whose roast is edited. */
  public readonly beanUuid = input('');

  protected readonly title = computed(() =>
    this.beanUuid() ? 'ROAST_FORM_EDIT' : 'ROAST_FORM_RECORD',
  );

  public constructor() {
    addIcons({ closeOutline });
  }

  protected async close(): Promise<void> {
    await this.modalController.dismiss(undefined, 'closed');
  }
}
