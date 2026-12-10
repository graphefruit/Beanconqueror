import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonItem, IonLabel } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { RowLinkDirective } from '../../../directive/row-link.directive';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { LOGS_PATH } from '../../../stores/settings/settings-registry';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ProfilePane } from '../profile-pane';
import { DEVICE_LOG_OF_KIND } from './devices';

/**
 * The log of a device is switched on the logs page in Info & help, with the
 * other three; the device page links there and says whether it is on.
 */
@Component({
  selector: 'app-device-log-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RowLinkDirective, TranslatePipe, IonItem, IonLabel],
  template: `
    <ion-item
      detail="true"
      data-pane-page="logs"
      [rowLink]="pane ? null : logsPath"
      [rowLinkFocus]="log().id"
      (click)="pane?.open('logs', log().id)"
    >
      <ion-label class="ion-text-wrap">
        {{ 'DEVICES.THIS_DEVICE_LOG' | translate }}
        <p class="bq-state">{{ state() | translate }}</p>
      </ion-label>
    </ion-item>
  `,
})
export class DeviceLogLinkComponent {
  public readonly kind = input.required<KnownDeviceKind>();

  private readonly settings = inject(SettingsStore).settings;
  /** Beside the hub on a wide tablet, the logs open there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly logsPath = LOGS_PATH;
  protected readonly log = computed(() => DEVICE_LOG_OF_KIND[this.kind()]);
  protected readonly state = computed(() =>
    this.settings()[this.log().field]
      ? 'DEVICES.THIS_DEVICE_LOG_STATE_ON'
      : 'DEVICES.THIS_DEVICE_LOG_STATE_OFF',
  );
}
