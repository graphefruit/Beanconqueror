import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { IonItem, IonLabel, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import { devicesOverview } from '../../../stores/settings/device-rules';
import { deviceLine } from '../../../stores/settings/known-device-rules';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import {
  DEVICE_KIND_TITLE,
  DEVICE_PAGE_OF_KIND,
  DEVICES_PATH,
  liveGraphStateKey,
} from './devices';

/**
 * The devices group: the Bluetooth devices by kind and what holds for all
 * devices. A machine is connected on its method, so it is not listed here.
 * The content of the group page; a device row opens its page below
 * DEVICES_PATH.
 */
@Component({
  selector: 'app-devices-overview',
  templateUrl: './devices-overview.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ControlDescriptionDirective,
    SectionCardComponent,
    PluralKeyPipe,
    TranslatePipe,
    RowLinkDirective,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
  ],
})
export class DevicesOverviewComponent {
  private readonly deviceState = inject(DeviceState);
  private readonly translate = inject(TranslateService);

  /** Beside the hub on a wide tablet, a row opens its page there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  // Turns the Bluetooth log on and off with the switch.
  protected readonly devices = inject(DeviceCommands);
  protected readonly knownLink = `${DEVICES_PATH}/bekannte-geraete`;
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;

  private readonly overview = computed(() =>
    devicesOverview(this.settings(), (kind) =>
      this.deviceState.connectedId(kind),
    ),
  );

  protected readonly bluetoothRows = computed(() =>
    this.overview().bluetooth.map((row) => ({
      ...row,
      title: DEVICE_KIND_TITLE[row.kind],
      ...(row.connection === 'none'
        ? {
            line: this.translate.instant('DEVICES.STATE.NONE') as string,
            lead: '',
            word: '',
          }
        : deviceLine(
            row.name,
            row.short,
            [],
            this.translate.instant(
              row.connection === 'connected'
                ? 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED'
                : 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED',
            ) as string,
          )),
      page: DEVICE_PAGE_OF_KIND[row.kind],
      link: `${DEVICES_PATH}/${DEVICE_PAGE_OF_KIND[row.kind]}`,
    })),
  );
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );
}
