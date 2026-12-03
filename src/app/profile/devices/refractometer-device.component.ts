import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonAccordion,
  IonAccordionGroup,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TEST_TYPE_ENUM } from '../../../enums/settings/refractometer';
import { DeviceState } from '../../../stores/devices/device-state';
import { SettingsPatch } from '../../../stores/settings/settings-rules';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
import { DeviceResetComponent } from './device-reset.component';

/** The refractometer: connection and how it measures. */
@Component({
  selector: 'app-refractometer-device',
  templateUrl: './refractometer-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SaveOnReleaseDirective,
    SectionTitleComponent,
    DeviceConnectionComponent,
    DeviceLogLinkComponent,
    DeviceResetComponent,
    FormsModule,
    TranslatePipe,
    RangeNameDirective,
    SelectLabelDirective,
    IonAccordion,
    IonAccordionGroup,
    IonItem,
    IonLabel,
    IonList,
    IonRange,
    IonSelect,
    IonSelectOption,
    IonToggle,
  ],
})
export class RefractometerDeviceComponent {
  private readonly refractometer = inject(DeviceState).refractometerDevice;

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.TDS;
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly TEST_TYPE_ENUM = TEST_TYPE_ENUM;

  protected async changeConnected(patch: SettingsPatch): Promise<void> {
    if (await this.editor.change(patch)) {
      this.applyToConnected(patch);
    }
  }

  /** A connected refractometer measures with the settings at once. */
  protected applyToConnected(patch: SettingsPatch): void {
    const device = this.refractometer();
    if (!device) {
      return;
    }
    if (patch.refractometer_auto_test !== undefined) {
      device.setAutoTest(patch.refractometer_auto_test);
    }
    if (patch.refractometer_test_type !== undefined) {
      device.setTestType(patch.refractometer_test_type);
    }
    if (patch.refractometer_test_number !== undefined) {
      device.setTestNumber(patch.refractometer_test_number);
    }
  }
}
