import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EventEmitter,
  inject,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  Output,
  signal,
  Type,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCheckbox,
  IonCol,
  IonGrid,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSelect,
  IonSelectOption,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudDownloadOutline, informationCircleOutline } from 'ionicons/icons';

import { HistoryListingEntry } from '@meticulous-home/espresso-api/dist/types';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { BrewModalImportShotGaggimateComponent } from '../../../app/brew/brew-modal-import-shot-gaggimate/brew-modal-import-shot-gaggimate.component';
import { BrewModalImportShotGaggiuinoComponent } from '../../../app/brew/brew-modal-import-shot-gaggiuino/brew-modal-import-shot-gaggiuino.component';
import { BrewModalImportShotMeticulousComponent } from '../../../app/brew/brew-modal-import-shot-meticulous/brew-modal-import-shot-meticulous.component';
import { SanremoMachines } from '../../../app/sanremo/sanremo-machines.service';
import { AppEvent } from '../../../classes/appEvent/appEvent';
import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import {
  BrewFlow,
  IBrewPressureFlow,
  IBrewRealtimeWaterFlow,
  IBrewTemperatureFlow,
  IBrewWeightFlow,
} from '../../../classes/brew/brewFlow';
import { PreparationDeviceBrew } from '../../../classes/brew/preparationDeviceBrew';
import { estimateCreatedAt } from '../../../classes/changeTracking/changeTracking';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { BluetoothPreparationDevice } from '../../../classes/preparationDevice/bluetoothPreparationDevice';
import {
  GaggimateDevice,
  GaggimateParams,
} from '../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggimateShotData } from '../../../classes/preparationDevice/gaggimate/gaggimateShotData';
import {
  GaggiuinoDevice,
  GaggiuinoParams,
} from '../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { GaggiuinoShotData } from '../../../classes/preparationDevice/gaggiuino/gaggiuinoShotData';
import {
  MeticulousDevice,
  MeticulousParams,
} from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import {
  Move2Device,
  Move2Params,
} from '../../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import {
  SanremoYOUDevice,
  SanremoYOUParams,
} from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import {
  XeniaDevice,
  XeniaParams,
} from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import { AppEventType } from '../../../enums/appEvent/appEvent';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { AppNumberPipe } from '../../../pipes/app-number';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  hasPreparationDevice,
  preparationDeviceConnected,
} from '../../../stores/brews/brew-visibility-rules';
import {
  sanremoControls,
  sanremoModeFor,
  sanremoPlaceDetailKey,
  sanremoPlaceName,
  sanremoProgramKey,
  sanremoProgramOptions,
  sanremoStartLabel,
} from '../../../stores/brews/sanremo-brew-rules';
import {
  brewStopProgram,
  ChosenStop,
  fixedStop,
  keepsFormStop,
  startStop,
  stopStart,
  stopWeight,
} from '../../../stores/preparations/stop-weight-rules';
import { loadSanremoLibrary } from '../../../stores/sanremo/profile-library';
import { SanremoProfileStore } from '../../../stores/sanremo/sanremo-profile.store';
import {
  machineSlots,
  SanremoSlotRecord,
} from '../../../stores/sanremo/slot-journal-rules';
import {
  ChoiceSheetComponent,
  openChosen,
} from '../../ui/choice-sheet/choice-sheet.component';
import { BrewBrewingComponent } from '../brew-brewing/brew-brewing.component';
import { SanremoPlaceSheetComponent } from './sanremo-place-sheet.component';

type ConnectedMachine =
  | XeniaDevice
  | MeticulousDevice
  | SanremoYOUDevice
  | GaggiuinoDevice
  | GaggimateDevice
  | Move2Device;

/** The target values of the machines the form shows; each uses its own. */
type MachineTargets = XeniaParams &
  MeticulousParams &
  SanremoYOUParams &
  Move2Params & {
    // Stored with Xenia brews, but not declared in XeniaParams
    brew_by_weight_active?: boolean;
  };

/** What the form shows of the machine, taken when it has been connected. */
interface ShownMachine {
  /** Undefined while the connection is checked. */
  connected: boolean | undefined;
  type: PreparationDeviceType | undefined;
  deviceSet: boolean | undefined;
}

const NOT_CONNECTED_MESSAGE: Partial<Record<PreparationDeviceType, string>> = {
  [PreparationDeviceType.XENIA]:
    'PREPARATION_DEVICE.TYPE_XENIA.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
  [PreparationDeviceType.METICULOUS]:
    'PREPARATION_DEVICE.TYPE_METICULOUS.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
  [PreparationDeviceType.SANREMO_YOU]:
    'PREPARATION_DEVICE.TYPE_SANREMO_YOU.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
  [PreparationDeviceType.GAGGIUINO]:
    'PREPARATION_DEVICE.TYPE_GAGGIUINO.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
  [PreparationDeviceType.MOVE2]:
    'PREPARATION_DEVICE.TYPE_MOVE2.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
  [PreparationDeviceType.GAGGIMATE]:
    'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
};

