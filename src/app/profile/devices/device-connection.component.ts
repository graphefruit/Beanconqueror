import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { appText } from '../../../services/i18n/app-language';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  activeDeviceName,
  deviceConnection,
} from '../../../stores/settings/device-rules';
import { activeId, shortId } from '../../../stores/settings/known-device-rules';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { KnownDevicesComponent } from '../../settings/sections/known-devices.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { DeviceHeadComponent, DeviceKey } from './device-head.component';
import {
  DEVICE_KIND_ICON,
  DEVICE_SETTING_ID,
  DEVICE_STATE_WORD,
  deviceDetails,
} from './devices';

/**
 * The connection of a device kind on its page: the head with the device in
 * use, connecting, disconnecting and switching it, the rows the page adds to
 * the card of the connection (only once a device is set up), and the known
 * devices of the kind. Only a connected device can be disconnected; a saved
 * one is forgotten in the list of known devices.
 */
@Component({
  selector: 'app-device-connection',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [
    DeviceHeadComponent,
    SectionCardComponent,
    TranslatePipe,
    KnownDevicesComponent,
    IonList,
  ],
  template: `
    @let now = head();
    <app-device-head
      [name]="now.name"
      [details]="now.details"
      [state]="now.state"
      [word]="now.word"
      [icon]="icon()"
      [controlId]="settingId()"
      [first]="now.first"
      [second]="now.second"
      (firstPressed)="press()"
      (secondPressed)="devices.connect(kind())"
    />
    @if (now.state !== 'none') {
      <app-section-card
        icon="bluetooth-outline"
        [heading]="'DEVICES.SECTION.CONNECTION' | translate"
      >
        <ion-list class="bq-rows" inset>
          <!-- What belongs to the connection, e.g. keeping it in the background. -->
          <ng-content />
        </ion-list>
      </app-section-card>
    }
    <!-- What follows the card, e.g. the live weight. -->
    <ng-content select="[afterButtons]" />
    <app-known-devices [kind]="kind()" [quiet]="true" />
  `,
})
export class DeviceConnectionComponent {
  public readonly kind = input.required<KnownDeviceKind>();

  private readonly text = appText();
  private readonly deviceState = inject(DeviceState);
  private readonly editor = new SettingsEditor();
  protected readonly devices = inject(DeviceCommands);

  protected readonly icon = computed(() => DEVICE_KIND_ICON[this.kind()]);
  protected readonly head = computed(() => {
    const kind = this.kind();
    const settings = this.editor.settings();
    const state = deviceConnection(
      settings,
      kind,
      this.deviceState.connected(kind),
    );
    const connected = state === 'connected';
    const first: DeviceKey = connected
      ? { label: this.text('DISCONNECT') }
      : {
          label: this.text('CONNECT'),
          isMain: state === 'none',
          opensDialog: true,
        };
    if (state === 'none') {
      const name = this.text('DEVICES.STATE.NONE');
      return { state, name, details: [], word: '', first, second: '' };
    }
    return {
      state,
      name: activeDeviceName(settings, kind),
      details: deviceDetails(
        this.text,
        shortId(activeId(settings, kind)),
        this.battery(),
      ),
      word: this.text(DEVICE_STATE_WORD[state]),
      first,
      // Not connected, "Connect" opens the same search.
      second: connected ? this.text('BLUETOOTH_SWITCH_DEVICE') : '',
    };
  });
  /** Scales say it on their own page; the other kinds report none yet. */
  private readonly battery = computed(() =>
    this.kind() === BluetoothTypes.PRESSURE
      ? this.deviceState.pressureDevice()?.battery()
      : undefined,
  );
  /** A search hit for the device lands on its first action. */
  protected readonly settingId = computed(() => DEVICE_SETTING_ID[this.kind()]);

  protected press(): void {
    void (this.head().state === 'connected'
      ? this.devices.disconnect(this.kind())
      : this.devices.connect(this.kind()));
  }
}
