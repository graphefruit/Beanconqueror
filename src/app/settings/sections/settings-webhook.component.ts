import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonNote,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flashOutline } from 'ionicons/icons';

import { CapacitorHttp } from '@capacitor/core';
import { TranslatePipe } from '@ngx-translate/core';

import { buildWebhookHeaders } from '../../../classes/settings/brewByWeightWebhook';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../enums/settings/webhookAuthType';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import {
  isPlainHttpUrl,
  webhookUrlWithScheme,
} from '../../../stores/settings/settings-rules';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-webhook',
  templateUrl: './settings-webhook.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    SelectLabelDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonCheckbox,
    IonItem,
    IonLabel,
    IonInput,
    IonNote,
    IonButton,
    IonIcon,
    IonSelect,
    IonSelectOption,
  ],
})
export class SettingsWebhookComponent {
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly http = CapacitorHttp;

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly webhookAuthTypeEnum = WEBHOOK_AUTH_TYPE_ENUM;
  protected readonly isPlainHttp = computed(() =>
    isPlainHttpUrl(this.settings().brew_by_weight_webhook?.url),
  );

  public constructor() {
    addIcons({ flashOutline });
  }

  protected normalizeUrl(): void {
    const url = webhookUrlWithScheme(
      this.settings().brew_by_weight_webhook?.url,
    );
    if (url !== undefined) {
      void this.editor.change({ brew_by_weight_webhook: { url } });
    }
  }

  protected async testWebhook(): Promise<void> {
    const webhook = this.settings().brew_by_weight_webhook;
    const url = webhook?.url?.trim();
    if (!url) {
      return;
    }
    try {
      await this.http.get({ url, headers: buildWebhookHeaders(webhook) });
      void this.uiToast.showInfoToastBottom(
        'BREW_BY_WEIGHT_WEBHOOK.TEST_SUCCESS',
      );
    } catch {
      void this.uiAlert.showMessage(
        'BREW_BY_WEIGHT_WEBHOOK.TEST_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }
}
