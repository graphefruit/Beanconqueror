import { DecimalPipe } from '@angular/common';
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
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  informationCircleOutline,
  informationOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TooltipDirective } from '../../../directive/tooltip.directive';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { UIHelper } from '../../../services/uiHelper';
import { rangePin } from '../../../stores/settings/settings-rules';
import { SettingsDevices } from '../settings-devices';
import { SettingsEditor } from '../settings-editor';
import { KnownDevicesComponent } from './known-devices.component';

@Component({
  selector: 'app-settings-scale',
  templateUrl: './settings-scale.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    KnownDevicesComponent,
    FormsModule,
    DecimalPipe,
    TranslatePipe,
    ToFixedPipe,
    TooltipDirective,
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
export class SettingsScaleComponent {
  private readonly uiHelper = inject(UIHelper);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  protected readonly isIos = inject(Platform).is('ios');
  protected readonly pinFormatter = rangePin;
  protected readonly BluetoothTypes = BluetoothTypes;

  public constructor() {
    addIcons({
      bluetoothOutline,
      informationCircleOutline,
      informationOutline,
    });
  }

  /** The slider gives values like 0.60000001. */
  protected changeMinFlow(flow: number): void {
    void this.editor.change({
      bluetooth_scale_espresso_stop_on_no_weight_change_min_flow:
        this.uiHelper.toFixedIfNecessary(flow, 2),
    });
  }
}
