import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import {
  IonAccordion,
  IonAccordionGroup,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { choiceLabel } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  acaiaModeOptions,
  effectiveAcaiaMode,
  isAcaiaOpenMode,
} from '../../../stores/settings/acaia-mode-rules';
import {
  readSetups,
  ROLE_NAME_KEYS,
  scaleTitle,
} from '../../../stores/settings/scale-role-rules';
import {
  offStepperPatch,
  offStepperStates,
  scaleTimerOnOpen,
  scaleTimerOnOpenPatch,
} from '../../../stores/settings/settings-view-rules';
import { announceStep, openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import {
  SectionHeadingsDirective,
  SectionTitleComponent,
} from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { CompatibleDevicesLinkComponent } from './compatible-devices-link.component';
import { DeviceConnectionComponent } from './device-connection.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
import { DeviceResetComponent } from './device-reset.component';
import { DEVICES_PATH, liveGraphStateKey, SCALE_SETUP_PAGES } from './devices';
import { LiveWeightComponent } from './live-weight.component';
import { openScaleRoleSheet } from './scale-role-sheet.component';

/**
 * The scale: the scales set up, each opening its own page (with none, the
 * connection and live weight), then the values for all scales by the moment
 * they act.
 */
@Component({
  selector: 'app-scale-device',
  templateUrl: './scale-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompatibleDevicesLinkComponent,
    SaveOnReleaseDirective,
    SectionTitleComponent,
    SectionHeadingsDirective,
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
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRange,
    IonToggle,
  ],
})
export class ScaleDeviceComponent {
  public constructor() {
    addIcons({ addOutline });
  }

  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.SCALE;
  protected readonly editor = new SettingsEditor();
  private readonly devices = inject(DeviceCommands);
  private readonly deviceState = inject(DeviceState);
  private readonly modalCtrl = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  protected readonly settings = this.editor.settings;
  private readonly isIos = inject(Platform).is('ios');
  private readonly acaiaModes = acaiaModeOptions(this.isIos);
  protected readonly showAcaiaHeartbeat = computed(
    () =>
      !isAcaiaOpenMode(this.settings().bluetooth_scale_acaia_connection_mode),
  );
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
   * The rows behind Troubleshooting: log and reset; until a scale is set up
   * also command delay, the Acaia connection mode and (in legacy modes) the
   * heartbeat timer; the two scale timer switches only while they differ.
   */
  protected readonly expertCount = computed(
    () =>
      (this.scaleRows().length ? 2 : this.showAcaiaHeartbeat() ? 5 : 4) +
      (this.timerOnOpen() === 'mixed' ? 2 : 0),
  );
  /**
   * The scales set up, each with its role and state as words, and the name a
   * screen reader hears: "Bookoo Themis, for espresso, connected, Battery 80%";
   * the battery only of the connected scale once it reported it.
   */
  protected readonly scaleRows = computed(() => {
    const settings = this.settings();
    const connected = this.deviceState.scale();
    const connectedId = connected?.device_id?.toLowerCase();
    const percent = connected?.battery();
    const battery: string | undefined =
      percent === undefined
        ? undefined
        : this.translate.instant('DEVICES.STATE.BATTERY', { percent });
    return readSetups(settings).map((setup, index) => {
      const name = scaleTitle(settings, setup.id);
      const role: string = this.translate.instant(
        setup.role === 'all' ? 'SCALE_ROLE.ROW_ALL' : 'SCALE_ROLE.ROW',
        { role: this.translate.instant(ROLE_NAME_KEYS[setup.role]) },
      );
      const isConnected = connectedId === setup.id.toLowerCase();
      const state: string = this.translate.instant(
        isConnected
          ? 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED'
          : 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED',
      );
      const shown = isConnected ? battery : undefined;
      return {
        id: setup.id,
        name,
        role,
        state: shown ? `${state} ·\u00a0${shown}` : state,
        said: `${name}, ${role}, ${state}${shown ? `, ${shown}` : ''}`,
        page: SCALE_SETUP_PAGES[index],
        link: `${DEVICES_PATH}/${SCALE_SETUP_PAGES[index]}`,
      };
    });
  });
  protected readonly acaiaModeLabel = computed(() =>
    choiceLabel(
      this.acaiaModes,
      effectiveAcaiaMode(
        this.settings().bluetooth_scale_acaia_connection_mode,
        this.isIos,
      ),
    ),
  );
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;
  /** Beside the hub on a wide tablet, the live graph opens there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );

  /**
   * "Add a second scale": the search as for the first one, without leaving
   * it, then "Use for" at once. Only a chosen role stores the scale.
   */
  protected async addSecond(): Promise<void> {
    const added = await this.devices.chooseSecondScale();
    if (!added) {
      return;
    }
    const settings = this.settings();
    const first = readSetups(settings)[0];
    const role = await openScaleRoleSheet(
      this.modalCtrl,
      this.translate,
      this.tablet(),
      {
        name: added.title,
        role: undefined,
        otherName: first ? scaleTitle(settings, first.id) : '',
        otherRole: first?.role,
      },
    );
    if (await this.devices.storeSecondScale(added, role)) {
      this.focusScale(added.id);
    }
  }

  /** The row of the new scale in the list; Ionic gives it a moment. */
  private focusScale(id: string): void {
    focusAfterRender(this.injector, () => {
      const row = this.scaleRows().find(
        (scale) => scale.id.toLowerCase() === id.toLowerCase(),
      );
      return row
        ? this.host.nativeElement.querySelector<HTMLElement>(
            `[data-pane-page="${row.page}"]`,
          )
        : null;
    });
  }

  protected async chooseAcaiaMode(): Promise<void> {
    const current = effectiveAcaiaMode(
      this.settings().bluetooth_scale_acaia_connection_mode,
      this.isIos,
    );
    const mode = await this.openChoice(
      this.translate.instant('SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE'),
      this.acaiaModes,
      current,
    );
    if (mode !== undefined && mode !== current) {
      await this.editor.change({ bluetooth_scale_acaia_connection_mode: mode });
    }
  }
}
