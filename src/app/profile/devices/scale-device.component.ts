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
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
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
    SaveOnReleaseDirective,
    SectionTitleComponent,
    DeviceConnectionComponent,
    DeviceLogLinkComponent,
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
  protected readonly settings = this.editor.settings;
  protected readonly isIos = inject(Platform).is('ios');
  /** The rows behind Troubleshooting: command delay, heartbeat, log and reset; the connection mode only on iOS. */
  protected readonly expertCount = this.isIos ? 5 : 4;
  protected readonly pinFormatter = rangePin;
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;
  /** Beside the hub on a wide tablet, the live graph opens there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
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
