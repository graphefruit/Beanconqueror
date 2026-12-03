import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';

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
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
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
    SaveOnReleaseDirective,
    SectionTitleComponent,
    DeviceConnectionComponent,
    DeviceLogLinkComponent,
    DeviceResetComponent,
    FormsModule,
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
export class TemperatureDeviceComponent {
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.TEMPERATURE;
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
}
