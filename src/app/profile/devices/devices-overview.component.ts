import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { thermometerOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { devicesOverview } from '../../../stores/settings/device-rules';
import { deviceLine } from '../../../stores/settings/known-device-rules';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import {
  DEVICE_KIND_ICON,
  DEVICE_KIND_TITLE,
  DEVICE_PAGE_OF_KIND,
  DEVICES_PATH,
  liveGraphStateKey,
  MACHINE_TYPE_KEYS,
} from './devices';

/**
 * The devices group (K5 section 4): the Bluetooth devices by kind, the
 * machines of the methods and what holds for all devices. The content of
 * the group page; a device row opens its page below DEVICES_PATH.
 */
@Component({
  selector: 'app-devices-overview',
  templateUrl: './devices-overview.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionTitleComponent,
    PluralKeyPipe,
    TranslatePipe,
    RowLinkDirective,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonIcon,
    ThumbComponent,
  ],
})
export class DevicesOverviewComponent {
  private readonly deviceState = inject(DeviceState);
  private readonly preparations = inject(PreparationStore).entries;
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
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
    devicesOverview(this.settings(), this.preparations(), (kind) =>
      this.deviceState.connectedId(kind),
    ),
  );

  protected readonly bluetoothRows = computed(() =>
    this.overview().bluetooth.map((row) => ({
      ...row,
      title: DEVICE_KIND_TITLE[row.kind],
      icon: DEVICE_KIND_ICON[row.kind],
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
  protected readonly machineRows = computed(() =>
    this.overview().machines.map((machine) => ({
      ...machine,
      typeKey: MACHINE_TYPE_KEYS[machine.type],
      connectionKey: machine.bluetooth
        ? 'DEVICES.MACHINE_BLUETOOTH'
        : 'DEVICES.MACHINE_NETWORK',
    })),
  );
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );

  public constructor() {
    addIcons({ thermometerOutline });
  }

  /** A machine is connected on its method, in the dialog of the method. */
  public async openMachine(uuid: string): Promise<void> {
    const preparation = this.preparations().find(
      (entry) => entry.config.uuid === uuid,
    );
    if (preparation) {
      await this.uiPreparationHelper.connectDevice(preparation);
    }
  }
}
