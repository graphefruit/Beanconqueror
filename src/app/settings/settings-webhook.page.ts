import { ChangeDetectionStrategy, Component } from '@angular/core';

import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SETTINGS_PATH } from '../../stores/settings/settings-registry';
import { focusOnEnter } from './group/focus-on-enter';
import { saveInputOnPause } from './group/save-input-on-pause';
import { SettingsWebhookComponent } from './sections/settings-webhook.component';

/**
 * The brew by weight webhook (V5 T7 point 8), below Privacy & connections.
 * With `?focus=<setting id>` that control takes focus once the page is in.
 */
@Component({
  selector: 'app-settings-webhook-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    SettingsWebhookComponent,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-back-button
            icon="chevron-back-outline"
            [defaultHref]="backHref"
            [attr.aria-label]="'BACK' | translate"
          />
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'PAGE_SETTINGS_BREW_BY_WEIGHT_WEBHOOK_SECTION' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <app-settings-webhook />
    </ion-content>
  `,
})
export class SettingsWebhookPageComponent {
  protected readonly backHref = `${SETTINGS_PATH}/datenschutz`;

  private readonly focusTarget = focusOnEnter();

  public constructor() {
    addIcons({ chevronBackOutline });
    saveInputOnPause();
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }
}

export default SettingsWebhookPageComponent;
