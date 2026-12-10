import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { AroundPipe, SLOT } from '../../../pipes/around';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  activeDeviceLastConnected,
  activeDeviceName,
  deviceConnection,
} from '../../../stores/settings/device-rules';
import { KnownDevicesComponent } from '../../settings/sections/known-devices.component';
import { SettingsDevices } from '../../settings/settings-devices';
import { SettingsEditor } from '../../settings/settings-editor';
import { DEVICE_SETTING_ID } from './devices';

/** The state line of a device, also used by the overview. */
export const DEVICE_STATE_KEY = {
  connected: 'DEVICES.STATE.CONNECTED',
  saved: 'DEVICES.STATE.SAVED',
  none: 'DEVICES.STATE.NONE',
} as const;

/**
 * The connection of a device kind on its page: the state as text with a dot
 * (connected) or ring (saved) and when a saved one last connected, connecting
 * and disconnecting, the rows the page adds to the card, and the known
 * devices of the kind. Only a connected device can be disconnected; a saved
 * one is forgotten in the list of known devices.
 */
@Component({
  selector: 'app-device-connection',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [
    TranslatePipe,
    AroundPipe,
    FormatDatePipe,
    KnownDevicesComponent,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
  ],
  template: `
    <ion-list class="bq-rows" inset>
      <ion-item>
        <ion-label class="ion-text-wrap">
          <p class="bq-status">
            @if (connection() !== 'none') {
              <span
                class="state-dot"
                [class.connected]="connection() === 'connected'"
                aria-hidden="true"
              ></span>
            }
            @let state = stateKey() | translate: { name: slot } | around;
            <!-- In spans: no space beside the name that the text lacks. -->
            <span>{{ state[0] }}</span>
            @if (name()) {
              <span class="bq-oneline" [title]="name()">{{ name() }}</span>
            }
            <span>{{ state[1] }}</span>
            @let percent = battery();
            @if (percent !== undefined) {
              <span>
                <span aria-hidden="true">·</span>
                {{ 'DEVICES.STATE.BATTERY' | translate: { percent } }}</span
              >
            }
          </p>
          @if (connection() === 'saved' && lastConnected() > 0) {
            <p class="bq-state">
              {{
                'BLUETOOTH_DEVICE_CHOOSER.LAST_CONNECTED'
                  | translate
                    : {
                        date: lastConnected() | formatDate: [dateFormat()],
                      }
              }}
            </p>
          }
        </ion-label>
      </ion-item>
      @if (connection() === 'connected') {
        <ion-item
          button
          detail="false"
          [id]="settingId()"
          (click)="devices.disconnect(kind())"
        >
          <ion-label>{{ 'DISCONNECT' | translate }}</ion-label>
          <ion-icon
            slot="end"
            name="beanconqueror-bluetooth-off"
            aria-hidden="true"
          />
        </ion-item>
        <ion-item
          button
          detail="false"
          aria-haspopup="dialog"
          (click)="devices.connect(kind())"
        >
          <ion-label>{{ 'BLUETOOTH_SWITCH_DEVICE' | translate }}</ion-label>
          <ion-icon slot="end" name="bluetooth-outline" aria-hidden="true" />
        </ion-item>
      } @else {
        <ion-item
          button
          detail="false"
          aria-haspopup="dialog"
          [id]="settingId()"
          (click)="devices.connect(kind())"
        >
          <ion-label>{{ 'CONNECT' | translate }}</ion-label>
          <ion-icon slot="end" name="bluetooth-outline" aria-hidden="true" />
        </ion-item>
      }
      <!-- What else belongs to the connection, e.g. keeping it in the background. -->
      <ng-content />
    </ion-list>
    <app-known-devices [kind]="kind()" />
  `,
})
export class DeviceConnectionComponent {
  public readonly kind = input.required<KnownDeviceKind>();

  protected readonly slot = SLOT;
  private readonly deviceState = inject(DeviceState);
  private readonly editor = new SettingsEditor();
  protected readonly devices = new SettingsDevices(this.editor);

  protected readonly connection = computed(() =>
    deviceConnection(
      this.editor.settings(),
      this.kind(),
      this.deviceState.connected(this.kind()),
    ),
  );
  /** The battery of a connected scale, once it has reported one. */
  protected readonly battery = computed(() =>
    this.kind() === BluetoothTypes.SCALE && this.connection() === 'connected'
      ? this.deviceState.scale()?.battery()
      : undefined,
  );
  protected readonly name = computed(() =>
    activeDeviceName(this.editor.settings(), this.kind()),
  );
  protected readonly lastConnected = computed(() =>
    activeDeviceLastConnected(this.editor.settings(), this.kind()),
  );
  protected readonly dateFormat = computed(
    () => this.editor.settings().date_format,
  );
  protected readonly stateKey = computed(
    () => DEVICE_STATE_KEY[this.connection()],
  );
  /** A search hit for the device lands on its first action. */
  protected readonly settingId = computed(() => DEVICE_SETTING_ID[this.kind()]);

  public constructor() {
    addIcons({ bluetoothOutline });
  }
}
