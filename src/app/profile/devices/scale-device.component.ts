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
  Platform,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { ToFixedPipe } from '../../../pipes/toFixed';
import {
  offStepperPatch,
  offStepperStates,
  scaleTimerOnOpen,
  scaleTimerOnOpenPatch,
} from '../../../stores/settings/settings-view-rules';
import { announceStep, openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
import { DeviceResetComponent } from './device-reset.component';
import { DEVICES_PATH, liveGraphStateKey } from './devices';
import { LiveWeightComponent } from './live-weight.component';

const ACAIA_MODES: readonly ChoiceOption<string>[] = [
  { value: 'V2', label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V2' },
  { value: 'V1', label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V1' },
];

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
    ChoiceRowComponent,
    StepperComponent,
    RowLinkDirective,
    PluralKeyPipe,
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
export class ScaleDeviceComponent {
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.SCALE;
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly isIos = inject(Platform).is('ios');
  protected readonly steppers = computed(() =>
    offStepperStates(this.settings()),
  );
  protected readonly offPatch = offStepperPatch;
  protected readonly announce = announceStep();
  protected readonly timerOnOpen = computed(() =>
    scaleTimerOnOpen(this.settings()),
  );
  protected readonly timerOnOpenPatch = scaleTimerOnOpenPatch;
  /**
   * The rows behind Troubleshooting: command delay, heartbeat, log and reset;
   * the connection mode only on iOS, the two scale timer switches only while
   * they differ.
   */
  protected readonly expertCount = computed(
    () => (this.isIos ? 5 : 4) + (this.timerOnOpen() === 'mixed' ? 2 : 0),
  );
  protected readonly acaiaModeLabel = computed(() =>
    choiceLabel(
      ACAIA_MODES,
      this.settings().bluetooth_scale_acaia_connection_mode,
    ),
  );
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;
  /** Beside the hub on a wide tablet, the live graph opens there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );

  protected async chooseAcaiaMode(): Promise<void> {
    const current = this.settings().bluetooth_scale_acaia_connection_mode;
    const mode = await this.openChoice(
      this.translate.instant('SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE'),
      ACAIA_MODES,
      current,
    );
    if (mode !== undefined && mode !== current) {
      await this.editor.change({ bluetooth_scale_acaia_connection_mode: mode });
    }
  }
}
