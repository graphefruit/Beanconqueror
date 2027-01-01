import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonButton, IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  activeDeviceName,
  deviceConnection,
} from '../../../stores/settings/device-rules';
import {
  activeId,
  deviceLine,
  shortId,
} from '../../../stores/settings/known-device-rules';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { KnownDevicesComponent } from '../../settings/sections/known-devices.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { DEVICE_SETTING_ID } from './devices';

/**
 * The connection of a device kind on its page: a status card with the name
 * of the device in use and below it the end of its id and whether it is
 * connected, the rows the page adds to the card (only once a device is set
 * up), connecting and disconnecting, and the known devices of the kind.
 * Only a connected device can be disconnected; a saved one is forgotten in
 * the list of known devices.
 */
@Component({
  selector: 'app-device-connection',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [
    SectionCardComponent,
    TranslatePipe,
    KnownDevicesComponent,
    IonList,
    IonItem,
    IonLabel,
    IonButton,
  ],
  template: `
    <app-section-card
      icon="bluetooth-outline"
      [heading]="'DEVICES.SECTION.CONNECTION' | translate"
    >
      <ion-list class="bq-rows" inset>
        @if (status(); as status) {
          <ion-item>
            <ion-label class="ion-text-wrap">
              <span class="visually-hidden">{{ status.said }}</span>
              <!-- One line, ending in "…"; the name is whole in the title and as said. -->
              <span
                class="device-name status-name bq-oneline"
                aria-hidden="true"
                [title]="status.name"
                >{{ status.name }}</span
              >
              <p class="bq-state bq-state--value" aria-hidden="true">
                {{ status.lead
                }}<span class="bq-state-word">{{ status.word }}</span>
              </p>
            </ion-label>
          </ion-item>
          <!-- What else belongs to the connection, e.g. keeping it in the background. -->
          <ng-content />
        } @else {
          <ion-item>
            <ion-label class="ion-text-wrap">{{
              'DEVICES.STATE.NONE' | translate
            }}</ion-label>
          </ion-item>
        }
      </ion-list>
      <div class="bq-btnline device-buttons">
        @if (connection() === 'connected') {
          <button
            type="button"
            class="device-pill device-connect bq-outline-pill bq-outline-pill-key"
            [id]="settingId()"
            (click)="devices.disconnect(kind())"
          >
            {{ 'DISCONNECT' | translate }}
          </button>
          <button
            type="button"
            class="device-pill bq-outline-pill bq-outline-pill-key"
            aria-haspopup="dialog"
            (click)="devices.connect(kind())"
          >
            {{ 'BLUETOOTH_SWITCH_DEVICE' | translate }}
          </button>
        } @else if (connection() === 'saved') {
          <button
            type="button"
            class="device-pill device-connect bq-outline-pill bq-outline-pill-key"
            aria-haspopup="dialog"
            [id]="settingId()"
            (click)="devices.connect(kind())"
          >
            {{ 'CONNECT' | translate }}
          </button>
        } @else {
          <!-- Nothing set up yet: connecting is the one thing to do here. -->
          <ion-button
            class="bq-primary device-connect"
            color="accent"
            aria-haspopup="dialog"
            [id]="settingId()"
            (click)="devices.connect(kind())"
          >
            {{ 'CONNECT' | translate }}
          </ion-button>
        }
      </div>
    </app-section-card>
    <!-- What follows the card, e.g. the live weight. -->
    <ng-content select="[afterButtons]" />
    <app-known-devices [kind]="kind()" [quiet]="true" />
  `,
})
export class DeviceConnectionComponent {
  public readonly kind = input.required<KnownDeviceKind>();

  private readonly translate = inject(TranslateService);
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
  /** The card of the device in use; undefined while none is set up. */
  protected readonly status = computed(() => {
    const connection = this.connection();
    if (connection === 'none') {
      return undefined;
    }
    const settings = this.editor.settings();
    const name = activeDeviceName(settings, this.kind());
    const word = this.translate.instant(
      connection === 'connected'
        ? 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED'
        : 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED',
    ) as string;
    const battery = this.battery();
    const charge =
      battery === undefined
        ? undefined
        : (this.translate.instant('DEVICES.STATE.BATTERY', {
            percent: battery,
          }) as string);
    return {
      name,
      ...deviceLine(
        name,
        shortId(activeId(settings, this.kind())),
        [charge],
        word,
      ),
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
}
