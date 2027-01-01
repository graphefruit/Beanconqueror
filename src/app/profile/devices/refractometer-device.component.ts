import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonAccordion,
  IonAccordionGroup,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { TEST_TYPE_ENUM } from '../../../enums/settings/refractometer';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { DeviceState } from '../../../stores/devices/device-state';
import { SettingsPatch } from '../../../stores/settings/settings-rules';
import { openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SectionHeadingsDirective } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { CompatibleDevicesLinkComponent } from './compatible-devices-link.component';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
import { DeviceResetComponent } from './device-reset.component';

/** Average is no choice today; a stored average still shows its count. */
const TEST_TYPES: readonly ChoiceOption<TEST_TYPE_ENUM>[] = [
  { value: TEST_TYPE_ENUM.SINGLE, label: 'REFRACTOMETER.TEST_TYPES.SINGLE' },
];

/** The refractometer: connection and how it measures. */
@Component({
  selector: 'app-refractometer-device',
  templateUrl: './refractometer-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ControlDescriptionDirective,
    CompatibleDevicesLinkComponent,
    SaveOnReleaseDirective,
    SectionCardComponent,
    SectionHeadingsDirective,
    DeviceConnectionComponent,
    DeviceLogLinkComponent,
    DeviceResetComponent,
    ChoiceRowComponent,
    PluralKeyPipe,
    TranslatePipe,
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
export class RefractometerDeviceComponent {
  private readonly refractometer = inject(DeviceState).refractometerDevice;
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.TDS;
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly TEST_TYPE_ENUM = TEST_TYPE_ENUM;
  protected readonly testTypeLabel = computed(() =>
    choiceLabel(TEST_TYPES, this.settings().refractometer_test_type),
  );

  protected async chooseTestType(): Promise<void> {
    const current = this.settings().refractometer_test_type;
    const type = await this.openChoice(
      this.translate.instant('REFRACTOMETER.TEST_TYPE'),
      TEST_TYPES,
      current,
    );
    if (type !== undefined && type !== current) {
      await this.changeConnected({ refractometer_test_type: type });
    }
  }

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
