import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  IonAccordion,
  IonAccordionGroup,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { rangePin } from '../../../stores/settings/settings-rules';
import { SettingsDevices } from '../../settings/settings-devices';
import { SettingsEditor } from '../../settings/settings-editor';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceResetComponent } from './device-reset.component';
import { DEVICES_PATH, liveGraphStateKey } from './devices';

/** The pressure sensor: connection, timer start and stop by pressure, axis. */
@Component({
  selector: 'app-pressure-device',
  templateUrl: './pressure-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeviceConnectionComponent,
    DeviceResetComponent,
    FormsModule,
    RouterLink,
    DecimalPipe,
    TranslatePipe,
    ToFixedPipe,
    RangeNameDirective,
    IonAccordion,
    IonAccordionGroup,
    IonItem,
    IonLabel,
    IonList,
    IonRange,
    IonToggle,
  ],
})
export class PressureDeviceComponent {
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.PRESSURE;
  protected readonly editor = new SettingsEditor();
  protected readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  protected readonly pinFormatter = rangePin;
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );
}