@Component({
  selector: 'brew-brewing-preparation-device',
  templateUrl: './brew-brewing-preparation-device.component.html',
  styleUrls: ['./brew-brewing-preparation-device.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    TranslatePipe,
    AppNumberPipe,
    IonCard,
    IonItem,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonCheckbox,
    IonIcon,
    IonLabel,
    IonGrid,
    IonRow,
    IonCol,
    IonCardHeader,
    IonCardContent,
    IonList,
    IonRadio,
    IonRadioGroup,
  ],
})
export class BrewBrewingPreparationDeviceComponent
  implements OnInit, OnDestroy
{
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly modalController = inject(ModalController);
  // Taken when a sheet opens: the tests of the other machines provide neither.
  private readonly injector = inject(Injector);
  readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly brew = signal<Brew | undefined>(undefined);
  @Input() public set data(value: Brew) {
    this.brew.set(value);
  }
  public get data(): Brew {
    return this.brew();
  }
  @Input() public isEdit = false;
  @Output() public dataChange = new EventEmitter<Brew>();
  @Input() public brewComponent: BrewBrewingComponent;

  @Input() public baristamode = false;

  private readonly device = signal<ConnectedMachine | undefined>(undefined);
  /** Gives the Sanremo YOU lent to the profile screens back. */
  private giveBackSanremo: (() => void) | undefined;
  private readonly shownMachine = signal<ShownMachine>({
    connected: undefined,
    type: undefined,
    deviceSet: undefined,
  });
  /** The machine as the form shows it, once its connection was tried. */
  public readonly machine = this.shownMachine.asReadonly();

  private readonly targetsVersion = signal(0);
  /**
   * The machine's target values of the brew. It is the brew's own object, so
   * that the form writes into the brew; code that changes it outside a
   * template event publishes it again with publishTargets().
   */
  protected readonly targets = computed(
    () => {
      this.targetsVersion();
      return this.brew()?.preparationDeviceBrew?.params as
        MachineTargets | undefined;
    },
    { equal: () => false },
  );

  /** The connected machine; undefined while none is connected. */
  public get preparationDevice(): ConnectedMachine | undefined {
    return this.device();
  }

  protected readonly xenia = computed(() => this.deviceOf(XeniaDevice));
  protected readonly meticulous = computed(() =>
    this.deviceOf(MeticulousDevice),
  );
  protected readonly sanremoYOU = computed(() =>
    this.deviceOf(SanremoYOUDevice),
  );
  protected readonly gaggiuino = computed(() => this.deviceOf(GaggiuinoDevice));
  protected readonly gaggimate = computed(() => this.deviceOf(GaggimateDevice));
  protected readonly move2 = computed(() => this.deviceOf(Move2Device));

  public activeConnectingDevice: PreparationDevice = undefined;

  public preparation: Preparation = undefined;
  public settings: Settings = undefined;
  public PREPARATION_DEVICE_TYPE_ENUM = PreparationDeviceType;
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public customXeniaOptions = {
    cssClass: 'xenia-script-chooser',
  };

  public get uiPreparationDeviceConnected(): boolean | undefined {
    return this.shownMachine().connected;
  }
  public get uiPreparationDeviceType(): PreparationDeviceType | undefined {
    return this.shownMachine().type;
  }
  public get uiHasAPreparationDeviceSet(): boolean | undefined {
    return this.shownMachine().deviceSet;
  }
  /** Names of the built-in profiles on places 1–11, once the library is loaded. */
  private readonly sanremoBuiltinNames = signal<readonly string[]>([]);
  /** The program to return to after "record only". */
  private sanremoLastProgram: SanremoYOUMode | undefined;
  /** What the Sanremo group of the form shows. */
  protected readonly sanremoGroup = computed(() => {
    const mode = this.targets()?.selectedMode;
    const place =
      mode === SanremoYOUMode.SLOT_CONTROLLING
        ? this.targets()?.slot
        : undefined;
    return {
      control: sanremoControls(mode),
      manual: mode === SanremoYOUMode.MANUAL_CONTROLLING,
      programKey: sanremoProgramKey(mode),
      place,
      placeMissing:
        mode === SanremoYOUMode.SLOT_CONTROLLING && place === undefined,
      placeName: sanremoPlaceName(
        place,
        this.sanremoBuiltinNames(),
        this.sanremoSlots(),
      ),
      placeDetailKey: sanremoPlaceDetailKey(place ?? 0, this.sanremoSlots()),
    };
  });
  /** "Start Platz 12" for the timer of the form; none for a key or another machine. */
  public readonly sanremoStart = computed(() => {
    const group = this.sanremoGroup();
    return sanremoStartLabel(
      this.targets()?.selectedMode,
      group.place,
      group.placeName,
    );
  });
  /** What BeanConqueror loaded onto the places of this machine (slot journal). */
  private readonly sanremoSlots = computed(() => {
    const machine = this.brew()?.getPreparation()?.config.uuid;
    if (!machine || !this.sanremoYOU()) {
      return new Map<number, SanremoSlotRecord>();
    }
    return machineSlots(
      this.injector.get(SanremoProfileStore).slots(),
      machine,
    );
  });
  /** Places only with the custom firmware, or when the brew has one already. */
  private readonly sanremoPlacesOffered = computed(
    () =>
      (this.sanremoYOU()?.isYoumodDetected() ?? false) ||
      this.targets()?.selectedMode === SanremoYOUMode.SLOT_CONTROLLING,
  );

  /** Reachable but switched off; only the Sanremo YOU tells this. */
  private readonly sanremoTurnedOff = computed(
    () => this.sanremoYOU()?.isTurnedOff() ?? false,
  );
  public get uiPreparationDeviceTurnedOff(): boolean {
    return this.sanremoTurnedOff();
  }

  /** A Sanremo YOU that did not answer; its group says so. */
  protected readonly sanremoAway = computed(() => {
    const machine = this.shownMachine();
    return (
      machine.connected === false &&
      machine.type === PreparationDeviceType.SANREMO_YOU
    );
  });

  private eventQueue = inject(EventQueueService);
  /** Whether this brew takes its stop from the machine page (a new brew). */
  private startsStop = false;
  /** The weight it took, to tell whether the user changed it since. */
  private startedWeight: number | undefined;

  constructor() {
    addIcons({ cloudDownloadOutline, informationCircleOutline });
  }

  public async baristaModeWeightChanged(_type: string) {
    if (_type === 'P1') {
      this.preparation.connectedPreparationDevice.customParams.stopAtWeightP1 =
        this.data.preparationDeviceBrew?.params.stopAtWeightP1;
    }
    if (_type === 'P2') {
      this.preparation.connectedPreparationDevice.customParams.stopAtWeightP2 =
        this.data.preparationDeviceBrew?.params.stopAtWeightP2;
    }
    if (_type === 'P3') {
      this.preparation.connectedPreparationDevice.customParams.stopAtWeightP3 =
        this.data.preparationDeviceBrew?.params.stopAtWeightP3;
    }
    if (_type === 'M') {
      this.preparation.connectedPreparationDevice.customParams.stopAtWeightM =
        this.data.preparationDeviceBrew?.params.stopAtWeightM;
    }
    await this.savePreparation();
  }

  /**
   * Just used for baristamode on the sanremo you.
   * @param program
   * @param value
   */
  public async setResidualLagTimeByProgram(program: number, value: number) {
    switch (program) {
      case 1:
        this.preparation.connectedPreparationDevice.customParams.residualLagTimeP1 =
          value;
        break;
      case 2:
        this.preparation.connectedPreparationDevice.customParams.residualLagTimeP2 =
          value;
        break;
      case 3:
        this.preparation.connectedPreparationDevice.customParams.residualLagTimeP3 =
          value;
        break;
      case 4:
        this.preparation.connectedPreparationDevice.customParams.residualLagTimeM =
          value;
        break;
    }
    await this.savePreparation();
  }

  /**
   * The barista mode takes the weight of each program from the machine page:
   * when it connects and after the page was open over it. A program the page
   * switched off stops at no weight.
   */
  public baristaWeightsFromMachine(): void {
    const params = this.data.preparationDeviceBrew?.params as
      SanremoYOUParams | undefined;
    if (!this.baristamode || !params) {
      return;
    }
    // The page stored a new preparation; a later save here must not undo it,
    // and the machine learns its lags on from what the page set (Reset).
    this.preparation = this.data.getPreparation() ?? this.preparation;
    this.device()?.usePreparation(this.preparation);
    const stored = (this.preparation?.connectedPreparationDevice
      ?.customParams ?? {}) as Record<string, unknown>;
    params.stopAtWeightP1 = stopWeight(stored, 'barista', 'P1');
    params.stopAtWeightP2 = stopWeight(stored, 'barista', 'P2');
    params.stopAtWeightP3 = stopWeight(stored, 'barista', 'P3');
    params.stopAtWeightM = stopWeight(stored, 'barista', 'M');
    this.publishTargets();
  }

  private async savePreparation(): Promise<void> {
    await storedOrReported(this.uiAlert, () =>
      this.uiPreparationStorage.update(this.preparation),
    );
  }

  private publishTargets(): void {
    this.targetsVersion.update((version) => version + 1);
  }

  private setUIParams(checking = false): void {
    this.publishTargets();
    this.shownMachine.set({
      connected: checking ? undefined : this.preparationDeviceConnected(),
      type: this.getDataPreparationDeviceType(),
      deviceSet: this.hasAPreparationDeviceSet(),
    });
  }

  private deviceOf<T extends ConnectedMachine>(
    kind: new (...args: never[]) => T,
  ): T | undefined {
    const device = this.device();
    return device instanceof kind ? device : undefined;
  }

  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
    if (!this.data.preparationDeviceBrew) {
      this.data.preparationDeviceBrew = new PreparationDeviceBrew();
      this.publishTargets();
    }
  }

  public getPreparation(): Preparation {
    return this.uiPreparationStorage.getByUUID(this.data.method_of_preparation);
  }

  /**
   * Whether the "Profile" brew parameter is active for the current brew,
   * mirroring the brewFieldVisiblePipe logic: a preparation using custom
   * parameters overrides the global setting.
   */
  private isProfileParameterActive(): boolean {
    const preparation = this.getPreparation();
    if (preparation?.use_custom_parameters) {
      return preparation.manage_parameters.pressure_profile;
    }
    return this.settings.manage_parameters.pressure_profile;
  }

  public async instance() {
    await this.instancePreparationDevice(this.data);
  }

  public sanremoSelectedModeChange() {
    const selectedMode: SanremoYOUMode =
      this.data.preparationDeviceBrew?.params.selectedMode;
    if (selectedMode === SanremoYOUMode.LISTENING) {
      (
        this.data.preparationDeviceBrew?.params as SanremoYOUParams
      ).stopAtWeight = 0;
      this.publishTargets();
    }
    this.sanremoYOUModeSelected();
  }

  protected sanremoControlChanged(control: boolean): void {
    const params = this.targets() as SanremoYOUParams;
    if (sanremoControls(params.selectedMode)) {
      this.sanremoLastProgram = params.selectedMode;
    }
    params.selectedMode = sanremoModeFor(
      control,
      this.sanremoLastProgram ?? params.selectedMode,
    );
    this.publishTargets();
    this.sanremoSelectedModeChange();
    this.restartStop();
  }

  protected async chooseSanremoProgram(): Promise<void> {
    const params = this.targets() as SanremoYOUParams;
    const mode = await this.openSheet<SanremoYOUMode>(ChoiceSheetComponent, {
      title: this.injector
        .get(TranslateService)
        .instant('SANREMO_BREW.PROGRAM'),
      options: sanremoProgramOptions(this.sanremoPlacesOffered()),
      value: params.selectedMode,
    });
    if (mode === undefined || mode === params.selectedMode) {
      return;
    }
    if (mode === SanremoYOUMode.SLOT_CONTROLLING && !params.slot) {
      // A place without a number would not start; the program stays until one is chosen.
      const place = await this.pickSanremoPlace(undefined);
      if (place === undefined) {
        return;
      }
      params.slot = place;
    }
    params.selectedMode = mode;
    this.publishTargets();
    this.sanremoSelectedModeChange();
    this.restartStop();
  }

  protected async chooseSanremoPlace(): Promise<void> {
    const params = this.targets() as SanremoYOUParams;
    const place = await this.pickSanremoPlace(params.slot);
    if (place !== undefined && place !== params.slot) {
      params.slot = place;
      this.publishTargets();
    }
  }

  private async pickSanremoPlace(
    value: number | undefined,
  ): Promise<number | undefined> {
    await this.loadSanremoNames();
    return this.openSheet<number>(SanremoPlaceSheetComponent, {
      value,
      builtinNames: this.sanremoBuiltinNames(),
      slots: this.sanremoSlots(),
    });
  }

  /** The library is a chunk of its own; without it the places have no names. */
  private async loadSanremoNames(): Promise<void> {
    if (this.sanremoBuiltinNames().length > 0) {
      return;
    }
    try {
      const library = await loadSanremoLibrary();
      this.sanremoBuiltinNames.set(
        library
          .filter((profile) => profile.group === 'builtin')
          .map((profile) => profile.name),
      );
    } catch (error) {
      this.uiLog.error('Sanremo profile library could not be loaded', error);
    }
  }

  /** A sheet as high as its content on a phone, a centred dialog on a tablet. */
  private openSheet<T>(
    component: Type<unknown>,
    componentProps: Record<string, unknown>,
  ): Promise<T | undefined> {
    return openChosen<T>(
      this.modalController,
      this.injector.get(TabletLayoutService).tablet(),
      component,
      componentProps,
    );
  }

  public sanremoYOUModeSelected() {
    this.brewComponent.brewBrewingGraphEl?.sanremoYOUModeSelected();
  }
  public hasAPreparationDeviceSet() {
    return hasPreparationDevice(
      this.preparation?.connectedPreparationDevice.type,
    );
  }

  public getDataPreparationDeviceType() {
    return this.preparation?.connectedPreparationDevice.type;
  }

  /**
   * Connects the machine of the method. `repeat`: `_brew` is repeated, so it
   * keeps its stop; any other new brew starts with the stop of the machine
   * page ("Start for new brews").
   */
  public async instancePreparationDevice(_brew: Brew = null, repeat = false) {
    /**
     * If we change the preparation device, we may have the previous device still connected, so disconnect it.
     */
    await this.disconnectCurrentDevice();
    this.startsStop = !this.isEdit && !this.baristamode && !repeat;
    this.startedWeight = undefined;
    this.preparation = this.data.getPreparation();
    // While its machine is checked, the new method shows it as not connected
    // rather than the state of the previous method's machine.
    this.setUIParams(true);
    const connectedDevice: PreparationDevice =
      this.uiPreparationHelper.getConnectedDevice(this.preparation);
    if (connectedDevice) {
      this.activeConnectingDevice = connectedDevice;
      try {
        await this.instanceConnectedDevice(connectedDevice, _brew);
      } catch (error) {
        this.uiLog.error('Preparation device could not be connected', error);
        this.device.set(undefined);
        await this.uiAlert.hideLoadingSpinner();
        this.reportNotConnected();
      }
    }
    this.setUIParams();
  }

  private async instanceConnectedDevice(
    connectedDevice: PreparationDevice,
    _brew: Brew,
  ): Promise<void> {
    if (connectedDevice instanceof XeniaDevice) {
      await this.instanceXeniaPreparationDevice(connectedDevice, _brew);
    } else if (connectedDevice instanceof MeticulousDevice) {
      await this.instanceMeticulousPreparationDevice(connectedDevice, _brew);
    } else if (connectedDevice instanceof SanremoYOUDevice) {
      await this.instanceSanremoYOUPreparationDevice(connectedDevice, _brew);
    } else if (connectedDevice instanceof GaggiuinoDevice) {
      await this.instanceGaggiuinoPreparationDevice(connectedDevice, _brew);
    } else if (connectedDevice instanceof Move2Device) {
      await this.instanceMove2PreparationDevice(connectedDevice, _brew);
    } else if (connectedDevice instanceof GaggimateDevice) {
      await this.instanceGaggimatePreparationDevice(connectedDevice, _brew);
    }
  }

  private reportNotConnected(): void {
    const message = NOT_CONNECTED_MESSAGE[this.getDataPreparationDeviceType()];
    if (message) {
      void this.uiAlert.showMessage(message, 'CARE', 'OK', true);
    }
  }
  private async instanceXeniaPreparationDevice(
    connectedDevice: PreparationDevice,
    _brew: Brew = null,
  ) {
    let preparationDeviceNotConnected = false;
    try {
      await this.uiAlert.showLoadingSpinner(
        'PREPARATION_DEVICE.TYPE_XENIA.CHECKING_CONNECTION_TO_PORTAFILTER',
      );
      await connectedDevice.deviceConnected().then(
        () => {
          // No popup needed
        },
        () => {
          preparationDeviceNotConnected = true;
          this.uiAlert.showMessage(
            'PREPARATION_DEVICE.TYPE_XENIA.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
            'ERROR_OCCURED',
            undefined,
            true,
          );
        },
      );
      if (preparationDeviceNotConnected) {
        await this.uiAlert.hideLoadingSpinner();
        return;
      }
    } catch (ex) {
      this.uiLog.warn('Xenia - connection check failed', ex);
    }

    if (this.brewComponent.timer?.isTimerRunning()) {
      //If timer is running, we need to stop, else scripts would get execute which would get realy bad in the end :O
      this.brewComponent.timer?.pauseTimer();
    }
    const xenia = connectedDevice as XeniaDevice;
    this.device.set(xenia);
    await this.uiAlert.setLoadingSpinnerMessage(
      'PREPARATION_DEVICE.TYPE_XENIA.GRABING_SCRIPTS',
      true,
    );
    try {
      try {
        const xeniaScripts = await xenia.getScripts();
        xenia.mapScriptsAndSaveTemp(xeniaScripts);
      } catch (ex) {
        this.uiLog.warn('Xenia - could not load scripts', ex);
        this.uiToast.showInfoToast(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPTS_COULD_NOT_BE_LOADED',
        );
      }
      // We didn't set any data yet
      if (this.data.preparationDeviceBrew.type === PreparationDeviceType.NONE) {
        if (!this.isEdit) {
          // If a brew was passed, we came from loading, else we just swapped the preparation toolings
          let wasSomethingSet = false;
          if (_brew) {
            if (
              _brew.preparationDeviceBrew.type === PreparationDeviceType.XENIA
            ) {
              this.data.preparationDeviceBrew = this.uiHelper.cloneData(
                _brew.preparationDeviceBrew,
              );
              wasSomethingSet = true;
            }
          }

          if (wasSomethingSet === false) {
            // maybe the passed brew, didn't had any params in it - why ever?!
            // Is add
            const lastDeviceBrew = this.lastDeviceBrew(
              PreparationDeviceType.XENIA,
            );
            if (lastDeviceBrew) {
              this.data.preparationDeviceBrew = lastDeviceBrew;
              wasSomethingSet = true;
            }
          }

          if (wasSomethingSet) {
            if (
              this.data.preparationDeviceBrew.params === undefined ||
              this.data.preparationDeviceBrew.params === null
            ) {
              //Something completly broke. reset.
              this.data.preparationDeviceBrew.params = new XeniaParams();
            }
            //Check if all scripts exists
            let isAScriptMissing = false;
            const xeniaParams: XeniaParams = this.data.preparationDeviceBrew
              .params as XeniaParams;
            if (
              xeniaParams.scriptStartId > 2 &&
              xenia.scriptList.findIndex(
                (e) => e.INDEX === xeniaParams.scriptStartId,
              ) === -1
            ) {
              // Script not found.
              this.data.preparationDeviceBrew.params.scriptStartId = 0;
              isAScriptMissing = true;
            }
            if (
              xeniaParams.scriptAtFirstDripId > 2 &&
              xenia.scriptList.findIndex(
                (e) => e.INDEX === xeniaParams.scriptAtFirstDripId,
              ) === -1
            ) {
              // Script not found.
              this.data.preparationDeviceBrew.params.scriptAtFirstDripId = 0;
              isAScriptMissing = true;
            }
            if (
              xeniaParams.scriptAtWeightReachedId > 2 &&
              xenia.scriptList.findIndex(
                (e) => e.INDEX === xeniaParams.scriptAtWeightReachedId,
              ) === -1
            ) {
              // Script not found.
              this.data.preparationDeviceBrew.params.scriptAtWeightReachedId = 0;
              isAScriptMissing = true;
            }
            if (isAScriptMissing) {
              this.uiAlert.showMessage(
                'PREPARATION_DEVICE.TYPE_XENIA.ERROR_NOT_ALL_SCRIPTS_FOUND',
                'CARE',
                undefined,
                true,
              );
            }
          } else {
            this.data.preparationDeviceBrew.type = PreparationDeviceType.XENIA;
            this.data.preparationDeviceBrew.params = new XeniaParams();
            // Atleast set xenia, reset is not needed
          }
          this.startStop();
        }
      }
    } catch (ex) {
      this.uiLog.error('Xenia - settings of the brew could not be set', ex);
    }

    await this.uiAlert.hideLoadingSpinner();
  }

  /**
   * Sets the stop of a new brew from the machine page: its fixed value, or
   * the stop of the last brew with the bean or of the last brew. Nothing for
   * an edited or repeated brew, the barista mode, or a mode the app does not
   * stop (listening, a place).
   */
  private startStop(): void {
    const deviceBrew = this.data.preparationDeviceBrew;
    const program = brewStopProgram(
      deviceBrew?.type,
      deviceBrew?.params?.selectedMode,
    );
    if (!this.startsStop || !program || !deviceBrew.params) {
      return;
    }
    const preparation = this.data.getPreparation();
    const uuid = preparation?.config?.uuid;
    if (!uuid) {
      return;
    }
    const params = (preparation.connectedPreparationDevice?.customParams ??
      {}) as Record<string, unknown>;
    const start = startStop(
      this.injector
        .get(BrewUsageStore)
        .storedBrewsOf('method_of_preparation', uuid),
      {
        start: stopStart(params),
        bean: this.data.bean ?? '',
        preparation: uuid,
        type: deviceBrew.type,
        program,
      },
      fixedStop(params, deviceBrew.type, program),
    );
    if (start.from === 'fixed' && keepsFormStop(params, program)) {
      this.startedWeight = this.formWeight();
      return;
    }
    this.setStop(start);
  }

  /** Writes `stop` into the brew's machine settings. */
  private setStop(stop: ChosenStop): void {
    const deviceBrew = this.data.preparationDeviceBrew;
    if (deviceBrew.type === PreparationDeviceType.XENIA) {
      deviceBrew.params.scriptAtWeightReachedNumber = stop.weight;
      deviceBrew.params.brew_by_weight_active = stop.brewByWeight === true;
    } else {
      deviceBrew.params.stopAtWeight = stop.weight;
    }
    this.startedWeight = stop.weight;
    this.publishTargets();
  }

  /** The weight the form stops this brew at now. */
  private formWeight(): number | undefined {
    const deviceBrew = this.data.preparationDeviceBrew;
    return deviceBrew?.type === PreparationDeviceType.XENIA
      ? (deviceBrew.params as XeniaParams).scriptAtWeightReachedNumber
      : (deviceBrew?.params as SanremoYOUParams | undefined)?.stopAtWeight;
  }

  /** The bean of a new brew was chosen: "Per bean" starts from its last brew. */
  public beanChanged(): void {
    this.restartStop();
  }

  /**
   * Another program or bean follows with its own start, unless the user
   * changed the weight.
   */
  private restartStop(): void {
    const weight = this.formWeight();
    if (weight === this.startedWeight || weight === 0) {
      this.startStop();
    }
  }

  /** The profile screens opened meanwhile use this machine, not a second connection. */
  private lendSanremo(device: SanremoYOUDevice): void {
    const machine = this.data.getPreparation()?.config?.uuid;
    if (machine) {
      this.giveBackSanremo = this.injector
        .get(SanremoMachines)
        .lend(machine, device);
    }
  }

  private async disconnectCurrentDevice() {
    this.giveBackSanremo?.();
    this.giveBackSanremo = undefined;
    const device = this.device() || this.activeConnectingDevice;
    if (device) {
      if (device instanceof BluetoothPreparationDevice) {
        device.destroy();
      } else if (device instanceof MeticulousDevice) {
        device.disconnectSocket();
      } else if (device instanceof SanremoYOUDevice) {
        device.disconnectSocket();
      }
    }
    this.device.set(undefined);
    this.activeConnectingDevice = undefined;
  }

  public async ngOnDestroy() {
    await this.disconnectCurrentDevice();
  }

  /**
   * The machine settings of the newest brew that used this kind of machine.
   * Found by the time of the brew, because other pages sort the storage's
   * array in place; of two brews with the same time the later one in the
   * array wins. Old data holds times in milliseconds, as text or not at all,
   * so the times are brought to one scale first. A copy: the form changes
   * them, and the brews of the storage are the live data.
   */
  private lastDeviceBrew(
    type: PreparationDeviceType,
  ): PreparationDeviceBrew | undefined {
    let newest: Brew | undefined;
    let newestTime = 0;
    for (const brew of this.uiBrewStorage.getAllEntries()) {
      if (brew.preparationDeviceBrew?.type !== type) {
        continue;
      }
      const time = estimateCreatedAt(brew.config.unix_timestamp);
      if (!newest || time >= newestTime) {
        newest = brew;
        newestTime = time;
      }
    }
    return newest
      ? (this.uiHelper.cloneData(
          newest.preparationDeviceBrew,
        ) as PreparationDeviceBrew)
      : undefined;
  }

  private async instanceMove2PreparationDevice(
    connectedDevice: Move2Device,
    _brew: Brew = null,
  ) {
    if (
      this.data.preparationDeviceBrew.type !== PreparationDeviceType.MOVE2 ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.MOVE2;
      this.data.preparationDeviceBrew.params = new Move2Params();

      if (!this.isEdit) {
        if (
          _brew?.preparationDeviceBrew?.type === PreparationDeviceType.MOVE2 &&
          _brew?.preparationDeviceBrew.params
        ) {
          // A copy: the form changes them, and the brew belongs to the storage
          this.data.preparationDeviceBrew.params = this.uiHelper.cloneData(
            _brew.preparationDeviceBrew.params,
          );
        } else {
          // Is add
          const lastDeviceBrew = this.lastDeviceBrew(
            PreparationDeviceType.MOVE2,
          );
          if (lastDeviceBrew) {
            this.data.preparationDeviceBrew = lastDeviceBrew;
          }
        }
        this.startStop();
      }
    }

    await this.uiAlert.showLoadingSpinner(
      'PREPARATION_DEVICE.TYPE_MOVE2.TRYING_ESTABLISHING_CONNECTION',
      true,
    );

    const connected = await new Promise<boolean>((resolve) => {
      let successCallback = () => {
        // Resolve the await and immediately overwrite both callbacks so that
        // any subsequent auto-reconnect cycles are silent no-ops.
        resolve(true);
        successCallback = () => {};
        errorCallback = () => {};
      };
      let errorCallback = () => {
        // All retries exhausted – resolve false and silence future calls.
        connectedDevice.destroy();
        resolve(false);
        successCallback = () => {};
        errorCallback = () => {};
      };

      let hasAutoDisconnectBeenCalled = false;
      let ignoreAutoReconnect = false;

      connectedDevice.connect(
        () => {
          successCallback();
        },
        () => {
          errorCallback();
        },
        () => {
          if (!ignoreAutoReconnect) {
            /**User dismissed, even so we may connected, ignore it because we throw away the screen **/
            this.uiToast.showInfoToast(
              'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
            );
            this.uiAlert.hideLoadingSpinner();
          }
          /**Reset**/
          hasAutoDisconnectBeenCalled = false;
        },
        async () => {
          if (!hasAutoDisconnectBeenCalled) {
            hasAutoDisconnectBeenCalled = true;

            if (!this.brewComponent.timer?.isTimerRunning()) {
              // Only show the alert if the timer is not running, else we may have already started a brew and the user would get confused if we show an alert in the middle of the brew, even so the device got reconnected.
              const dismissedData =
                await this.uiAlert.showLoadingMessageWithCustomTimeout(
                  'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECT_ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
                  true,
                  true,
                  5000,
                );
              if (dismissedData?.dismissed) {
                ignoreAutoReconnect = true;
                /**
                 * This event is grabbed on brew-add screen, so when the preparation cant be connected why ever we close the screen then.
                 */
                this.eventQueue.dispatch(
                  new AppEvent(AppEventType.CLOSE_BREW_SCREEN, undefined),
                );
              }
            }
          }
        },
      );
    });

    await this.uiAlert.hideLoadingSpinner();

    if (connected) {
      this.device.set(connectedDevice);
    } else {
      this.uiAlert.showMessage(
        'PREPARATION_DEVICE.TYPE_MOVE2.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
        'CARE',
        'OK',
        true,
      );
    }
  }

  private async instanceMeticulousPreparationDevice(
    connectedDevice: MeticulousDevice,
    _brew: Brew = null,
  ) {
    if (
      this.data.preparationDeviceBrew.type !==
        PreparationDeviceType.METICULOUS ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.METICULOUS;
      this.data.preparationDeviceBrew.params = new MeticulousParams();

      if (!this.isEdit) {
        if (
          _brew?.preparationDeviceBrew?.type ===
            PreparationDeviceType.METICULOUS &&
          _brew?.preparationDeviceBrew.params
        ) {
          // A copy: the form changes them, and the brew belongs to the storage
          this.data.preparationDeviceBrew.params = this.uiHelper.cloneData(
            _brew.preparationDeviceBrew.params,
          );
        } else {
          /** Just if we don't have a chosenProfile find one :)**/
          // Is add
          const lastDeviceBrew = this.lastDeviceBrew(
            PreparationDeviceType.METICULOUS,
          );
          if (lastDeviceBrew) {
            this.data.preparationDeviceBrew = lastDeviceBrew;
          }
        }
      }
    }

    await connectedDevice.connectToSocket().then(
      async (_connected) => {
        if (_connected) {
          this.device.set(connectedDevice);
          await connectedDevice.loadProfiles();

          /**Check if this profile is still existing, if yes, preset, if not cancel**/
          const profileFound = connectedDevice
            .getProfiles()
            .find(
              (e) =>
                e.id === this.data.preparationDeviceBrew.params.chosenProfileId,
            );
          if (profileFound) {
            //Everything great
          } else {
            //Revert to zero
            this.data.preparationDeviceBrew.params.chosenProfileId = '';
          }
        } else {
          this.reportNotConnected();
        }
      },
      () => {
        //Should never trigger
      },
    );
  }

  private async instanceGaggiuinoPreparationDevice(
    connectedDevice: GaggiuinoDevice,
    _brew: Brew = null,
  ) {
    if (
      this.data.preparationDeviceBrew.type !==
        PreparationDeviceType.GAGGIUINO ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.GAGGIUINO;
      this.data.preparationDeviceBrew.params = new GaggiuinoParams();
    }

    await this.uiAlert.showLoadingSpinner();
    await connectedDevice.deviceConnected().then(
      async () => {
        await this.uiAlert.hideLoadingSpinner();
        this.device.set(connectedDevice);
      },
      async () => {
        await this.uiAlert.hideLoadingSpinner();
        //Not connected
        this.uiAlert.showMessage(
          'PREPARATION_DEVICE.TYPE_GAGGIUINO.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
          'CARE',
          'OK',
          true,
        );
      },
    );
  }

  private async instanceSanremoYOUPreparationDevice(
    connectedDevice: SanremoYOUDevice,
    _brew: Brew = null,
  ) {
    if (
      this.data.preparationDeviceBrew.type !==
        PreparationDeviceType.SANREMO_YOU ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.SANREMO_YOU;
      this.data.preparationDeviceBrew.params = new SanremoYOUParams();

      if (this.baristamode === false && !this.isEdit) {
        if (
          _brew?.preparationDeviceBrew?.type ===
            PreparationDeviceType.SANREMO_YOU &&
          _brew?.preparationDeviceBrew.params
        ) {
          // A copy: the form changes them, and the brew belongs to the storage
          this.data.preparationDeviceBrew.params = this.uiHelper.cloneData(
            _brew.preparationDeviceBrew.params,
          );
        } else {
          // Is add
          const lastDeviceBrew = this.lastDeviceBrew(
            PreparationDeviceType.SANREMO_YOU,
          );
          if (lastDeviceBrew) {
            this.data.preparationDeviceBrew = lastDeviceBrew;
          }
        }
        this.startStop();
      }
    }

    await this.uiAlert.showLoadingSpinner();
    await connectedDevice.deviceConnected().then(
      async () => {
        await this.uiAlert.hideLoadingSpinner();
        this.device.set(connectedDevice);
        this.lendSanremo(connectedDevice);
      },
      async () => {
        await this.uiAlert.hideLoadingSpinner();
        //Not connected
        this.uiAlert.showMessage(
          'PREPARATION_DEVICE.TYPE_SANREMO_YOU.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
          'CARE',
          'OK',
          true,
        );
      },
    );

    if (!this.device()) {
      //Ignore the rest of this function
      return;
    } else {
      if (
        this.baristamode === false &&
        this.data.preparationDeviceBrew.params.selectedMode ===
          SanremoYOUMode.SLOT_CONTROLLING
      ) {
        void this.loadSanremoNames();
      }
      if (this.baristamode === true) {
        this.data.preparationDeviceBrew.params.selectedMode =
          SanremoYOUMode.LISTENING_AND_CONTROLLING;
        this.sanremoYOUModeSelected();

        this.baristaWeightsFromMachine();
      }
    }

    return;
    /**
        // Seccond call
        await connectedDevice.deviceConnected().then(
          () => {},
          () => {},
        );
        //Third call call

        const apiThirdCallDelayStart = moment(); // create a moment with the current time
        let apiDelayEnd;
        const delayCallTimeout = setTimeout(() => {
          let apiTakesToLong: boolean = false;
          let delta;
          if (apiDelayEnd === undefined) {
            //After 2 seconds we didn't even hit the return
            delta = 1000;
          } else {
            delta = apiDelayEnd.diff(apiThirdCallDelayStart, 'milliseconds'); // get the millisecond difference
          }
          if (delta > 200) {
            apiTakesToLong = true;
          }

          if (apiTakesToLong) {
            this.uiAlert.showMessage(
              this.translate.instant('SANREMO_API_RESPONSE_TAKE_TO_LONG', {
                time: delta,
              }),
              this.translate.instant('CARE'),
              this.translate.instant('OK'),
              false,
            );
          }
        }, 1000);
        await connectedDevice.deviceConnected().then(
          () => {
            apiDelayEnd = moment(); // create a moment with the other time timestamp in seconds
          },
          () => {
            clearTimeout(delayCallTimeout);
          },
        );**/
  }

  private async instanceGaggimatePreparationDevice(
    connectedDevice: GaggimateDevice,
    _brew: Brew = null,
  ) {
    if (
      this.data.preparationDeviceBrew.type !==
        PreparationDeviceType.GAGGIMATE ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.GAGGIMATE;
      this.data.preparationDeviceBrew.params = new GaggimateParams();
    }

    await this.uiAlert.showLoadingSpinner();
    await connectedDevice.deviceConnected().then(
      async () => {
        await this.uiAlert.hideLoadingSpinner();
        this.device.set(connectedDevice);
      },
      async () => {
        await this.uiAlert.hideLoadingSpinner();
        //Not connected
        this.uiAlert.showMessage(
          'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
          'CARE',
          'OK',
          true,
        );
      },
    );
  }

  public async importShotFromMeticulous() {
    const meticulousDevice = this.preparationDevice as MeticulousDevice;

    // The chosen profile is only used for the brew itself, it deliberately does
    // not narrow down the shot history: users expect to see every shot here.
    const modal = await this.modalController.create({
      component: BrewModalImportShotMeticulousComponent,
      id: BrewModalImportShotMeticulousComponent.COMPONENT_ID,
      componentProps: {
        meticulousDevice,
      },
    });

    await modal.present();
    const rData = await modal.onWillDismiss();

    if (rData?.data?.choosenHistory) {
      const chosenEntry = rData.data.choosenHistory as HistoryListingEntry;
      this.generateShotFlowProfileFromMeticulousData(chosenEntry);
      this.brewComponent.checkChanges();
    }
  }

  public async importShotFromGaggiuino() {
    const modal = await this.modalController.create({
      component: BrewModalImportShotGaggiuinoComponent,
      id: BrewModalImportShotGaggiuinoComponent.COMPONENT_ID,
      componentProps: {
        gaggiuinoDevice: this.preparationDevice as GaggiuinoDevice,
      },
    });

    await modal.present();
    const rData = await modal.onWillDismiss();
    if (rData?.data?.choosenData) {
      const chosenEntry = rData.data.choosenData as GaggiuinoShotData;
      this.generateShotFlowProfileFromGaggiuinoData(chosenEntry);
      this.brewComponent.checkChanges();
    }
  }

  private generateShotFlowProfileFromGaggiuinoData(
    shotData: GaggiuinoShotData,
  ) {
    const newMoment = moment(new Date()).startOf('day');

    let firstDripTimeSet = false;
    const newBrewFlow = new BrewFlow();

    let seconds = 0;
    let milliseconds = 0;

    const datapoints = shotData.rawData.datapoints;

    for (let i = 0; i < datapoints.timeInShot.length; i++) {
      const shotEntry: any = datapoints;
      const shotEntryTime = newMoment
        .clone()
        .add('seconds', shotEntry.timeInShot[i] / 10);
      const timestamp = shotEntryTime.format('HH:mm:ss.SSS');

      seconds = shotEntryTime.diff(newMoment, 'seconds');
      milliseconds = shotEntryTime.get('milliseconds');

      const realtimeWaterFlow: IBrewRealtimeWaterFlow =
        {} as IBrewRealtimeWaterFlow;

      realtimeWaterFlow.brew_time = '';
      realtimeWaterFlow.timestamp = timestamp;
      realtimeWaterFlow.smoothed_weight = 0;
      realtimeWaterFlow.flow_value = shotEntry.pumpFlow[i] / 10;
      realtimeWaterFlow.timestampdelta = 0;

      newBrewFlow.realtimeFlow.push(realtimeWaterFlow);

      const brewFlow: IBrewWeightFlow = {} as IBrewWeightFlow;
      brewFlow.timestamp = timestamp;
      brewFlow.brew_time = '';
      brewFlow.actual_weight = shotEntry.shotWeight[i] / 10;
      brewFlow.old_weight = 0;
      brewFlow.actual_smoothed_weight = 0;
      brewFlow.old_smoothed_weight = 0;
      brewFlow.not_mutated_weight = 0;
      newBrewFlow.weight.push(brewFlow);

      if (
        brewFlow.actual_weight > 0 &&
        firstDripTimeSet === false &&
        brewFlow.actual_weight >=
          this.settings.bluetooth_scale_first_drip_threshold
      ) {
        firstDripTimeSet = true;

        this.brewComponent.brewFirstDripTime?.setTime(seconds, milliseconds);
        this.brewComponent.brewFirstDripTime?.changeEvent();
      }

      const pressureFlow: IBrewPressureFlow = {} as IBrewPressureFlow;
      pressureFlow.timestamp = timestamp;
      pressureFlow.brew_time = '';
      pressureFlow.actual_pressure = shotEntry.pressure[i] / 10;
      pressureFlow.old_pressure = 0;
      newBrewFlow.pressureFlow.push(pressureFlow);

      const temperatureFlow: IBrewTemperatureFlow = {} as IBrewTemperatureFlow;
      temperatureFlow.timestamp = timestamp;
      temperatureFlow.brew_time = '';
      temperatureFlow.actual_temperature = shotEntry.temperature[i] / 10;
      temperatureFlow.old_temperature = 0;
      newBrewFlow.temperatureFlow.push(temperatureFlow);
    }

    const lastEntry = newBrewFlow.weight[newBrewFlow.weight.length - 1];
    this.brewComponent.measured.add('brew_beverage_quantity');

    try {
      const globalStopWeight: number =
        shotData.rawData.profile.globalStopConditions.weight;
      this.brewComponent.data.brew_beverage_quantity = globalStopWeight;
    } catch (ex) {
      this.brewComponent.data.brew_beverage_quantity = lastEntry.actual_weight;
    }

    this.brewComponent.data.brew_temperature =
      shotData.rawData.profile.waterTemperature;
    this.brewComponent.data.pressure_profile = shotData.rawData.profile.name;

    try {
      /**Set the custom creation date, the user needs to activate the parameter for custom creation date**/
      this.brewComponent.customCreationDate = moment
        .unix(shotData.timestamp)
        .toISOString();
    } catch (e) {
      this.brewComponent.customCreationDate = '';
    }

    this.brewComponent.measured.add('brew_time');
    this.brewComponent.timer?.setTime(seconds, milliseconds);
    this.brewComponent.timer?.changeEvent();

    this.brewComponent.brewBrewingGraphEl.showShot(newBrewFlow);

    (
      this.data.preparationDeviceBrew.params as GaggiuinoParams
    ).chosenProfileName = shotData.rawData.profile.name;
    (
      this.data.preparationDeviceBrew.params as GaggiuinoParams
    ).chosenProfileId = shotData.rawData.profile.id;
    (this.data.preparationDeviceBrew.params as GaggiuinoParams).shotId =
      shotData.rawData.id;
  }

  private generateShotFlowProfileFromMeticulousData(_historyData) {
    const newMoment = moment(new Date()).startOf('day');

    let firstDripTimeSet = false;
    const newBrewFlow = MeticulousDevice.returnBrewFlowForShotData(
      _historyData.data,
    );

    let seconds = 0;
    let milliseconds = 0;
    for (const entry of _historyData.data) {
      const shotEntry: any = entry.shot;
      const shotEntryTime = newMoment.clone().add('milliseconds', entry.time);
      const timestamp = shotEntryTime.format('HH:mm:ss.SSS');
      const brewTime = (entry.time / 1000).toFixed(3);

      seconds = shotEntryTime.diff(newMoment, 'seconds');
      milliseconds = shotEntryTime.get('milliseconds');

      if (
        shotEntry.weight > 0 &&
        firstDripTimeSet === false &&
        shotEntry.weight >= this.settings.bluetooth_scale_first_drip_threshold
      ) {
        firstDripTimeSet = true;

        this.brewComponent.brewFirstDripTime?.setTime(seconds, milliseconds);
        this.brewComponent.brewFirstDripTime?.changeEvent();
      }

      if (Number.isFinite(shotEntry.temperature)) {
        const temperatureFlow: IBrewTemperatureFlow = {
          timestamp,
          brew_time: brewTime,
          actual_temperature: shotEntry.temperature,
          old_temperature: 0,
        };
        newBrewFlow.temperatureFlow.push(temperatureFlow);
      }
    }

    const lastEntry = newBrewFlow.weight[newBrewFlow.weight.length - 1];
    this.brewComponent.measured.add('brew_beverage_quantity');
    this.brewComponent.data.brew_beverage_quantity = lastEntry.actual_weight;

    if (_historyData.profile?.name && this.isProfileParameterActive()) {
      this.brewComponent.data.pressure_profile = _historyData.profile.name;
    }
    if (_historyData.profile?.temperature) {
      this.brewComponent.data.brew_temperature =
        _historyData.profile.temperature;
    }

    /**Set the custom creation date, the user needs to activate the parameter for custom creation date**/
    if (_historyData.time) {
      this.brewComponent.customCreationDate = moment
        .unix(_historyData.time)
        .toISOString();
    } else {
      this.brewComponent.customCreationDate = '';
    }

    this.brewComponent.measured.add('brew_time');
    this.brewComponent.timer?.setTime(seconds, milliseconds);
    this.brewComponent.timer?.changeEvent();

    this.brewComponent.brewBrewingGraphEl.showShot(newBrewFlow);
  }

  public async importShotFromGaggimate() {
    const gaggimateParams = this.data.preparationDeviceBrew
      ?.params as GaggimateParams;
    const modal = await this.modalController.create({
      component: BrewModalImportShotGaggimateComponent,
      id: BrewModalImportShotGaggimateComponent.COMPONENT_ID,
      componentProps: {
        gaggimateDevice: this.preparationDevice as GaggimateDevice,
        importedShotId: gaggimateParams?.shotId ?? 0,
        importedShotTimestamp: gaggimateParams?.shotTimestamp ?? 0,
      },
    });

    await modal.present();
    const rData = await modal.onWillDismiss();
    if (rData?.data?.choosenData) {
      const chosenEntry = rData.data.choosenData as GaggimateShotData;
      try {
        await this.generateShotFlowProfileFromGaggimateData(chosenEntry);
      } finally {
        // Also when the import stops at a question: the form shows what it took.
        this.brewComponent.checkChanges();
      }
    }
  }

  private async generateShotFlowProfileFromGaggimateData(
    shotData: GaggimateShotData,
  ) {
    if (
      this.preparation.connectedPreparationDevice.customParams
        .confirmDuplicateImport
    ) {
      // If a shot has been already imported, ask if it should be imported again (id check)
      const isDuplicate = this.uiBrewStorage
        .getAllEntries()
        .some(
          (brew) => brew.preparationDeviceBrew?.params?.shotId === shotData.id,
        );

      if (isDuplicate) {
        const choice = await this.uiAlert.showConfirm(
          'PREPARATION_DEVICE.TYPE_GAGGIMATE.IMPORT_BREW_DISCARD_DUPLICATE_POPUP_MESSAGE',
          'SURE_QUESTION',
          true,
        );

        if (choice === 'NO') return;
      }
    }

    const newBrewFlow = shotData.brewFlow;
    const lastEntry = newBrewFlow.weight[newBrewFlow.weight.length - 1];
    this.brewComponent.measured.add('brew_beverage_quantity');

    this.brewComponent.data.brew_beverage_quantity =
      lastEntry.actual_weight || (shotData.notes?.doseOut ?? 0);

    if (shotData.profile && this.isProfileParameterActive()) {
      this.brewComponent.data.pressure_profile = shotData.profile;
    }

    // Depending on the setting, use the temperature which was set in the profile
    // instead of the measured average. Falls back to the average if not logged.
    const useTargetTemperature =
      this.preparation.connectedPreparationDevice.customParams
        .useTargetTemperature && shotData.targetTemp > 0;
    if (useTargetTemperature) {
      this.brewComponent.data.brew_temperature = shotData.targetTemp;
    } else if (shotData.avgTemp) {
      this.brewComponent.data.brew_temperature = shotData.avgTemp;
    }

    // Add grind settings and ground coffe and shot description from GM shot notes, if any.
    // Empty GM values must not overwrite what the user already entered in the brew.
    const grindSetting = String(shotData.notes?.grindSetting ?? '').trim();
    if (grindSetting !== '') {
      this.brewComponent.data.grind_size = grindSetting;
    }
    const doseIn = shotData.notes?.doseIn;
    if (doseIn > 0 && !this.brewComponent.keepsBeanParts('machine dose')) {
      this.brewComponent.data.grind_weight = doseIn;
    }
    const shotNotes = String(shotData.notes?.notes ?? '').trim();
    if (shotNotes !== '') {
      this.brewComponent.data.note = shotNotes;
    }

    // Select the bean, if any, from the storage based on name from GM shot notes. Set the first of the list if many
    if (
      shotData.notes?.beanType &&
      !this.brewComponent.keepsBeanParts('machine bean')
    ) {
      const beanName = shotData.notes?.beanType.trim();

      const beanExists: string = this.uiBeanStorage
        .getAllEntries()
        .filter(
          (bean) =>
            bean.name.toLocaleLowerCase() === beanName.toLocaleLowerCase() &&
            !bean.finished,
        )
        .sort((a, b) => a.name.localeCompare(b.name))[0]?.config?.uuid;
      if (beanExists) {
        // set the bean for the shot
        this.brewComponent.data.bean = beanExists;
      } else if (
        this.preparation.connectedPreparationDevice.customParams.confirmBeanAdd
      ) {
        // Ask if the missing bean must be added to the BQ database
        const confirm = await this.uiAlert.showConfirm(
          'PREPARATION_DEVICE.TYPE_GAGGIMATE.IMPORT_BREW_DISCARD_ADD_MISSING_BEAN',
          beanName,
          true,
        );

        if (confirm !== 'YES') return;

        try {
          await this.uiAlert.showLoadingSpinner('ADD_BEAN');
          // Add the bean to db
          const added = await this.uiBeanStorage.addAndConfirm(
            Object.assign(new Bean(), { name: beanName }),
          );
          if (added.saved) {
            // set the bean for the shot
            this.brewComponent.data.bean = added.entry.config.uuid;
          }
        } finally {
          await this.uiAlert.hideLoadingSpinner();
        }
      }
    }

    /**Set the custom creation date, the user needs to activate the parameter for custom creation date**/
    if (shotData.timestamp) {
      this.brewComponent.customCreationDate = moment
        .unix(shotData.timestamp)
        .toISOString();
    } else {
      this.brewComponent.customCreationDate = '';
    }

    const firstDripEntry = shotData.brewFlow.weight.find(
      (w) =>
        w.actual_weight !== undefined &&
        w.actual_weight !== null &&
        w.actual_weight > 0 &&
        w.actual_weight >= this.settings.bluetooth_scale_first_drip_threshold,
    );
    if (firstDripEntry) {
      const newMoment = moment(new Date()).startOf('day');
      const firstDripMoment = moment(firstDripEntry.timestamp, 'HH:mm:ss.SSS');
      const firstDripSeconds = firstDripMoment.diff(newMoment, 'seconds');
      const firstDripMilliseconds = firstDripMoment.milliseconds();
      this.brewComponent.brewFirstDripTime?.setTime(
        firstDripSeconds,
        firstDripMilliseconds,
      );
      this.brewComponent.brewFirstDripTime?.changeEvent();
    }

    // A GM rating of 0 means 'not rated', keep the rating of the brew then
    if (shotData.rating > 0) {
      // Scale the GM rating (1-5 stars) proportionally to the maximum rating and step
      const minRating = -1;
      const maxRating = this.settings.brew_rating;
      const step = this.settings.brew_rating_steps;

      const ratio = Math.min(Math.max(shotData.rating, 0), 5) / 5;
      const scaledValue = ratio * maxRating;
      let rating: number;
      if (step > 0) {
        // Snap to the nearest step relative to minRating (-1)
        const stepsFromMin = Math.round((scaledValue - minRating) / step);
        const snapped = minRating + stepsFromMin * step;
        // Clamp between minRating and maxRating
        rating = Math.min(Math.max(snapped, minRating), maxRating);
      } else {
        rating = scaledValue;
      }

      this.brewComponent.data.rating = parseFloat(rating.toFixed(4));
      this.brewComponent.changedRating();
    }

    this.brewComponent.measured.add('brew_time');
    this.brewComponent.timer?.setTime(shotData.duration / 1000, 0);
    this.brewComponent.timer?.changeEvent();

    this.brewComponent.brewBrewingGraphEl.showShot(newBrewFlow);

    (
      this.data.preparationDeviceBrew.params as GaggimateParams
    ).chosenProfileName = shotData.profile;
    (
      this.data.preparationDeviceBrew.params as GaggimateParams
    ).chosenProfileId = shotData.profileId;
    (this.data.preparationDeviceBrew.params as GaggimateParams).shotId =
      shotData.id;
    // The timestamp is stored to be able to verify the shot id later, see GaggimateParams
    (this.data.preparationDeviceBrew.params as GaggimateParams).shotTimestamp =
      shotData.timestamp;
  }

  public getPreparationDeviceType() {
    if (this.preparationDevice instanceof XeniaDevice) {
      return PreparationDeviceType.XENIA;
    } else if (this.preparationDevice instanceof MeticulousDevice) {
      return PreparationDeviceType.METICULOUS;
    } else if (this.preparationDevice instanceof SanremoYOUDevice) {
      return PreparationDeviceType.SANREMO_YOU;
    } else if (this.preparationDevice instanceof Move2Device) {
      return PreparationDeviceType.MOVE2;
    } else if (this.preparationDevice instanceof GaggimateDevice) {
      return PreparationDeviceType.GAGGIMATE;
    }
    return PreparationDeviceType.NONE;
  }

  public preparationDeviceConnected(): boolean {
    return preparationDeviceConnected(
      this.preparationDevice,
      this.data.preparationDeviceBrew.type,
    );
  }

  public preinfusionPauseStartBlur() {
    const params = this.data.preparationDeviceBrew.params as Move2Params;
    if (
      params?.preinfusionPauseStart !== undefined &&
      params.preinfusionPauseStart !== null
    ) {
      let val = params.preinfusionPauseStart;
      if (typeof val === 'string') {
        val = parseFloat((val as string).replace(/,/g, '.'));
      }
      if (!isNaN(val)) {
        // Truncate to one decimal place, e.g. 2.98 -> 2.9
        val = Math.floor(val * 10) / 10;
        if (val < 0.1) {
          val = 0.1;
        } else if (val > 30) {
          val = 30;
        }
        params.preinfusionPauseStart = val;
      } else {
        params.preinfusionPauseStart = 0.1;
      }
      this.publishTargets();
    }
  }

  public preinfusionPauseTimeBlur() {
    const params = this.data.preparationDeviceBrew.params as Move2Params;
    if (
      params?.preinfusionPauseTime !== undefined &&
      params.preinfusionPauseTime !== null
    ) {
      let val = params.preinfusionPauseTime;
      if (typeof val === 'string') {
        val = parseFloat((val as string).replace(/,/g, '.'));
      }
      if (!isNaN(val)) {
        // Truncate to one decimal place, e.g. 2.98 -> 2.9
        val = Math.floor(val * 10) / 10;
        if (val < 0.1) {
          val = 0.1;
        } else if (val > 30) {
          val = 30;
        }
        params.preinfusionPauseTime = val;
      } else {
        params.preinfusionPauseTime = 0.1;
      }
      this.publishTargets();
    }
  }

  public checkXeniaScripts() {
    setTimeout(() => {
      if (this.data.preparationDeviceBrew.params.scriptStartId === 0) {
        this.data.preparationDeviceBrew.params.scriptAtFirstDripId = 0;
        this.data.preparationDeviceBrew.params.scriptAtWeightReachedId = 0;
        this.publishTargets();
      }
    }, 50);
  }

  protected SanremoYOUMode = SanremoYOUMode;
}
