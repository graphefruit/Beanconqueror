import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline, informationCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices';
import { RefractometerDevice } from '../../../classes/devices/refractometerBluetoothDevice';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TEST_TYPE_ENUM } from '../../../enums/settings/refractometer';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { SettingsPatch } from '../../../stores/settings/settings-rules';
import { SettingsDevices } from '../settings-devices';
import { SettingsEditor } from '../settings-editor';
import { KnownDevicesComponent } from './known-devices.component';

@Component({
  selector: 'app-settings-refractometer',
  templateUrl: './settings-refractometer.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    KnownDevicesComponent,
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    RangeNameDirective,
    SelectLabelDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
    IonCheckbox,
    IonRange,
    IonSelect,
    IonSelectOption,
  ],
})
export class SettingsRefractometerComponent {
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  protected readonly BluetoothTypes = BluetoothTypes;
  protected readonly TEST_TYPE_ENUM = TEST_TYPE_ENUM;

  public constructor() {
    addIcons({ bluetoothOutline, informationCircleOutline });
  }

  protected changeAutoTest(autoTest: boolean): Promise<void> {
    return this.changeConnected(
      { refractometer_auto_test: autoTest },
      (device) => device.setAutoTest(autoTest),
    );
  }

  protected changeTestType(testType: TEST_TYPE_ENUM): Promise<void> {
    return this.changeConnected(
      { refractometer_test_type: testType },
      (device) => device.setTestType(testType),
    );
  }

  protected changeTestNumber(testNumber: number): Promise<void> {
    return this.changeConnected(
      { refractometer_test_number: testNumber },
      (device) => device.setTestNumber(testNumber),
    );
  }

  /** A connected refractometer measures with the setting at once. */
  private async changeConnected(
    patch: SettingsPatch,
    apply: (device: RefractometerDevice) => unknown,
  ): Promise<void> {
    await this.editor.change(patch);
    const device: RefractometerDevice = this.bluetooth.getRefractometerDevice();
    if (device) {
      apply(device);
    }
  }
}
