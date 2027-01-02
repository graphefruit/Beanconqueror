import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { bluetoothOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DEVICE_KINDS } from '../../../stores/settings/device-rules';
import { knownOfKind } from '../../../stores/settings/known-device-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { KnownDevicesComponent } from '../../settings/sections/known-devices.component';
import { DEVICE_KIND_ICON, DEVICE_KIND_TITLE } from './devices';

/**
 * The known devices of every kind on one page: the list of each kind as on
 * its device page, headed by the kind; a kind without devices shows
 * nothing. With none at all it says that the list stays on this phone and
 * offers to connect a scale.
 */
@Component({
  selector: 'app-known-devices-all',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [TranslatePipe, KnownDevicesComponent, EmptyStateComponent],
  template: `
    @if (empty()) {
      <!-- No heading of its own beside the page title; its button takes focus when the last known device was forgotten. -->
      <app-empty-state
        class="known-empty"
        unheaded
        icon="bluetooth-outline"
        [text]="'DEVICES.KNOWN_EMPTY' | translate"
        [hint]="'DEVICES.KNOWN_NOTE' | translate"
        [action]="'CONNECT_SCALE' | translate"
        (acted)="connectScale()"
      />
    }
    @for (kind of kinds; track kind) {
      <app-known-devices
        [kind]="kind"
        [heading]="titles[kind]"
        [icon]="icons[kind]"
      />
    }
  `,
})
export class KnownDevicesAllComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly devices = inject(DeviceCommands);

  protected readonly kinds = DEVICE_KINDS;
  protected readonly titles = DEVICE_KIND_TITLE;
  protected readonly icons = DEVICE_KIND_ICON;
  protected readonly empty = computed(() => {
    const settings = this.settings();
    return DEVICE_KINDS.every(
      (kind) =>
        knownOfKind(settings.known_bluetooth_devices ?? [], kind, settings)
          .length === 0,
    );
  });

  public constructor() {
    addIcons({ bluetoothOutline });
  }

  /** The first search, as "Connect" on the scale page. */
  protected connectScale(): Promise<void> {
    return this.devices.connect(BluetoothTypes.SCALE);
  }
}
