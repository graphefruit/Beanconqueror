import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline, informationCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { rangePin } from '../../../stores/settings/settings-rules';
import { SettingsDevices } from '../settings-devices';
import { SettingsEditor } from '../settings-editor';
import { KnownDevicesComponent } from './known-devices.component';

@Component({
  selector: 'app-settings-pressure',
  templateUrl: './settings-pressure.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    KnownDevicesComponent,
    FormsModule,
    TranslatePipe,
    DecimalPipe,
    ToFixedPipe,
    ControlDescriptionDirective,
    RangeNameDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonCheckbox,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRange,
    IonBadge,
  ],
})
export class SettingsPressureComponent {
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  protected readonly BluetoothTypes = BluetoothTypes;
  protected readonly pinFormatter = rangePin;

  public constructor() {
    addIcons({ bluetoothOutline, informationCircleOutline });
  }
}
