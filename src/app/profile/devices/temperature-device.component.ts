import { ChangeDetectionStrategy, Component, computed } from '@angular/core';

import {
  IonAccordion,
  IonAccordionGroup,
  IonItem,
  IonLabel,
  IonList,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import {
  offStepperPatch,
  offStepperStates,
} from '../../../stores/settings/settings-view-rules';
import { announceStep } from '../../settings/group/open-choice';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SectionHeadingsDirective } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { CompatibleDevicesLinkComponent } from './compatible-devices-link.component';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
import { DeviceResetComponent } from './device-reset.component';

/** The thermometer: connection and timer start by temperature. */
@Component({
  selector: 'app-temperature-device',
  templateUrl: './temperature-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompatibleDevicesLinkComponent,
    SectionCardComponent,
    SectionHeadingsDirective,
    DeviceConnectionComponent,
    DeviceLogLinkComponent,
    DeviceResetComponent,
    StepperComponent,
    PluralKeyPipe,
    TranslatePipe,
    IonAccordion,
    IonAccordionGroup,
    IonItem,
    IonLabel,
    IonList,
    IonToggle,
  ],
})
export class TemperatureDeviceComponent {
  protected readonly kind = BluetoothTypes.TEMPERATURE;
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly steppers = computed(() =>
    offStepperStates(this.settings()),
  );
  protected readonly offPatch = offStepperPatch;
  protected readonly announce = announceStep();
}
