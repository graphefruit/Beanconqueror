import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  Input,
  OnDestroy,
  OnInit,
  output,
  signal,
  Type,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { downloadOutline, informationCircleOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import {
  BrewImportSheetComponent,
  ShotImportChoice,
} from '../../../app/brew/brew-import-sheet/brew-import-sheet.component';
import {
  gaggimateLoader,
  gaggiuinoLoader,
  meticulousLoader,
  ShotLoader,
} from '../../../app/brew/brew-import-sheet/shot-loaders';
import type {
  MachineConnection,
  MachineMoment,
  Measured,
  Shot,
} from '../../../brew-session/brew-session';
import type { MachineSearch } from '../../../brew-session/held-machine';
import { MachineConnections } from '../../../brew-session/machine-connections.service';
import { LAST_GENERAL_SCRIPT } from '../../../brew-session/machines/xenia';
import type { LagLesson } from '../../../brew-session/rules/lag-lesson';
import { MACHINE_CAPABILITIES } from '../../../brew-session/rules/machine-capabilities';
import type { ClockTime } from '../../../brew-session/rules/timer-status';
import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { PreparationDeviceBrew } from '../../../classes/brew/preparationDeviceBrew';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { BluetoothPreparationDevice } from '../../../classes/preparationDevice/bluetoothPreparationDevice';
import {
  GaggimateDevice,
  GaggimateParams,
} from '../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import {
  GaggiuinoDevice,
  GaggiuinoParams,
} from '../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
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
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { AppNumberPipe } from '../../../pipes/app-number';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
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
import { hasBeanParts } from '../../../stores/brews/brew-bean-rules';
import { takenMachine } from '../../../stores/brews/brew-draft-rules';
import {
  CHOSEN_SCRIPTS,
  recordedOnXenia,
} from '../../../stores/brews/brew-form-rules';
import { BrewPrefillStore } from '../../../stores/brews/brew-prefill.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  hasPreparationDevice,
  MeasuredBrewField,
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
  importedBefore,
  ShotImport,
  shotImportFormat,
  ShotImportRow,
  shotImportRows,
  shotTimeOfDay,
} from '../../../stores/brews/shot-import-rules';
import { typedDecimal } from '../../../stores/core/number-text';
import {
  sanremoLag,
  withLearnedLag,
  withParams,
} from '../../../stores/preparations/machine-rules';
import {
  DeviceChange,
  PreparationCommands,
} from '../../../stores/preparations/preparation-commands';
import {
  brewStopProgram,
  ChosenStop,
  newBrewStop,
  StopProgram,
  stopWeight,
  stopWeightParam,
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

/** The values of the brew a shot import changes, kept for "Undo". */
const IMPORTED_BREW_VALUES = [
  'brew_beverage_quantity',
  'pressure_profile',
  'brew_temperature',
  'grind_size',
  'grind_weight',
  'note',
  'rating',
  'bean',
  'brew_time',
  'brew_time_milliseconds',
  'coffee_first_drip_time',
  'coffee_first_drip_time_milliseconds',
] as const satisfies readonly (keyof Brew)[];

type ImportedBrewValues = Partial<
  Pick<Brew, (typeof IMPORTED_BREW_VALUES)[number]>
>;

function clockTime(ms: number): ClockTime {
  return { seconds: Math.floor(ms / 1000), milliseconds: ms % 1000 };
}

function pickImported(_brew: Brew): ImportedBrewValues {
  return Object.fromEntries(
    IMPORTED_BREW_VALUES.map((key) => [key, _brew[key]]),
  );
}

/** Where the form shows what a machine has measured of an imported shot. */
const FIELD_OF_MEASURED: Partial<Record<keyof Measured, string>> = {
  time: 'brew_time',
  firstDrip: 'coffee_first_drip_time',
  beverage: 'brew_beverage_quantity',
  temperature: 'brew_temperature',
  profile: 'pressure_profile',
};

/** What the machine params of a brew keep of an imported shot. */
type ImportedShotParams = Record<string, unknown> & {
  chosenProfileName?: string;
  chosenProfileId?: number | string;
  shotId?: number | string;
  shotTimestamp?: number;
};

interface BeforeShotImport {
  readonly values: ImportedBrewValues;
  readonly custom: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly measured: ReadonlyMap<MeasuredBrewField, number>;
  /** No shot names one, but a reset or another brew can take it away. */
  readonly bloom: ClockTime;
  /** What was brewed or stored by then; undefined for an empty form. */
  readonly shot: Shot | undefined;
}

/** What the form shows of the machine besides its connection, taken when that is looked for and again once it is there. */
interface ShownMachine {
  readonly type: PreparationDeviceType | undefined;
  readonly deviceSet: boolean | undefined;
  /** The brew has nothing of its machine, as a stored one that was made without it. */
  readonly isWithout: boolean;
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

/** The texts of the group of a machine that is out of reach, translation keys. */
interface AwayTexts {
  readonly title: string;
  readonly titleSpoken: string;
  readonly titleParams?: { readonly machine: string };
  readonly check: string;
  readonly stop: string;
}

const AWAY_TEXTS: Partial<Record<PreparationDeviceType, AwayTexts>> = {
  [PreparationDeviceType.SANREMO_YOU]: {
    title: 'SANREMO_BREW.GROUP',
    titleSpoken: 'SANREMO_BREW.GROUP_SPOKEN',
    check: 'SANREMO_MACHINE_AWAY_CHECK',
    stop: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_AT_WEIGHT',
  },
  [PreparationDeviceType.MOVE2]: {
    title: 'SHOT_IMPORT.GROUP',
    titleSpoken: 'SHOT_IMPORT.GROUP_SPOKEN',
    titleParams: { machine: 'Move 2' },
    check: 'PREPARATION_DEVICE.TYPE_MOVE2.AWAY_CHECK',
    stop: 'PREPARATION_DEVICE.TYPE_MOVE2.STOP_AT_WEIGHT',
  },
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
  private readonly network = inject(LocalNetworkAccess);
  readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly brew = signal<Brew | undefined>(undefined);
  @Input() public set data(value: Brew) {
    this.brew.set(value);
  }
  public get data(): Brew {
    return this.brew();
  }
  @Input() public isEdit = false;
  @Input() public brewComponent: BrewBrewingComponent;

  @Input() public baristamode = false;
  /** The brew of the form runs. */
  public readonly brewRunning = input(false);
  /** Marked in the barista mode. */
  public readonly runningProgram = input<StopProgram>();
  /** See MachineAtHand. */
  public readonly moments = output<MachineMoment>();

  private readonly machine = inject(MachineConnections).open();
  private webhookAsked = false;
  /** Counts the connections begun; one that waited for the user may be outdated. */
  private connectRun = 0;
  private readonly shownMachine = signal<ShownMachine>({
    type: undefined,
    deviceSet: undefined,
    isWithout: false,
  });
  /** Undefined while the machine is looked for. For a brew that has nothing of it, it is not connected. */
  private readonly connected = computed(() => {
    const { deviceSet, isWithout } = this.shownMachine();
    const connected = this.machine.connected();
    return deviceSet === undefined ? undefined : connected && !isWithout;
  });
  private readonly targetsVersion = signal(0);
  /**
   * The machine's target values of the brew. It is the brew's own object, so
   * that the form writes into the brew; code that changes it outside a
   * template event publishes it again with publishTargets(), and so does a
   * field that the bar follows.
   */
  public readonly targets = computed(
    () => {
      this.targetsVersion();
      return this.brew()?.preparationDeviceBrew?.params as
        MachineTargets | undefined;
    },
    { equal: () => false },
  );

  /**
   * The machine the brew asks; undefined while none is connected. A Move 2
   * stays here while it is out of reach, `connection()` tells that.
   */
  public get preparationDevice(): ConnectedMachine | undefined {
    return this.machine.driver() as ConnectedMachine | undefined;
  }
  /** The machine of the method; undefined for one that has none. */
  public readonly connection = computed<MachineConnection | undefined>(() => {
    const { type, deviceSet } = this.shownMachine();
    const driver = this.machine.driver();
    return deviceSet
      ? {
          type,
          connected: this.connected(),
          driver,
          lag: (program) => {
            // What is set on the page of the machine counts in the barista mode once that is
            // closed, the lag as the weights: see baristaWeightsFromMachine().
            const { connectedPreparationDevice } = (
              this.baristamode ? driver : this.data
            ).getPreparation();
            return sanremoLag(
              connectedPreparationDevice.customParams ?? {},
              program,
              this.baristamode,
            );
          },
        }
      : undefined;
  });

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

  public preparation: Preparation = undefined;
  public settings: Settings = undefined;
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public customXeniaOptions = {
    cssClass: 'xenia-script-chooser',
  };

  public get uiPreparationDeviceConnected(): boolean | undefined {
    return this.connected();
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
  /** What the bar calls the start of a Sanremo YOU; none for another machine. */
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
  public get uiPreparationDeviceTurnedOff(): boolean {
    return this.machine.isOff();
  }

  /**
   * A machine that did not answer, or a Move 2 that went out of reach since;
   * its group says so.
   */
  protected readonly away = computed(() => {
    const { type } = this.shownMachine();
    return this.connected() === false && type ? AWAY_TEXTS[type] : undefined;
  });
  /**
   * The stop the brew starts with, which its group keeps in sight. A Sanremo
   * YOU that only records is not stopped.
   */
  protected readonly awayStop = computed(() =>
    this.shownMachine().type === PreparationDeviceType.MOVE2 ||
    this.sanremoGroup().control
      ? this.targets()?.stopAtWeight
      : undefined,
  );
  /**
   * "Connect again" of the Move 2, whose driver can. Not while the brew runs:
   * the driver tries by itself, and the stop goes to the machine it holds.
   */
  protected readonly canConnectAgain = computed(
    () =>
      this.shownMachine().type === PreparationDeviceType.MOVE2 &&
      !this.brewRunning(),
  );
  protected readonly isLookedFor = this.machine.isLookedFor;
  private readonly awayGroup = viewChild<ElementRef<HTMLElement>>('awayGroup');
  private readonly move2Title =
    viewChild<ElementRef<HTMLElement>>('move2Title');

  /** Whether this brew takes its stop from the machine page (a new brew). */
  private startsStop = false;
  /**
   * The weight the app set, to tell whether the user changed it since. It stays
   * with the machine settings it is in, which the form sets aside for a method
   * without their machine and takes up again.
   */
  private readonly startedWeights = new WeakMap<
    PreparationDeviceBrew,
    number | undefined
  >();
  private get startedWeight(): number | undefined {
    return this.startedWeights.get(this.data.preparationDeviceBrew);
  }
  private set startedWeight(weight: number | undefined) {
    this.startedWeights.set(this.data.preparationDeviceBrew, weight);
  }

  constructor() {
    addIcons({ downloadOutline, informationCircleOutline });
    this.machine.moments$
      .pipe(takeUntilDestroyed())
      .subscribe((moment) => this.moments.emit(moment));
    this.machine.reach$.pipe(takeUntilDestroyed()).subscribe((isThere) => {
      // The form stays as it is, whether the brew runs or is finished.
      if (isThere) {
        this.showMove2Back();
      } else {
        this.sayAway('SANREMO_MACHINE_AWAY_TITLE');
      }
    });
  }

  /** Keeps the weight typed for a program in the barista mode, once its field is left. */
  public async baristaModeWeightChanged(program: StopProgram): Promise<void> {
    const param = stopWeightParam('barista', program);
    const weight: unknown = this.data.preparationDeviceBrew?.params?.[param];
    await this.changeStoredMachine((device) =>
      withParams(device, { [param]: weight }),
    );
  }

  /** Keeps the lag a barista shot taught its program. */
  public async setResidualLagTimeByProgram(
    program: number,
    lesson: LagLesson,
  ): Promise<void> {
    await this.changeStoredMachine((device) =>
      withLearnedLag(device, program, lesson),
    );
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
    this.takeStoredPreparation();
    const stored = (this.preparation?.connectedPreparationDevice
      ?.customParams ?? {}) as Record<string, unknown>;
    params.stopAtWeightP1 = stopWeight(stored, 'barista', 'P1');
    params.stopAtWeightP2 = stopWeight(stored, 'barista', 'P2');
    params.stopAtWeightP3 = stopWeight(stored, 'barista', 'P3');
    params.stopAtWeightM = stopWeight(stored, 'barista', 'M');
    this.publishTargets();
  }

  /**
   * Changes the machine as it is stored then, not as it was read: its page can
   * be open over the barista mode, and what that stored must stay.
   */
  private async changeStoredMachine(change: DeviceChange): Promise<void> {
    const { uuid } = this.preparation.config;
    await storedOrReported(this.uiAlert, () =>
      this.injector.get(PreparationCommands).saveConnectedDevice(uuid, change),
    );
    this.takeStoredPreparation();
  }

  /** The next shot is stopped with the lag stored now, also by the machine page. */
  private takeStoredPreparation(): void {
    this.preparation = this.data.getPreparation() ?? this.preparation;
    this.machine.useMethod(this.preparation);
  }

  protected publishTargets(): void {
    this.targetsVersion.update((version) => version + 1);
  }

  private setUIParams(): void {
    this.publishTargets();
    this.shownMachine.set({
      type: this.getDataPreparationDeviceType(),
      deviceSet: this.hasAPreparationDeviceSet(),
      isWithout:
        this.data.preparationDeviceBrew.type === PreparationDeviceType.NONE,
    });
  }

  private deviceOf<T extends ConnectedMachine>(
    kind: new (...args: never[]) => T,
  ): T | undefined {
    const device = this.machine.driver();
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
    const params = this.data.preparationDeviceBrew?.params as
      SanremoYOUParams | undefined;
    if (params?.selectedMode === SanremoYOUMode.LISTENING) {
      if (params.stopAtWeight !== 0) {
        // Off, but not by the user: the next program starts with its own weight.
        params.stopAtWeight = 0;
        this.startedWeight = 0;
      }
      this.publishTargets();
    }
    this.machine.tellReady();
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
    const run = ++this.connectRun;
    await this.disconnectCurrentDevice();
    this.startsStop = !this.isEdit && !this.baristamode && !repeat;
    // New settings have none yet; they take theirs while the machine connects.
    const weightBefore = this.formWeight();
    if (weightBefore !== 0) {
      // A weight the form had already stays, 0 g only when the user typed it.
      this.startedWeight = undefined;
    }
    this.preparation = this.data.getPreparation();
    // While its machine is checked, the new method shows it as not connected
    // rather than the state of the previous method's machine.
    this.setUIParams();
    const connectedDevice: PreparationDevice =
      this.uiPreparationHelper.getConnectedDevice(this.preparation);
    const allowed = await this.mayConnect(connectedDevice);
    // The form was left, or has another method, while the user was asked.
    if (run !== this.connectRun) {
      return;
    }
    const search = allowed
      ? await this.connectMachine(connectedDevice, _brew)
      : undefined;
    if (search?.isGivenBack) {
      // The form was left, or another search has begun and says itself how that goes.
      return;
    }
    const { type, params } = this.data.preparationDeviceBrew;
    if (
      weightBefore === undefined &&
      this.formWeight() === 0 &&
      !brewStopProgram(type, params.selectedMode)
    ) {
      // New settings in a mode without a stop of its own, as "record only": off,
      // but not by the user.
      this.startedWeight = 0;
    }
    this.setUIParams();
    search?.settle();
    // One refusal is told once, not for the machine and the webhook.
    if (allowed) {
      void this.askForWebhook();
    }
  }

  /** Undefined where the method has none, or where the form was left: it follows its method a moment later. */
  private async connectMachine(
    driver: PreparationDevice | undefined,
    _brew: Brew,
  ): Promise<MachineSearch | undefined> {
    const search =
      driver && this.machine.look({ method: this.preparation, driver });
    if (search) {
      try {
        await this.instanceConnectedDevice(search, driver, _brew);
      } catch (error) {
        this.uiLog.error('Preparation device could not be connected', error);
        search.drop();
        await this.uncover(search);
        this.reportNotConnected();
      }
    }
    return search;
  }

  private mayConnect(device: PreparationDevice | undefined): Promise<boolean> {
    return !device || device instanceof BluetoothPreparationDevice
      ? Promise.resolve(true)
      : this.network.allowedOrTold(
          this.preparation.connectedPreparationDevice.url,
          'unasked',
        );
  }

  /**
   * The webhook stops the shot, when it is too late for a question: it comes
   * with the form. A refusal is told once, not again with every method.
   */
  private async askForWebhook(): Promise<void> {
    const { active, url } = this.settings?.brew_by_weight_webhook ?? {};
    if (this.isEdit || this.preparationDeviceConnected()) {
      return;
    }
    const run = this.connectRun;
    const wanted = () =>
      run === this.connectRun && !this.brewComponent?.timer?.isTimerRunning();
    if (active && url && !this.webhookAsked && wanted()) {
      this.webhookAsked = true;
      await this.network.allowedOrTold(url, 'unasked', wanted);
    }
  }

  private async instanceConnectedDevice(
    search: MachineSearch,
    connectedDevice: PreparationDevice,
    _brew: Brew,
  ): Promise<void> {
    if (connectedDevice instanceof XeniaDevice) {
      await this.instanceXeniaPreparationDevice(search, connectedDevice, _brew);
    } else if (connectedDevice instanceof MeticulousDevice) {
      await this.instanceMeticulousPreparationDevice(
        search,
        connectedDevice,
        _brew,
      );
    } else if (connectedDevice instanceof SanremoYOUDevice) {
      await this.instanceSanremoYOUPreparationDevice(search, _brew);
    } else if (connectedDevice instanceof GaggiuinoDevice) {
      await this.instanceGaggiuinoPreparationDevice(search);
    } else if (connectedDevice instanceof Move2Device) {
      await this.instanceMove2PreparationDevice(search, _brew);
    } else if (connectedDevice instanceof GaggimateDevice) {
      await this.instanceGaggimatePreparationDevice(search);
    }
  }

  private reportNotConnected(): void {
    const message = NOT_CONNECTED_MESSAGE[this.getDataPreparationDeviceType()];
    if (message) {
      void this.uiAlert.showMessage(message, 'CARE', 'OK', true);
    }
  }

  /** The search whose message covers the form. */
  private covering: MachineSearch | undefined;

  private cover(search: MachineSearch, message?: string): Promise<void> {
    this.covering = search;
    return this.uiAlert.showLoadingSpinner(message);
  }

  /**
   * Another search can have begun meanwhile: its message stays until that is over, and takes the
   * one of this along. A driver that was let go may never answer, so nobody waits for that one.
   */
  private async uncover(search: MachineSearch): Promise<void> {
    const { covering } = this;
    if (!covering || covering === search || covering.isGivenBack) {
      this.covering = undefined;
      await this.uiAlert.hideLoadingSpinner();
    }
  }

  /** A message covers the form until the machine has answered. Resolves whether the brew has it then. */
  private async findBelowMessage(
    search: MachineSearch,
    message?: string,
  ): Promise<boolean> {
    await this.cover(search, message);
    const isThere = await search.find();
    if (!isThere) {
      search.giveUp();
    }
    await this.uncover(search);
    if (search.isGivenBack) {
      // The form was left, or another method chosen, before the machine answered.
      return false;
    }
    if (isThere) {
      search.take();
    } else {
      this.reportNotConnected();
    }
    return isThere;
  }

  private async instanceXeniaPreparationDevice(
    search: MachineSearch,
    xenia: XeniaDevice,
    _brew: Brew = null,
  ) {
    // Where the check itself breaks off, the machine counts as there.
    let isThere = true;
    try {
      await this.cover(
        search,
        'PREPARATION_DEVICE.TYPE_XENIA.CHECKING_CONNECTION_TO_PORTAFILTER',
      );
      isThere = await search.find();
    } catch (ex) {
      this.uiLog.warn('Xenia - connection check failed', ex);
    }
    if (!isThere && !search.isGivenBack) {
      void this.uiAlert.showMessage(
        'PREPARATION_DEVICE.TYPE_XENIA.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
    if (!isThere || search.isGivenBack) {
      await this.uncover(search);
      return;
    }

    search.take();
    await this.uiAlert.setLoadingSpinnerMessage(
      'PREPARATION_DEVICE.TYPE_XENIA.GRABING_SCRIPTS',
      true,
    );
    const areScriptsKnown = await this.loadScripts(search);
    try {
      // We didn't set any data yet
      if (
        !search.isGivenBack &&
        this.data.preparationDeviceBrew.type === PreparationDeviceType.NONE
      ) {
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
            if (areScriptsKnown) {
              this.resetMissingScripts(xenia);
            }
          } else {
            this.data.preparationDeviceBrew.type = PreparationDeviceType.XENIA;
            this.data.preparationDeviceBrew.params = new XeniaParams();
            // Atleast set xenia, reset is not needed
          }
          this.startStop();
        }
      }
      if (!areScriptsKnown && !search.isGivenBack) {
        this.nameScriptsByNumber(xenia);
      }
    } catch (ex) {
      this.uiLog.error('Xenia - settings of the brew could not be set', ex);
    }

    await this.uncover(search);
  }

  /** Resolves whether the machine has told which scripts it has. */
  private async loadScripts(search: MachineSearch): Promise<boolean> {
    try {
      await search.read();
      return true;
    } catch (ex) {
      this.uiLog.warn('Xenia - could not load scripts', ex);
      if (!search.isGivenBack) {
        void this.uiToast.showErrorToast(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPTS_COULD_NOT_BE_LOADED',
        );
      }
      return false;
    }
  }

  /** The last brew can have chosen a script that the machine does not have any more. */
  private resetMissingScripts(xenia: XeniaDevice): void {
    const params = this.data.preparationDeviceBrew.params as XeniaParams;
    const missing = CHOSEN_SCRIPTS.filter(
      (script) =>
        params[script] > LAST_GENERAL_SCRIPT &&
        !xenia.scriptList.some(({ INDEX }) => INDEX === params[script]),
    );
    if (missing.length === 0) {
      return;
    }
    for (const script of missing) {
      params[script] = 0;
    }
    void this.uiAlert.showMessage(
      'PREPARATION_DEVICE.TYPE_XENIA.ERROR_NOT_ALL_SCRIPTS_FOUND',
      'CARE',
      undefined,
      true,
    );
  }

  /**
   * Without its list nobody knows which scripts the machine has. Those the brew has chosen
   * stay so, and the form and the note call them by their numbers.
   */
  private nameScriptsByNumber(xenia: XeniaDevice): void {
    const params: Partial<XeniaParams> =
      this.data.preparationDeviceBrew.params ?? {};
    const chosen = CHOSEN_SCRIPTS.map((script) => params[script]);
    const own = [...new Set(chosen)].filter((id) => id > LAST_GENERAL_SCRIPT);
    const translate = this.injector.get(TranslateService);
    xenia.mapScriptsAndSaveTemp({
      index_list: own,
      title_list: own.map(
        (number) =>
          translate.instant('PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_BY_NUMBER', {
            number,
          }) as string,
      ),
    });
  }

  /**
   * Sets the stop of a new brew from the machine page: its fixed value, or
   * the stop of the last brew with the bean or of the last brew. Nothing for
   * an edited or repeated brew, the barista mode, or a mode the app does not
   * stop (listening, a place).
   */
  private startStop(): void {
    if (!this.startsStop) {
      return;
    }
    const preparation = this.data.getPreparation();
    const stop = newBrewStop(
      {
        bean: this.data.bean ?? '',
        preparation: preparation?.config?.uuid,
        machine: this.data.preparationDeviceBrew,
        customParams:
          preparation?.connectedPreparationDevice?.customParams ?? {},
      },
      (uuid) =>
        this.injector
          .get(BrewUsageStore)
          .storedBrewsOf('method_of_preparation', uuid),
    );
    if (stop === 'form') {
      this.startedWeight = this.formWeight();
    } else if (stop) {
      this.setStop(stop);
    }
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

  /**
   * The brew begins. A stored one is of the machine from now on that it is recorded on. The other
   * machines have written that as they connected.
   */
  public brewBegins(): void {
    const { type } = this.data.preparationDeviceBrew;
    if (
      this.deviceOf(XeniaDevice) &&
      type !== PreparationDeviceType.XENIA &&
      type !== PreparationDeviceType.NONE
    ) {
      this.data.preparationDeviceBrew = recordedOnXenia(
        this.data.preparationDeviceBrew,
      );
      this.publishTargets();
    }
  }

  /** The bean of a new brew was chosen: "Per bean" starts from its last brew. */
  public beanChanged(): void {
    this.restartStop();
  }

  /**
   * Another program or bean follows with its own start, unless the user
   * changed the weight. 0 g counts as well: it means no stop.
   */
  private restartStop(): void {
    if (this.formWeight() === this.startedWeight) {
      this.startStop();
    }
  }

  /** Resolves in a turn of its own: the form goes on with what it has begun before the next machine is named. */
  private disconnectCurrentDevice(): Promise<void> {
    this.machine.giveBack();
    return Promise.resolve();
  }

  public ngOnDestroy(): void {
    this.connectRun++;
    this.machine.dispose();
  }

  /**
   * The machine settings of the newest brew that used this kind of machine. A
   * copy: the form changes them, and the stored brews are the live data.
   */
  private lastDeviceBrew(
    type: PreparationDeviceType,
  ): PreparationDeviceBrew | undefined {
    const newest = this.injector
      .get(BrewPrefillStore)
      .index()
      .byMachine.get(type);
    return (
      newest &&
      takenMachine(this.uiHelper.cloneData(newest.brew.preparationDeviceBrew))
    );
  }

  private async instanceMove2PreparationDevice(
    search: MachineSearch,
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

    // Not searched for all the time the form is open: the user is told, and
    // "Connect again" asks for it.
    await this.findBelowMessage(
      search,
      'PREPARATION_DEVICE.TYPE_MOVE2.TRYING_ESTABLISHING_CONNECTION',
    );
  }

  /** The group shows the state without a word; a screen reader hears it. */
  private sayAway(_state: string): void {
    const texts = this.away();
    if (!texts) {
      return;
    }
    const translate = this.injector.get(TranslateService);
    const machine = translate.instant(
      texts.titleSpoken,
      texts.titleParams,
    ) as string;
    this.injector
      .get(Announcer)
      .announce(`${machine}, ${translate.instant(_state) as string}`);
  }

  /**
   * "Connect again": a new connection as on opening the form, but the form
   * stays free meanwhile and the settings of the brew stay. The form holds the
   * machine from the tap on, as after a loss: a brew that starts meanwhile
   * asks it for the shot and tells when that did not start.
   */
  protected async connectAgain(): Promise<void> {
    if (this.isLookedFor()) {
      return;
    }
    const machine = this.uiPreparationHelper.getConnectedDevice(
      this.preparation,
    );
    if (!(machine instanceof Move2Device)) {
      return;
    }
    this.sayAway('PREPARATION_MACHINE_STATE_CHECKING');
    const search = this.machine.lookAgain({
      method: this.preparation,
      driver: machine,
    });
    const isThere = await search.find();
    if (search.isGivenBack) {
      // Another method was chosen meanwhile, or the form was left.
      return;
    }
    search.settle(isThere);
    if (!isThere) {
      this.sayAway('SANREMO_MACHINE_AWAY_TITLE');
      return;
    }
    this.showMove2Back();
    const focused = document.activeElement;
    if (
      focused === document.body ||
      this.awayGroup()?.nativeElement.contains(focused)
    ) {
      // The row that was tapped goes with its group; iOS gives it no focus.
      focusAfterRender(this.injector, () => this.move2Title()?.nativeElement);
    }
  }

  private showMove2Back(): void {
    this.setUIParams();
    this.uiToast.showInfoToast(
      'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
    );
  }

  private async instanceMeticulousPreparationDevice(
    search: MachineSearch,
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
          this.data.preparationDeviceBrew = takenMachine(
            this.uiHelper.cloneData(_brew.preparationDeviceBrew),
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

    const isThere = await search.find();
    if (search.isGivenBack) {
      return;
    }
    if (!isThere) {
      this.reportNotConnected();
      return;
    }
    search.take();
    await search.read();
    if (search.isGivenBack) {
      return;
    }

    /**Check if this profile is still existing, if yes, preset, if not cancel**/
    const profileFound = connectedDevice
      .getProfiles()
      .find(
        (e) => e.id === this.data.preparationDeviceBrew.params.chosenProfileId,
      );
    if (profileFound) {
      //Everything great
    } else {
      //Revert to zero
      this.data.preparationDeviceBrew.params.chosenProfileId = '';
    }
  }

  private async instanceGaggiuinoPreparationDevice(search: MachineSearch) {
    if (
      this.data.preparationDeviceBrew.type !==
        PreparationDeviceType.GAGGIUINO ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.GAGGIUINO;
      this.data.preparationDeviceBrew.params = new GaggiuinoParams();
    }

    await this.findBelowMessage(search);
  }

  private async instanceSanremoYOUPreparationDevice(
    search: MachineSearch,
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

    if (!(await this.findBelowMessage(search))) {
      return;
    }
    if (this.baristamode === true) {
      this.data.preparationDeviceBrew.params.selectedMode =
        SanremoYOUMode.LISTENING_AND_CONTROLLING;
      this.machine.tellReady();

      this.baristaWeightsFromMachine();
    } else if (
      this.data.preparationDeviceBrew.params.selectedMode ===
      SanremoYOUMode.SLOT_CONTROLLING
    ) {
      void this.loadSanremoNames();
    }
  }

  private async instanceGaggimatePreparationDevice(search: MachineSearch) {
    if (
      this.data.preparationDeviceBrew.type !==
        PreparationDeviceType.GAGGIMATE ||
      !this.data.preparationDeviceBrew.params
    ) {
      this.data.preparationDeviceBrew.type = PreparationDeviceType.GAGGIMATE;
      this.data.preparationDeviceBrew.params = new GaggimateParams();
    }

    await this.findBelowMessage(search);
  }

  /** The bar offers to import a shot as its main button. */
  public readonly importOffered = computed(() => {
    // Read for its signal: it tells when the plain settings of the brew change.
    this.targets();
    return (
      this.preparationDeviceConnected() &&
      MACHINE_CAPABILITIES[this.shownMachine().type]?.importOnly === true
    );
  });

  /** The form before the first import, which "Undo" brings back. */
  private beforeImport: BeforeShotImport | undefined;

  /**
   * "Import brew": the sheet lists the shots of the machine and says
   * what the brew takes over; the chosen shot fills the form, which then
   * names its origin and offers to take it back.
   */
  public async importShot(): Promise<void> {
    const loader = this.shotLoader();
    if (!loader) {
      return;
    }
    const data = this.brewComponent.data;
    const machine = this.preparation?.connectedPreparationDevice
      ?.customParams as Partial<GaggimateParams> | undefined;
    const gaggimate = loader.source === 'GAGGIMATE';
    // The shot of this brew counts as well, also before it is saved.
    const brews = [data, ...this.uiBrewStorage.getAllEntries()];
    const choice = await this.openSheet<ShotImportChoice>(
      BrewImportSheetComponent,
      {
        loader,
        importedBefore: (entry: { id: number | string; timestamp: number }) =>
          importedBefore(brews, loader.source, entry.id, entry.timestamp),
        askDuplicates: !gaggimate || machine?.confirmDuplicateImport !== false,
        brew: {
          grind_size: data.grind_size,
          brew_temperature: data.brew_temperature,
          note: data.note,
          grind_weight: data.grind_weight,
          pressure_profile: data.pressure_profile,
          brew_beverage_quantity: data.brew_beverage_quantity,
          rating: data.rating,
        },
        beans: this.uiBeanStorage
          .getAllEntries()
          .filter((bean) => !bean.finished)
          .map((bean) => ({ uuid: bean.config.uuid, name: bean.name })),
        currentBean: this.uiBeanStorage.getEntryByUUID(data.bean)?.name ?? '',
        beanTaken: !hasBeanParts(data),
        askBeanAdd: !gaggimate || machine?.confirmBeanAdd !== false,
      },
    );
    if (!choice) {
      return;
    }
    const bean = choice.bean;
    const beanUuid = !bean
      ? undefined
      : 'add' in bean
        ? await this.addImportedBean(bean.add)
        : bean.uuid;
    this.applyShotImport(choice.shot, beanUuid, loader.machine);
    this.brewComponent.checkChanges();
  }

  private shotLoader(): ShotLoader | undefined {
    const threshold = this.settings.bluetooth_scale_first_drip_threshold;
    const gaggimate = this.gaggimate();
    if (gaggimate) {
      const machine = this.preparation?.connectedPreparationDevice
        ?.customParams as Partial<GaggimateParams> | undefined;
      const imported = this.data.preparationDeviceBrew?.params as
        Partial<GaggimateParams> | undefined;
      return gaggimateLoader(gaggimate, {
        threshold,
        targetTemperature: machine?.useTargetTemperature === true,
        maxRating: this.settings.brew_rating,
        step: this.settings.brew_rating_steps,
        importedId: imported?.shotId ?? 0,
        importedTimestamp: imported?.shotTimestamp ?? 0,
      });
    }
    const gaggiuino = this.gaggiuino();
    if (gaggiuino) {
      return gaggiuinoLoader(gaggiuino, threshold);
    }
    const meticulous = this.meticulous();
    return meticulous ? meticulousLoader(meticulous, threshold) : undefined;
  }

  /** Adds the bean the machine names; without it the brew keeps its bean. */
  private async addImportedBean(_name: string): Promise<string | undefined> {
    try {
      await this.uiAlert.showLoadingSpinner('ADD_BEAN');
      const added = await this.uiBeanStorage.addAndConfirm(
        Object.assign(new Bean(), { name: _name }),
      );
      const bean = added.entry as Bean | undefined;
      return added.saved ? bean?.config.uuid : undefined;
    } catch (error) {
      this.uiLog.error('Shot import - bean could not be added', error);
      return undefined;
    } finally {
      await this.uiAlert.hideLoadingSpinner();
    }
  }

  /**
   * Fills the form with the shot. Values the machine does not give stay as
   * they were; the time of the shot and the measured quantity are kept on
   * saving, also when their fields are off.
   */
  private applyShotImport(
    _shot: ShotImport,
    _bean: string | undefined,
    _machine: string,
  ): void {
    const form = this.brewComponent;
    form.makeRoomForShot();
    const data = form.data;
    const params = this.data.preparationDeviceBrew.params as ImportedShotParams;
    if (this.beforeImport) {
      // Another shot replaces the first: nothing of the first one stays.
      this.restoreBeforeImport(this.beforeImport, this.isBloomTyped());
    } else {
      this.beforeImport = {
        values: pickImported(data),
        custom: form.customCreationDate,
        params: { ...params },
        measured: new Map(form.measured),
        bloom: {
          seconds: data.coffee_blooming_time ?? 0,
          milliseconds: data.coffee_blooming_time_milliseconds ?? 0,
        },
        shot: form.shotSoFar(),
      };
    }
    const measured = this.measuredOf(_shot);
    form.showShot({ measured, flow: _shot.flow });
    const taken = new Set(
      (Object.keys(measured) as (keyof Measured)[]).map(
        (name) => FIELD_OF_MEASURED[name],
      ),
    );
    const take = (field: string, apply: () => void, given: boolean) => {
      if (given) {
        apply();
        taken.add(field);
      }
    };
    take(
      'grind_size',
      () => (data.grind_size = _shot.grindSize),
      _shot.grindSize !== undefined,
    );
    take(
      'grind_weight',
      () => (data.grind_weight = _shot.grindWeight),
      _shot.grindWeight !== undefined && !form.keepsBeanParts('machine dose'),
    );
    take('note', () => (data.note = _shot.notes), _shot.notes !== undefined);
    take(
      'bean_type',
      () => (data.bean = _bean),
      _bean !== undefined && !form.keepsBeanParts('machine bean'),
    );
    take(
      'rating',
      () => {
        data.rating = _shot.rating;
        form.changedRating();
      },
      _shot.rating !== undefined,
    );
    take(
      'set_custom_brew_time',
      () =>
        (form.customCreationDate = moment.unix(_shot.timestamp).toISOString()),
      _shot.timestamp > 0,
    );
    if (measured.firstDrip) {
      form.showFirstDrip(measured.firstDrip);
    }

    // The Meticulous starts its own profile; its history names another.
    if (_shot.source !== 'METICULOUS') {
      params.chosenProfileName = _shot.profile;
      params.chosenProfileId = _shot.profileId;
    }
    params.shotId = _shot.id;
    params.shotTimestamp = _shot.timestamp;
    this.publishTargets();

    const lang = this.injector.get(TranslateService).getCurrentLang() ?? 'en';
    form.shotImport.set({
      machine: _machine,
      time: shotTimeOfDay(_shot.timestamp, lang),
      rows: [
        ...shotImportRows(
          _shot,
          this.beforeImport?.values ?? {},
          shotImportFormat(lang),
        ).filter((row) => taken.has(row.field)),
        ...(taken.has('bean_type') ? [this.importedBeanRow(_bean)] : []),
      ],
    });
  }

  /** What the machine does not tell, or the form does not show, is none of the brew. */
  private measuredOf({
    beverageQuantity,
    firstDripMs,
    ms,
    profile,
    temperature,
  }: ShotImport): Measured {
    return {
      time: clockTime(ms),
      ...(firstDripMs !== undefined && { firstDrip: clockTime(firstDripMs) }),
      ...(beverageQuantity > 0 && { beverage: beverageQuantity }),
      ...(temperature !== undefined && { temperature }),
      ...(profile !== '' && this.isProfileParameterActive() && { profile }),
    };
  }

  /** The bean the import set, named at its field like the other values. */
  private importedBeanRow(_bean: string): ShotImportRow {
    const value = this.uiBeanStorage.getEntryByUUID(_bean)?.name ?? '';
    const before =
      this.uiBeanStorage.getEntryByUUID(this.beforeImport?.values.bean)?.name ??
      '';
    return {
      field: 'bean_type',
      label: 'BREW_DATA_BEAN_TYPE',
      value,
      ...(before !== '' && before !== value ? { before } : {}),
    };
  }

  /** "Undo" of the origin line: the form as before the first import. Returns whether it is. */
  public undoShotImport(): boolean {
    const before = this.beforeImport;
    const form = this.brewComponent;
    if (!before) {
      return false;
    }
    // Another brew can have begun since, or be about to.
    form.makeRoomForShot();
    const isBloomTyped = this.isBloomTyped();
    this.beforeImport = undefined;
    if (before.shot) {
      form.showShot(before.shot);
    } else {
      form.showNoShot({
        seconds: before.values.brew_time ?? 0,
        milliseconds: before.values.brew_time_milliseconds ?? 0,
      });
    }
    // Only now: what somebody had changed goes over what was measured of that shot.
    this.restoreBeforeImport(before, isBloomTyped);
    form.shotImport.set(undefined);
    form.checkChanges();
    return true;
  }

  /** The bloom time in the form is not the one that was taken in the brew here. */
  private isBloomTyped(): boolean {
    const { data } = this.brewComponent;
    const taken = this.brewComponent.shotSoFar()?.measured.bloom?.seconds;
    return data.coffee_blooming_time > 0 && data.coffee_blooming_time !== taken;
  }

  /**
   * Puts the values of the form back as they were before the first import, but for a bloom time
   * that somebody has typed since.
   */
  private restoreBeforeImport(
    before: BeforeShotImport,
    keepsBloom: boolean,
  ): void {
    const form = this.brewComponent;
    Object.assign(form.data, before.values);
    form.changedRating();
    form.customCreationDate = before.custom;
    const params = this.data.preparationDeviceBrew.params as ImportedShotParams;
    for (const key of Object.keys(params)) {
      if (!(key in before.params)) {
        delete params[key];
      }
    }
    Object.assign(params, before.params);
    this.publishTargets();
    form.measured.clear();
    before.measured.forEach((value, field) => form.measured.set(field, value));
    form.showFirstDrip({
      seconds: before.values.coffee_first_drip_time ?? 0,
      milliseconds: before.values.coffee_first_drip_time_milliseconds ?? 0,
    });
    if (!keepsBloom) {
      const { seconds, milliseconds } = before.bloom;
      // The field can be hidden, and writes nothing then.
      form.data.coffee_blooming_time = seconds;
      form.data.coffee_blooming_time_milliseconds = milliseconds;
      form.showBloomTime(before.bloom);
    }
  }

  private preparationDeviceConnected(): boolean {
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
        // The number field has read the grouping already.
        val = typedDecimal(val);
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
        // The number field has read the grouping already.
        val = typedDecimal(val);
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
