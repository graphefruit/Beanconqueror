import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonButton, IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { AroundPipe, SLOT } from '../../../pipes/around';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  activeDeviceLastConnected,
  activeDeviceName,
  deviceConnection,
} from '../../../stores/settings/device-rules';
import { KnownDevicesComponent } from '../../settings/sections/known-devices.component';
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
    IonButton,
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
            @if (battery() !== undefined) {
              <span class="visually-hidden">, </span>
              <span aria-hidden="true"> ·&nbsp;</span>
              <span>{{
                'DEVICES.STATE.BATTERY' | translate: { percent: battery() }
              }}</span>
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
      <!-- What else belongs to the connection, e.g. keeping it in the background. -->
      <ng-content />
    </ion-list>
    <!-- Pills below the card, as on the page of one of two scales (V5 T12). -->
    <div class="bq-btnline device-buttons">
      @if (connection() === 'connected') {
        <ion-button
          class="bq-secondary device-connect"
          fill="outline"
          [id]="settingId()"
          (click)="devices.disconnect(kind())"
        >
          {{ 'DISCONNECT' | translate }}
        </ion-button>
        <ion-button
          class="bq-secondary"
          fill="outline"
          aria-haspopup="dialog"
          (click)="devices.connect(kind())"
        >
          {{ 'BLUETOOTH_SWITCH_DEVICE' | translate }}
        </ion-button>
      } @else {
        <ion-button
          class="bq-secondary device-connect"
          fill="outline"
          aria-haspopup="dialog"
          [id]="settingId()"
          (click)="devices.connect(kind())"
        >
          {{ 'CONNECT' | translate }}
        </ion-button>
      }
    </div>
    <!-- What follows the pills, e.g. the live weight. -->
    <ng-content select="[afterButtons]" />
    <app-known-devices [kind]="kind()" />
  `,
})
export class DeviceConnectionComponent {
  public readonly kind = input.required<KnownDeviceKind>();

  protected readonly slot = SLOT;
  private readonly deviceState = inject(DeviceState);
  private readonly editor = new SettingsEditor();
  protected readonly devices = inject(DeviceCommands);

  protected readonly connection = computed(() =>
    deviceConnection(
      this.editor.settings(),
      this.kind(),
      this.deviceState.connected(this.kind()),
    ),
  );
  /** Scales say it on their own page; the other kinds report none yet. */
  protected readonly battery = computed(() =>
    this.kind() === BluetoothTypes.PRESSURE
      ? this.deviceState.pressureDevice()?.battery()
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
}
