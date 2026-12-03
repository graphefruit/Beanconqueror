import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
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
  IonSelect,
  IonSelectOption,
  IonToggle,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { UIHelper } from '../../../services/uiHelper';
import { rangePin } from '../../../stores/settings/settings-rules';
import { SettingsDevices } from '../../settings/settings-devices';
import { SettingsEditor } from '../../settings/settings-editor';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceResetComponent } from './device-reset.component';
import { DEVICES_PATH, liveGraphStateKey } from './devices';
import { LiveWeightComponent } from './live-weight.component';

/** The scale: connection and live weight, then its values by the moment they act. */
@Component({
  selector: 'app-scale-device',
  templateUrl: './scale-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeviceConnectionComponent,
    DeviceResetComponent,
    LiveWeightComponent,
    FormsModule,
    RouterLink,
    DecimalPipe,
    TranslatePipe,
    ToFixedPipe,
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
export class ScaleDeviceComponent {
  private readonly uiHelper = inject(UIHelper);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.SCALE;
  protected readonly editor = new SettingsEditor();
  protected readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  protected readonly isIos = inject(Platform).is('ios');
  /** Command delay, heartbeat and log; the connection mode only on iOS. */
  protected readonly expertCount = this.isIos ? 4 : 3;
  protected readonly pinFormatter = rangePin;
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );

  /** The slider gives values like 0.60000001. */
  protected changeMinFlow(flow: number): void {
    void this.editor.change({
      bluetooth_scale_espresso_stop_on_no_weight_change_min_flow:
        this.uiHelper.toFixedIfNecessary(flow, 2),
    });
  }
}
