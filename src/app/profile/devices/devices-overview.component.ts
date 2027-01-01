import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { StandingComponent } from '../../../components/ui/standing/standing.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import { devicesOverview } from '../../../stores/settings/device-rules';
import { deviceLine } from '../../../stores/settings/known-device-rules';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import {
  DEVICE_KIND_ICON,
  DEVICE_KIND_TITLE,
  DEVICE_PAGE_OF_KIND,
  DEVICE_STATE_WORD,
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
    StandingComponent,
    TranslatePipe,
    RowLinkDirective,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
  ],
})
export class DevicesOverviewComponent {
  private readonly deviceState = inject(DeviceState);
  private readonly text = appText();
  private readonly language = appLanguage();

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

  /** A screen reader hears "Scale, Acaia Lunar, 3F21, 2 scales, connected". */
  protected readonly bluetoothRows = computed(() =>
    this.overview().bluetooth.map((row) => {
      const title = this.text(DEVICE_KIND_TITLE[row.kind]);
      const connection = row.connection;
      const known = connection !== 'none';
      const name = known ? row.name : this.text('DEVICES.STATE.NONE');
      const word = known ? this.text(DEVICE_STATE_WORD[connection]) : '';
      const scales =
        row.count > 1
          ? this.text(pluralKey('DEVICES.SCALES', row.count, this.language()), {
              count: row.count,
            })
          : undefined;
      const said = known
        ? deviceLine(name, row.short, [scales], word).said
        : name;
      return {
        kind: row.kind,
        title,
        icon: DEVICE_KIND_ICON[row.kind],
        isConnected: connection === 'connected',
        name,
        short: row.short,
        word,
        scales,
        said: `${title}, ${said}`,
        page: DEVICE_PAGE_OF_KIND[row.kind],
        link: `${DEVICES_PATH}/${DEVICE_PAGE_OF_KIND[row.kind]}`,
      };
    }),
  );
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );
}
