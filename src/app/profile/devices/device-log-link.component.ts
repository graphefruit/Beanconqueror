import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { IonItem, IonLabel } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { RowLinkDirective } from '../../../directive/row-link.directive';
import { LOGS_PATH } from '../../../stores/settings/settings-registry';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ProfilePane } from '../profile-pane';

/**
 * The one Bluetooth log, for all devices, is switched on the logs page in
 * Info & help; the device page links there and says whether it is on.
 */
@Component({
  selector: 'app-device-log-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RowLinkDirective, TranslatePipe, IonItem, IonLabel],
  styles: `
    /* A row of Ionic takes no weight from the card it is in, so that says it. */
    ion-label {
      font-weight: var(--device-log-weight, inherit);
    }

    p {
      font-weight: 400;
    }
  `,
  template: `
    <ion-item
      detail="true"
      data-pane-page="logs"
      [rowLink]="pane ? null : logsPath"
      [rowLinkFocus]="logSwitch"
      (click)="pane?.open('logs', logSwitch)"
    >
      <ion-label class="ion-text-wrap">
        {{ 'DEVICES.BLUETOOTH_LOG' | translate }}
        <p class="bq-state">{{ state() | translate }}</p>
      </ion-label>
    </ion-item>
  `,
})
export class DeviceLogLinkComponent {
  private readonly settings = inject(SettingsStore).settings;
  /** Beside the hub on a wide tablet, the logs open there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly logsPath = LOGS_PATH;
  /** The registry id of the switch, the jump target. */
  protected readonly logSwitch = 'logs.bluetooth';
  protected readonly state = computed(() =>
    this.settings().bluetooth_log
      ? 'DEVICES.THIS_DEVICE_LOG_STATE_ON'
      : 'DEVICES.THIS_DEVICE_LOG_STATE_OFF',
  );
}
