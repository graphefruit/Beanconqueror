import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Injector,
  Input,
  OnInit,
  Output,
  output,
  runInInjectionContext,
  signal,
  untracked,
  ViewChild,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonButton,
  IonCard,
  IonCol,
  IonGrid,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRange,
  IonRow,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addCircleOutline,
  analyticsOutline,
  download,
  downloadOutline,
  expandOutline,
  globeOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';
import {
  interval,
  lastValueFrom,
  map,
  Subject,
  Subscription,
  takeWhile,
  tap,
} from 'rxjs';

import { BrewPopoverExtractionComponent } from 'src/app/brew/brew-popover-extraction/brew-popover-extraction.component';
import { RefractometerDevice } from 'src/classes/devices/refractometerBluetoothDevice';
import { BeanModalSelectComponent } from '../../../app/beans/bean-modal-select/bean-modal-select.component';
import { BrewBeverageQuantityCalculatorComponent } from '../../../app/brew/brew-beverage-quantity-calculator/brew-beverage-quantity-calculator.component';
import { BrewBrixCalculatorComponent } from '../../../app/brew/brew-brix-calculator/brew-brix-calculator.component';
import { BrewFlowComponent } from '../../../app/brew/brew-flow/brew-flow.component';
import type {
  LiveBrew,
  LiveTimer,
} from '../../../app/brew/brew-flow/live-brew';
import { BrewMaximizeControlsComponent } from '../../../app/brew/brew-maximize-controls/brew-maximize-controls.component';
import { MACHINE_TYPE_KEYS } from '../../../app/profile/devices/devices';
import { VesselFieldComponent } from '../../../app/vessel/vessel-field/vessel-field.component';
import { VesselWording } from '../../../app/vessel/vessel-wording';
import type {
  BrewEvent,
  ChosenAtMachine,
  LoadedShot,
  MachineAtHand,
  MachineMoment,
  Measured,
  Shot,
} from '../../../brew-session/brew-session';
import { openForFormerForm } from '../../../brew-session/brew-sessions.service';
import {
  modeOfFormerForm,
  type FormerFormSession,
} from '../../../brew-session/former-form';
import {
  aroundBlockGroups,
  BREW_FORM_FIELDS,
  brewFieldGroups,
  brewFieldLayout,
  EMPTY_BREW_FIELD_LAYOUT,
  firstFields,
} from '../../../brew-session/rules/brewFieldLayout';
import { storedBrewTexts } from '../../../brew-session/rules/brewSuggestions';
import { firstDripTime } from '../../../brew-session/rules/first-drip';
import {
  GraphDeviceState,
  graphDeviceStep,
} from '../../../brew-session/rules/graphDeviceStep';
import {
  lagLesson,
  LagLesson,
  stoppedByWeight,
} from '../../../brew-session/rules/lag-lesson';
import {
  chosenMachine,
  MACHINE_CAPABILITIES,
} from '../../../brew-session/rules/machine-capabilities';
import type { StopCause } from '../../../brew-session/rules/machine-stop-rules';
import {
  WEIGHED_AMOUNTS,
  weighedAmount,
  type WeighedAmount,
} from '../../../brew-session/rules/measured-weight';
import {
  isTap,
  shotStart,
  StandingTime,
  timeAtStart,
  type StartCause,
} from '../../../brew-session/rules/start-rules';
import {
  brewStart,
  NEW_TIMER_STATUS,
  type ClockTime,
} from '../../../brew-session/rules/timer-status';
import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import { BluetoothScale, sleep } from '../../../classes/devices';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { sanremoProgramNamed } from '../../../classes/preparationDevice/sanremo/sanremo-programs';
import { SanremoShotData } from '../../../classes/preparationDevice/sanremo/sanremoShotData';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { Settings } from '../../../classes/settings/settings';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { EntityPickerDirective } from '../../../directive/entity-picker.directive';
import { PickerFieldDirective } from '../../../directive/picker-field.directive';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { StarsNameDirective } from '../../../directive/stars-name.directive';
import { TransformDateDirective } from '../../../directive/transform-date';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { BREW_QUANTITY_UNITS } from '../../../enums/brews/brewQuantityTypes';
import { MILL_FUNCTION_PIPE_ENUM } from '../../../enums/mills/millFunctionPipe';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { BrewBarAction } from '../../../interfaces/brew/brew-bar';
import { IBrewBeanPart } from '../../../interfaces/brew/iBrewBeanPart';
import { IPreparationDeviceBrew } from '../../../interfaces/brew/iPreparationDeviceBrew';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { BrewFunction } from '../../../pipes/brew/brewFunction';
import { MillFunction } from '../../../pipes/mill/millFunction';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../services/hapticService/haptic.service';
import { appLanguage } from '../../../services/i18n/app-language';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import {
  brewTimeToSay,
  spokenBrewValues,
  spokenWeight,
  spokenWeightDecimals,
} from '../../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExcel } from '../../../services/uiExcel';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  brewBarButtons,
  brewBarClock,
} from '../../../stores/brews/brew-bar-rules';
import {
  beanPartsPlace,
  BeanPartWeight,
  formBeansOfParts,
  startBeanParts,
  withPartWeight,
  writeBrewBeans,
} from '../../../stores/brews/brew-bean-form-rules';
import { hasBeanParts } from '../../../stores/brews/brew-bean-rules';
import {
  NO_SCALE_TAKES,
  scaleReading,
  scaleTake,
  ScaleTakes,
  scaleTakesWithoutPart,
} from '../../../stores/brews/brew-bean-scale-rules';
import { FieldChange, Origin, Origins } from '../../../stores/brews/brew-draft';
import { changeMill } from '../../../stores/brews/brew-draft-change-rules';
import {
  brewToStartFrom,
  draftFrom,
  filledFields,
  lastBrewWith,
  valuesOfBrew,
  writeValues,
} from '../../../stores/brews/brew-draft-rules';
import { machineForMethod } from '../../../stores/brews/brew-form-rules';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import { GrindField } from '../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../stores/brews/brew-prefill.store';
import { BrewRecordings } from '../../../stores/brews/brew-recordings';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  bloomTimerShown,
  dripTimerShown,
  firstDripDetected,
  hasActivePreparationTools,
  hasChoosableWater,
  managedBrewParameters,
  MeasuredBrewField,
} from '../../../stores/brews/brew-visibility-rules';
import {
  liveRecordingRow,
  liveSources,
} from '../../../stores/brews/live-view-rules';
import {
  BrewRule,
  burrInMill,
  FoundBrew,
} from '../../../stores/brews/prefill-rules';
import {
  FormShotImport,
  withShotTime,
} from '../../../stores/brews/shot-import-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { rangePin } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState } from '../../../stores/devices/device-state';
import { activeBurrs, showsBurrChoice } from '../../../stores/mills/burr-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { styleOf } from '../../../stores/preparations/preparation-type-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { stopWeightParam } from '../../../stores/preparations/stop-weight-rules';
import {
  brewScaleStyle,
  differentRoles,
  readSetups,
} from '../../../stores/settings/scale-role-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { webhookLearns } from '../../../stores/settings/settings-rules';
import { ratingAsStars } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  beverageFromScale,
  BeverageNote,
  recentVesselUuids,
  vesselOfMethod,
} from '../../../stores/vessels/vessel-choice-rules';
import { vesselGrams } from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { BrewTimerComponent } from '../../brew-timer/brew-timer.component';
import { PhotoAddComponent } from '../../photo-add/photo-add.component';
import { SuggestionListComponent } from '../../suggestion-list/suggestion-list.component';
import { TimerComponent } from '../../timer/timer.component';
import {
  BeanPartScaleHint,
  BeanPartScaleRequest,
  BrewBeanPartsComponent,
} from '../brew-bean-parts/brew-bean-parts.component';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph/brew-brewing-graph.component';
import { liveCurves } from '../brew-brewing-graph/live-series-state';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { BrewScaleRowComponent } from '../brew-scale-row/brew-scale-row.component';
import { BrewUnusedDevicesComponent } from '../brew-unused-devices/brew-unused-devices.component';
import { FlowSeriesBuffer } from '../graph/flow-series-buffer';
import { planOfForm } from './plan-of-form';

declare var cordova;

const NO_BEAN_SCALE_TAKES: Readonly<Record<BeanPartWeight, ScaleTakes>> = {
  grind_weight: NO_SCALE_TAKES,
  bean_weight_in: NO_SCALE_TAKES,
};

/** The buttons of the bar that pass a tap on to the timer. */
const TIMER_BAR_ACTIONS: Partial<
  Record<BrewBarAction, (_timer: BrewTimerComponent) => void>
> = {
  start: (_timer) => _timer.__startTimer(),
  waitForMachine: (_timer) => _timer.__startTimer(),
  waitForScale: (_timer) => _timer.startListening(),
  finish: (_timer) => _timer.pauseTimer('button'),
  resume: (_timer) => _timer.__resumeTimer(),
  reset: (_timer) => _timer.reset(),
  tare: (_timer) => _timer.__tareScale(),
  bloom: (_timer) => _timer.bloomTime(),
  drip: (_timer) => _timer.dripTime(),
};

/** Why the time shown has to be reset before the start, by who records the brew. */
const START_LOCKED = {
  lockedByDevice: 'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
  lockedByMachine:
    'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
};

/** The field of a brew that each amount from a scale goes into. */
const FIELD_OF_AMOUNT = {
  water: 'brew_quantity',
  beverage: 'brew_beverage_quantity',
} as const satisfies Record<WeighedAmount, MeasuredBrewField>;

/** Fields built per frame when the form opens, see buildNextFields. */
const FIELDS_PER_FRAME = 2;

/** The stored entry with this uuid while it is not archived. */
function openEntry<
  E extends {
    readonly config: { readonly uuid: string };
    readonly finished: boolean;
  },
>(_entries: readonly E[], _uuid: string): E | undefined {
  return _entries.find(
    (_entry) => _entry.config.uuid === _uuid && !_entry.finished,
  );
}

/** Shared by every brew form without a stored method; it is only read. */
let noPreparation: Preparation | undefined;

@Component({
  selector: 'brew-brewing',
  templateUrl: './brew-brewing.component.html',
  styleUrls: ['./brew-brewing.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BrewScaleRowComponent,
    BrewUnusedDevicesComponent,
    FormsModule,
    NgTemplateOutlet,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    EntityPickerDirective,
    TimerComponent,
    BrewBrewingPreparationDeviceComponent,
    BrewBrewingGraphComponent,
    BrewTimerComponent,
    NgxStarsModule,
    StarsNameDirective,
    TransformDateDirective,
    PhotoAddComponent,
    TranslatePipe,
    ToFixedPipe,
    BrewFunction,
    MillFunction,
    IonCard,
    IonItem,
    IonInput,
    PickerFieldDirective,
    IonButton,
    IonIcon,
    IonSelect,
    SelectLabelDirective,
    IonLabel,
    IonRow,
    IonCol,
    IonSelectOption,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonTextarea,
    IonGrid,
    SuggestionListComponent,
    BrewBeanPartsComponent,
    VesselFieldComponent,
  ],
})
export class BrewBrewingComponent implements OnInit, AfterViewInit {
  private readonly platform = inject(Platform);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly millStore = inject(MillStore);
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly prefill = inject(BrewPrefillStore);
  private readonly announcer = inject(Announcer);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly deviceState = inject(DeviceState);
  readonly uiHelper = inject(UIHelper);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly recordings = inject(BrewRecordings);
  private readonly appClock = inject(AppClock);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly hapticService = inject(HapticService);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly beanStore = inject(BeanStore);
  private readonly vesselStore = inject(VesselStore);
  private readonly vesselWords = inject(VesselWording);
  /** The vessel was chosen in this form; the method no longer changes it. */
  private vesselChosenByHand = false;
  /** Machine data of a method chosen before, see machineForMethod. */
  private machineAside: IPreparationDeviceBrew | undefined;
  /** How the beverage quantity was taken from the scale, below its field. */
  protected readonly beverageNote = signal('');
  /** The multiple of the speech interval the brew timer reached last. */
  private spokenTimeStep: number | undefined;
  private startPressedRunning = false;
  /** The recording that gave its lesson on the lag, see markLagTaught(). */
  private lagTaughtBy: BrewFlow | undefined;

  /** Runs the brew. It is opened in ngOnInit(), as the inputs say of what kind it is. */
  protected readonly session = signal<FormerFormSession | undefined>(undefined);
  /** The session writes each sample into it, and every graph of the brew is drawn from it. */
  protected readonly chart = new FlowSeriesBuffer();
  @ViewChild('timer', { static: false }) public timer: BrewTimerComponent;
  @ViewChild('brewBrewingGraphEl', { static: false })
  public brewBrewingGraphEl: BrewBrewingGraphComponent;
  /**
   * The graph of the blocks, there as soon as a method is chosen. As a signal
   * query, a graph that comes during a check renders what hangs on it again in
   * the same check. The brew's code keeps the field above.
   */
  public readonly graph =
    viewChild<BrewBrewingGraphComponent>('brewBrewingGraphEl');
  /** A connected device sends nothing, which the graph says. */
  protected readonly deviceIsSilent = computed(
    () => Object.keys(this.session()?.silent() ?? {}).length > 0,
  );
  /** Its weight can be taken into a field. */
  protected readonly scaleConnected = computed(
    () => this.session()?.parts.scaleAtHand() === true,
  );
  protected readonly flowProfileDownloadable = computed(
    () => this.session()?.hasData() === true,
  );
  @ViewChild('brewBrewingPreparationDeviceEl', { static: false })
  public brewBrewingPreparationDeviceEl: BrewBrewingPreparationDeviceComponent;
  public readonly preparationDeviceSection = viewChild(
    'brewBrewingPreparationDeviceEl',
    { read: BrewBrewingPreparationDeviceComponent },
  );
  protected readonly machineMoments = new Subject<MachineMoment>();
  /** The machine of the method, which the part above connects. */
  protected readonly machine: MachineAtHand = {
    connection: computed(() => this.preparationDeviceSection()?.connection()),
    moments$: this.machineMoments.asObservable(),
  };

  @ViewChild('brewTemperatureTime', { static: false })
  public brewTemperatureTime: TimerComponent;
  @ViewChild('brewCoffeeBloomingTime', { static: false })
  public brewCoffeeBloomingTime: TimerComponent;
  @ViewChild('brewFirstDripTime', { static: false })
  public brewFirstDripTime: TimerComponent;
  @ViewChild('brewStars', { read: NgxStarsComponent, static: false })
  public brewStars: NgxStarsComponent;
  @ViewChild('brewMillTimer', { static: false })
  public brewMillTimer: TimerComponent;
  @ViewChild('calculatedCoffeeBrewTime', { static: false })
  public calculatedCoffeeBrewTime: ElementRef;

  @Input() public data: Brew;
  @Input() public brewTemplate: Brew;
  @Input() public brewFlowPreset: BrewFlow;

  @Input() public beanPreset: Bean;

  @Input() public loadSpecificLastPreparation: Preparation;
  @Input() public isEdit: boolean = false;

  @Input('baristamode') public baristamode: boolean = false;
  @Output() public lastShotInformation = new EventEmitter();
  public readonly baristaGraphShown = output<void>();
  /** The form has filled itself in (last brew, device, graph). */
  public readonly loaded = output<void>();
  /** The countdown after a stop has run out: the brew is to be saved. */
  public readonly automaticSave = output<void>();
  /** From a stop until its countdown is over; ended, the brew is not saved. */
  private savingCountdown: AbortController | undefined;
  /**
   * A brew ends right now as it is saved by hand. The event of its stop does not say so where
   * something else has ended the shot before that.
   */
  private endsForSaving = false;

  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  protected readonly quantityUnits = BREW_QUANTITY_UNITS;
  public settings: Settings;
  private readonly creationDate = signal('');
  /** The time that was chosen, imported or stored, ISO; empty for none. */
  public get customCreationDate(): string {
    return this.creationDate();
  }
  public set customCreationDate(value: string) {
    this.creationDate.set(value);
  }
  private readonly brewStartedAt = signal<number | undefined>(undefined);
  /** When the timer of the brew was started, in milliseconds since 1970. */
  public readonly startedAt = this.brewStartedAt.asReadonly();
  /** The time the brew would be saved with. */
  protected readonly shownCreationDate = computed(
    () =>
      this.creationDate() ||
      new Date(this.startedAt() ?? this.appClock.now()).toISOString(),
  );

  public maxBrewRating: number = 5;

  public refractometerDeviceSubscription: Subscription = undefined;

  /** The brew has another time, for the full-screen views. */
  private readonly timeTicked = new Subject<void>();
  /** The timer of the brew for the full-screen views. */
  private readonly liveTimer: LiveTimer = {
    status: computed(() => this.session()?.clock.status()),
    now: () => ({
      seconds: this.data.brew_time,
      milliseconds: this.data.brew_time_milliseconds,
    }),
    ticks$: this.timeTicked.asObservable(),
  };
  /** The brew stopped and goes on in the form: it is not about to save itself. */
  private readonly stopped = new Subject<void>();
  public maximizeFlowGraphIsShown: boolean = false;
  /** The live view is open; the form shows no second live picture then. */
  public readonly liveOpen = signal(false);
  /** It closed because the brew stopped, so it comes back when the brew goes on. */
  private liveViewReturns = false;

  public readonly storedPressureProfiles = (): string[] =>
    storedBrewTexts(this.uiBrewStorage.getAllEntries(), 'pressure_profile');
  public readonly storedCoffeeTypes = (): string[] =>
    storedBrewTexts(this.uiBrewStorage.getAllEntries(), 'coffee_type');

  protected readonly MILL_FUNCTION_PIPE_ENUM = MILL_FUNCTION_PIPE_ENUM;

  /**
   * The settings and the chosen preparation the form is laid out by. They
   * follow changes while the form is open, e.g. connecting a refractometer
   * switches TDS on.
   */
  private readonly layoutSettings = inject(SettingsStore).settings;
  /** With two scales for different roles the devices show which one the brew looks for. */
  protected readonly scaleRowShown = computed(() => {
    return !this.isEdit && differentRoles(readSetups(this.layoutSettings()));
  });
  private readonly preparations = inject(PreparationStore).entries;
  /** Undefined until the form takes the preparation of its brew. */
  private readonly preparationUuid = signal<string | undefined>(undefined);
  private readonly preparation = computed(() => {
    const uuid = this.preparationUuid();
    if (uuid === undefined) {
      return undefined;
    }
    // A brew without a stored method is laid out as with a new one, as
    // Brew.getPreparation() hands it out.
    return (
      this.preparations().find((entry) => entry.config.uuid === uuid) ??
      (noPreparation ??= new Preparation())
    );
  });
  protected readonly ratingStars = computed(() => {
    const settings = this.layoutSettings();
    return ratingAsStars(settings?.brew_rating, settings?.brew_rating_steps);
  });
  /** The graph, the preparation device and the brew flow read it as a field. */
  public choosenPreparation: Preparation = undefined;
  private readonly mill = signal<Mill>(undefined);
  public get choosenMill(): Mill {
    return this.mill();
  }
  public set choosenMill(value: Mill) {
    this.mill.set(value);
  }

  protected readonly uiHasActivePreparationTools = computed(
    () =>
      !!this.preparation() &&
      hasActivePreparationTools(this.preparation().tools),
  );
  protected readonly bloomTimerShown = computed(() =>
    this.withLayout(bloomTimerShown),
  );
  /**
   * The first drip button, only where the app does not detect the drip
   * itself; a detected time is changed by a tap on its mark in the graph.
   */
  protected readonly dripTimerShown = computed(() => {
    const weightDelivered = this.session()?.sources().clock === 'weight';
    return this.withLayout((preparation, settings) =>
      dripTimerShown(preparation, settings, weightDelivered),
    );
  });
  protected readonly espresso = computed(
    () => this.preparation()?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
  );
  // Waters and the refractometer change in storage and Bluetooth callbacks.
  protected readonly uiHasWaterEntries = signal(false);
  protected readonly uiRefractometerConnected = signal(false);
  public readonly pinFormatter = rangePin;
  private readonly language = appLanguage();
  /**
   * What the timer and the devices measured in this brew, with what stood in
   * the field before, e.g. the weight the webhook stops at. Saving keeps it,
   * also when its field is switched off.
   */
  public readonly measured = new Map<MeasuredBrewField, number>();
  /** What the session had measured as that went into the brew last. */
  private takenOver: Measured = {};

  /** The shown fields, in the configured order, with the place of the blocks. */
  protected readonly brewFields = computed(() => {
    const settings = this.layoutSettings();
    const preparation = this.preparation();
    if (!settings || !preparation) {
      return EMPTY_BREW_FIELD_LAYOUT;
    }
    return withShotTime(
      brewFieldLayout(BREW_FORM_FIELDS, settings, preparation),
      !!this.shotImport(),
    );
  });
  /** The shot imported into this brew (V5 T8); undefined without one. */
  public readonly shotImport = signal<FormShotImport | undefined>(undefined);
  /** "Imported from GaggiMate · 8:12", the first line of the form. */
  protected readonly importOrigin = computed(() => {
    const imported = this.shotImport();
    if (!imported) {
      return undefined;
    }
    return this.translate.instant(
      imported.time ? 'SHOT_IMPORT.ORIGIN' : 'SHOT_IMPORT.ORIGIN_NO_TIME',
      { machine: imported.machine, time: imported.time },
    ) as string;
  });
  /** "from GaggiMate · instead of 15" under each field the import set. */
  protected readonly importHints = computed(() => {
    const imported = this.shotImport();
    const hints: Partial<Record<string, string>> = {};
    for (const row of imported?.rows ?? []) {
      const from = this.translate.instant('SHOT_IMPORT.FROM', {
        machine: imported.machine,
      }) as string;
      hints[row.field] = row.before
        ? `${from} · ${this.translate.instant('SHOT_IMPORT.INSTEAD', { value: row.before }) as string}`
        : from;
    }
    return hints;
  });
  /** Where the beans of a brew with several are edited. */
  protected readonly beanPartsPlace = computed(() =>
    beanPartsPlace(this.brewFields()),
  );
  protected readonly beanWeightInShown = computed(() =>
    this.brewFields().includes('bean_weight_in'),
  );
  protected readonly grindWeightShown = computed(() =>
    this.brewFields().includes('grind_weight'),
  );
  /** Without the field "Time" the timer stays with the graph. */
  protected readonly brewTimeShown = computed(() =>
    this.brewFields().includes('brew_time'),
  );
  /** A second open bean is there to use in the same brew. */
  protected readonly anotherBeanUsable = computed(
    () =>
      this.beanStore.entries().filter((_bean) => !_bean.finished).length > 1,
  );
  /** The part whose tab takes the focus once the parts are shown. */
  protected beanPartToFocus: number | undefined;
  /**
   * What the scale gave the beans so far. Kept by the form, so a bean taken
   * alone still counts once another bean is added.
   */
  private beanScaleTakes = NO_BEAN_SCALE_TAKES;
  protected beanScaleHint: BeanPartScaleHint | undefined;
  private watchedScale: BluetoothScale | undefined;
  private readonly beanSelect = viewChild('beanSelect', { read: ElementRef });
  private readonly grindWeightInput = viewChild('grindWeightInput', {
    read: ElementRef,
  });
  private readonly beanWeightInInput = viewChild('beanWeightInInput', {
    read: ElementRef,
  });
  private readonly beverageInput = viewChild('beverageInput', {
    read: ElementRef,
  });
  /**
   * How many fields after the blocks are built. Building the whole form at
   * once took one long frame when it opened; the fields below the blocks
   * follow a few per frame (buildNextFields).
   */
  private readonly fieldsAfterBlocks = signal(0);
  /** Resolves once every field of the form is built. */
  private readonly allFieldsBuilt: Promise<void>;
  private readonly cards = computed(() =>
    aroundBlockGroups(brewFieldGroups(this.brewFields())),
  );
  /** The cards of fields before and after the blocks of machine and graph. */
  protected readonly groups = computed(() => ({
    before: this.cards().before,
    after: firstFields(this.cards().after, this.fieldsAfterBlocks()),
  }));

  private readonly brewTimer = viewChild('timer', { read: BrewTimerComponent });
  private readonly ratingRange = viewChild('ratingRange', { read: ElementRef });
  /** Whole seconds of the timer, so the bar renders once a second. */
  private readonly timerSeconds = signal(0);
  /** The bar offers the start by the same rule by which the brew begins at its machine. */
  protected readonly chosenMachine = computed(() =>
    chosenMachine(this.machine.connection(), this.chosenAtMachine()),
  );
  /** How the bar offers the start, by who starts the brew: a tap, the machine or the scale. */
  private readonly offeredStart = computed(() => {
    const machine = this.chosenMachine();
    const shot = shotStart(machine);
    return {
      waitsForScale: this.session()?.parts.triggers().scaleWeight === true,
      waitsForMachine:
        shot === 'machine'
          ? (this.translate.instant(MACHINE_TYPE_KEYS[machine.type]) as string)
          : undefined,
      startLabel:
        shot === 'app'
          ? this.preparationDeviceSection().sanremoStart()
          : undefined,
    };
  });
  /** The buttons of the bar "Brewing" of the add and edit form. */
  public readonly barButtons = computed(() => {
    const timer = this.brewTimer();
    const session = this.session();
    const status = session?.clock.status() ?? NEW_TIMER_STATUS;
    const start = this.offeredStart();
    return brewBarButtons({
      started: status.started,
      running: status.running,
      hasTime: status.hasTime,
      listening: start.waitsForScale && timer?.showListeningButton === false,
      awaitsShot: session?.progress.awaitsShot() === true,
      scale: session?.parts.inReach().weight === 'scale',
      canTare: session?.parts.scaleLink.canTare() === true,
      ...start,
      ignoreOffered:
        this.settings?.bluetooth_scale_ignore_weight_button_active === true,
      bloom: timer?.showBloomTimer === true,
      drip: timer?.showDripTimer === true,
      rating: this.brewFields().includes('rating'),
      importOffered: this.preparationDeviceSection()?.importOffered() === true,
      imported: !!this.shotImport(),
    });
  });
  public readonly barClock = computed(() => brewBarClock(this.timerSeconds()));
  /** "Ignore scale weight" is pressed. */
  public readonly barIgnored = computed(
    () => this.brewTimer()?.unignoreWeightButtonActive === true,
  );

  /**
   * What the brew has chosen at the connected machine: its own object, so it is as it is now.
   * The form shows and changes it as the settings of that machine, also where an edited brew
   * has them from one of another kind. Nothing at one whose shots are only imported.
   */
  protected readonly chosenAtMachine = (): ChosenAtMachine | undefined => {
    // Read for its signal: it tells when the plain settings of the brew change.
    this.preparationDeviceSection()?.targets();
    const type = this.machine.connection()?.type;
    // An edited brew is still loaded when the bar asks first.
    const own = this.data?.preparationDeviceBrew;
    return own &&
      own.type !== PreparationDeviceType.NONE &&
      MACHINE_CAPABILITIES[type]?.importOnly === false
      ? ({ type, params: own.params } as ChosenAtMachine)
      : undefined;
  };

  private readonly plan = planOfForm({
    data: () => this.data,
    settings: () => this.settings,
    style: () => this.preparation()?.style_type,
    choice: this.chosenAtMachine,
    typedBeverage: () => this.typedBeverage(),
    oneOfTwoCups: () => this.brewBrewingGraphEl?.espressoJustOneCup === true,
  });

  /** A button of the bar; saving is the form's own. */
  public barPressed(_action: BrewBarAction): void {
    if (_action === 'import') {
      void this.brewBrewingPreparationDeviceEl?.importShot();
      return;
    }
    const timer = this.timer;
    if (!timer) {
      return;
    }
    TIMER_BAR_ACTIONS[_action]?.(timer);
    switch (_action) {
      case 'timer':
        this.startByHand(timer);
        break;
      case 'stopWaiting':
        this.stopWaiting(timer);
        break;
      case 'startNow':
        this.brewBrewingGraphEl?.deattachToScaleListening();
        timer.__startTimer('startNow');
        break;
      case 'ignore':
        if (this.barIgnored()) {
          timer.unignoreScaleWeight();
          this.announcer.announce(this.translate.instant('LIVE.WEIGHT_TAKEN'));
        } else {
          timer.ignoreScaleWeight();
          this.announcer.announce(
            this.translate.instant('LIVE.WEIGHT_IGNORED'),
          );
        }
        break;
      case 'bloom':
        this.announceTaken(
          'BREW_DATA_COFFEE_BLOOMING_TIME',
          this.data.coffee_blooming_time,
        );
        break;
      case 'drip':
        this.announceTaken(
          'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
          this.data.coffee_first_drip_time,
        );
        break;
      case 'rate':
        this.focusRating();
        break;
    }
  }

  /** The timer runs through the wait for the machine, but not through that for the first weight. */
  private stopWaiting(_timer: BrewTimerComponent): void {
    const forMachine = this.brewBrewingGraphEl?.awaitsShot() === true;
    if (forMachine) {
      _timer.reset();
    } else {
      this.endWaitForScale();
    }
    this.announcer.announce(
      this.translate.instant(
        forMachine
          ? 'BREW_BAR.WAITING_STOPPED'
          : 'BREW_BAR.WAITING_FOR_SCALE_STOPPED',
      ),
    );
  }

  /**
   * The first weight does not start the brew any more: nobody wants it to, a
   * machine was chosen or connected whose shot begins another way, or the scale
   * went. The wait for it has to be tapped anew.
   */
  private endWaitForScale(): void {
    this.brewBrewingGraphEl?.giveUpScaleWait();
    if (this.timer) {
      this.timer.showListeningButton = this.timer.listeningButtonVisible;
    }
  }

  /** The timer beside an import, or for a machine that does not report its shot. */
  private startByHand(_timer: BrewTimerComponent): void {
    const graph = this.brewBrewingGraphEl;
    if (graph?.awaitsShot()) {
      graph.beginShot('startNow');
      this.announcer.announce(this.translate.instant('BREW_BAR.TIMER_STARTED'));
    } else {
      _timer.__startTimer();
    }
  }

  /** The sources of a new brew that takes nothing from some of the connected devices, else undefined. */
  protected readonly unusedDevices = computed(() => {
    const sources = this.isEdit ? undefined : this.session()?.sources();
    return sources?.unused.length > 0 ? sources : undefined;
  });
  /** The names of who delivers a value at the moment. */
  private readonly valueSources = computed(() => {
    const { sources, parts } = this.session();
    const { machine } = sources();
    return liveSources(parts.inReach(), {
      scale: this.deviceState.scale()?.device_name,
      pressureSensor: this.deviceState.pressureDevice()?.device_name,
      thermometer: this.deviceState.temperatureDevice()?.device_name,
      machine:
        machine &&
        (this.translate.instant(MACHINE_TYPE_KEYS[machine]) as string),
    });
  });

  /**
   * "Recording · 0:24 · Live ›" at the top of the form while the brew runs
   * with a device and the live view is closed.
   */
  protected readonly recordingRow = computed(() => {
    const session = this.session();
    return (
      !!session &&
      liveRecordingRow(
        session.sources(),
        this.barButtons().phase,
        this.liveOpen(),
      )
    );
  });

  /** The scale reached the first drip threshold of an espresso. */
  public firstDripDetected(): void {
    this.setCoffeeDripTime(undefined, 'scale');
    this.announcer.announce(this.translate.instant('LIVE.FIRST_DRIP'));
  }

  /** "Undo" of the origin line: the form as before the import. */
  protected undoShotImport(): void {
    if (this.brewBrewingPreparationDeviceEl?.undoShotImport()) {
      this.announcer.announce(
        this.translate.instant('SHOT_IMPORT.UNDONE') as string,
      );
    }
  }

  /** "Bloom time, 0:40": the value went into its field, the button is gone. */
  private announceTaken(_label: string, _seconds: number): void {
    this.announcer.announce(
      `${this.translate.instant(_label)}, ${brewBarClock(_seconds)}`,
    );
  }

  /** "Rating" in the bar takes the focus to the rating, wherever it stands. */
  private focusRating(): void {
    const range = this.ratingRange()?.nativeElement as HTMLElement | undefined;
    if (!range) {
      return;
    }
    range.scrollIntoView({ block: 'center' });
    const knob =
      range.shadowRoot?.querySelector<HTMLElement>('[role="slider"]') ?? range;
    knob.focus();
  }

  /**
   * The graph and method the graph's devices were connected for, from the
   * first connect on opening the form on.
   */
  private graphDevices: GraphDeviceState<BrewBrewingGraphComponent> = undefined;

  private readonly scaleSwitch = inject(ScaleSwitch);
  /** From the start of the brew until its reset: the scale stays as it began. */
  protected readonly scaleRecording = signal(false);
  private scaleFollowed = false;

  constructor() {
    addIcons({
      globeOutline,
      download,
      downloadOutline,
      expandOutline,
      analyticsOutline,
      addCircleOutline,
    });
    effect(() => this.followScale());
    effect(() => {
      if (!this.offeredStart().waitsForScale) {
        untracked(() => this.endWaitForScale());
      }
    });
    this.allFieldsBuilt = new Promise((resolve) =>
      this.buildNextFields(resolve),
    );
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.nextFieldsFrame);
      clearTimeout(this.nextFieldsTask);
      clearTimeout(this.takenTimesTask);
    });
    // After rendering, so a graph shown for the new method exists.
    afterRenderEffect(() =>
      this.followGraphDevices({
        graph: this.graph(),
        espresso: this.espresso(),
      }),
    );
  }

  private nextFieldsFrame: number | undefined;
  private nextFieldsTask: ReturnType<typeof setTimeout> | undefined;
  private takenTimesTask: ReturnType<typeof setTimeout> | undefined;

  /**
   * Builds the next fields in a task after the next frame: each step and the
   * Ionic components it creates, which render in the frame after it, get a
   * frame of their own. The values are in the brew, so a field shows and
   * saves what was loaded whenever it is built.
   */
  private buildNextFields(_done: () => void): void {
    this.nextFieldsFrame = requestAnimationFrame(() => {
      this.nextFieldsTask = setTimeout(() => {
        const built = this.fieldsAfterBlocks() + FIELDS_PER_FRAME;
        const all =
          built >=
          this.cards().after.reduce((sum, card) => sum + card.keys.length, 0);
        // Infinity: fields a new layout brings later are built at once.
        this.fieldsAfterBlocks.set(all ? Infinity : built);
        this.changeDetectorRef.detectChanges();
        if (all) {
          _done();
        } else {
          this.buildNextFields(_done);
        }
      });
    });
  }

  /** Lets the graph's devices follow the method, however it was set. */
  private followGraphDevices(
    _now: GraphDeviceState<BrewBrewingGraphComponent>,
  ) {
    if (this.graphDevices === undefined) {
      return;
    }
    const step = graphDeviceStep(this.graphDevices, _now);
    if (step === 'none') {
      return;
    }
    this.graphDevices = _now;
    untracked(() => {
      if (step === 'connect') {
        void _now.graph.instance();
      } else {
        _now.graph.preparationChanged();
      }
    });
  }

  public openURL(_url) {
    if (_url) {
      this.uiHelper.openExternalWebpage(_url);
    }
  }
  private withLayout(
    rule: (
      preparation: DeepReadonly<IPreparation>,
      settings: DeepReadonly<ISettings>,
    ) => boolean,
  ): boolean {
    const preparation = this.preparation();
    return !!preparation && rule(preparation, this.layoutSettings());
  }

  public setUIParams() {
    this.uiHasWaterEntries.set(this.hasWaterEntries());
    this.uiRefractometerConnected.set(this.refractometerConnected());
  }

  private async _waiUntilGraphAndPreparationElementIsThere() {
    if (this.brewBrewingGraphEl && this.brewBrewingPreparationDeviceEl) {
      await this.brewBrewingPreparationDeviceEl.instancePreparationDevice();
    } else {
      for (let i = 0; i < 10; i++) {
        await sleep(250);
        if (this.brewBrewingGraphEl && this.brewBrewingPreparationDeviceEl) {
          await this.brewBrewingPreparationDeviceEl.instancePreparationDevice();
          break;
        }
      }
      return;
    }
  }

  public async ngAfterViewInit() {
    setTimeout(async () => {
      try {
        // If we wouldn't wait in the timeout, the components wouldnt be existing
        if (this.isEdit === false) {
          // We need a short timeout because of ViewChild, else we get an exception

          if (this.baristamode === false) {
            if (this.brewTemplate) {
              await this.__loadBrew(this.brewTemplate, true);
            } else if (this.loadSpecificLastPreparation) {
              await this.__loadLastBrewOf(this.loadSpecificLastPreparation);
            } else {
              await this.__loadLastBrew();
            }
          } else {
            await this._waiUntilGraphAndPreparationElementIsThere();
          }
          this.setChoosenPreparation();
          this.setChoosenMill();
        } else {
          this.setChoosenPreparation();
          this.setChoosenMill();
          if (this.timer) {
            this.timer.setTime(
              this.data.brew_time,
              this.data.brew_time_milliseconds,
            );
          }

          // If the preparation method is customized, and we're in the edit view, we need to check if custom parameters are used
          // #570
          let checkData;
          if (this.getPreparation().use_custom_parameters === true) {
            checkData = this.getPreparation();
          } else {
            checkData = this.settings;
          }

          if (this.brewMillTimer && checkData.manage_parameters.mill_timer) {
            this.brewMillTimer.setTime(
              this.data.mill_timer,
              this.data.mill_timer_milliseconds,
            );
          }

          if (
            this.brewTemperatureTime &&
            checkData.manage_parameters.brew_temperature_time
          ) {
            this.brewTemperatureTime.setTime(
              this.data.brew_temperature_time,
              this.data.brew_temperature_time_milliseconds,
            );
          }
          if (
            this.brewCoffeeBloomingTime &&
            checkData.manage_parameters.coffee_blooming_time
          ) {
            this.brewCoffeeBloomingTime.setTime(
              this.data.coffee_blooming_time,
              this.data.coffee_blooming_time_milliseconds,
            );
          }
          if (
            this.brewFirstDripTime &&
            checkData.manage_parameters.coffee_first_drip_time
          ) {
            this.brewFirstDripTime.setTime(
              this.data.coffee_first_drip_time,
              this.data.coffee_first_drip_time_milliseconds,
            );
          }
        }

        this.changeDetectorRef.markForCheck();

        /**
         * We removed this line, because we loaded the preparation device element twice, because it was already loaded fron the last brew
         */
        /** if (this.brewBrewingPreparationDeviceEl && !this.brewBrewingPreparationDeviceEl.hasAPreparationDeviceSet()) {
              await this.brewBrewingPreparationDeviceEl?.instance();
            }**/

        if (this.brewBrewingGraphEl) {
          if (this.isEdit === false && this.brewFlowPreset) {
            this.brewBrewingGraphEl.reference_profile_raw =
              this.uiHelper.cloneData(this.brewFlowPreset);
          }
        }
        this.graphDevices = {
          graph: this.brewBrewingGraphEl,
          espresso: this.espresso(),
        };
        await this.brewBrewingGraphEl?.instance();
        if (this.isEdit && this.brewBrewingGraphEl) {
          // The shot of a stored graph gave its lesson when it was brewed.
          this.markLagTaught();
        }

        /** If we edit a connected preparation device, we didn't set the data we used before
         * Adding to this, we don't do this when we're in baristamode, because else the Websocket would already trigger and connect
         * 26.04.26 - if we wouldn't check isEdit here, we instance the methods twice.
         */
        if (
          this.isEdit === true &&
          this.brewBrewingPreparationDeviceEl &&
          this.baristamode === false
        ) {
          await this.brewBrewingPreparationDeviceEl.instancePreparationDevice(
            this.data,
          );
        }

        this.bleManager
          .attachOnEvent()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((_type) => {
            if (_type === CoffeeBluetoothServiceEvent.CONNECTED_REFRACTOMETER) {
              this.__connectRefractometerDevice(false);
            } else if (
              _type === CoffeeBluetoothServiceEvent.DISCONNECTED_REFRACTOMETER
            ) {
              this.deattachToRefractometerChange();
            }
            this.setUIParams();
            this.checkChanges();
          });

        if (this.refractometerConnected()) {
          await this.__connectRefractometerDevice(true);
        }

        // Trigger change rating
        this.changedRating();
      } finally {
        // The form's start state counts fields built after loading too.
        await this.allFieldsBuilt;
        // Loading filled the brew in after awaits.
        this.changeDetectorRef.markForCheck();
        this.loaded.emit();
      }
    });
  }

  public resetPreparationTools() {
    setTimeout(() => {
      this.data.method_of_preparation_tools = [];

      if (this.brewBrewingPreparationDeviceEl) {
        this.brewBrewingPreparationDeviceEl.instancePreparationDevice().then(
          () => {
            this.checkChanges();
          },
          () => {
            this.checkChanges();
          },
        );
      }

      if (this.timer?.isTimerRunning() === false) {
        this.brewBrewingGraphEl.redrawGraph();
      }
    }, 150);
  }

  public async maximizeControlButtons() {
    const modal = await this.modalController.create({
      component: BrewMaximizeControlsComponent,

      id: BrewMaximizeControlsComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      componentProps: {
        timer: this.liveTimer,
        bar: {
          buttons: this.barButtons,
          // The large controls take a time without saying it.
          press: (action: BrewBarAction) =>
            TIMER_BAR_ACTIONS[action]?.(this.timer),
        },
      },
    });

    await modal.present();
    await modal.onWillDismiss();
  }

  public async chooseGraphToSetAsReference() {
    this.brewBrewingGraphEl.chooseGraphToSetAsReference();
  }

  public async maximizeFlowGraph() {
    if (this.maximizeFlowGraphIsShown === true) {
      return;
    }
    this.maximizeFlowGraphIsShown = true;
    this.liveOpen.set(true);

    const modal = await this.modalController.create({
      component: BrewFlowComponent,
      id: BrewFlowComponent.COMPONENT_ID,
      componentProps: { brew: this.liveBrew() },
    });

    await modal.present();
    const { role } = await modal.onWillDismiss();
    // Also when the automatic save closes the view by its id: the form shows through its leave animation.
    this.brewBrewingGraphEl?.closeMaximized();
    this.maximizeFlowGraphIsShown = false;
    this.liveOpen.set(false);
    this.liveViewReturns = role === BrewFlowComponent.STOPPED;
  }

  /** The brew for the live view, which gets nothing else of the form. */
  private liveBrew(): LiveBrew {
    const graph = this.brewBrewingGraphEl;
    return {
      title: computed(() => this.preparation()?.name ?? ''),
      bar: {
        buttons: this.barButtons,
        clock: this.barClock,
        ignored: this.barIgnored,
        press: (action) => this.barPressed(action),
      },
      timer: this.liveTimer,
      suppliers: graph.shownSources,
      sources: this.valueSources,
      faults: graph.deviceSilenceHints,
      readings$: graph.readings$,
      stopped$: this.stopped.asObservable(),
      firstDrip: {
        seconds: () => this.data.coffee_first_drip_time,
        button: graph.firstDripButton,
        locate: () => graph.firstDripBox(true),
        correct: (tap) => graph.correctFirstDrip(tap),
      },
      graph: {
        label: graph.graphLabel,
        curves: computed(() => liveCurves(graph.seriesState())),
        toggleCurve: (key) => graph.toggleChartLines(key),
        chooseReference: () => void this.chooseGraphToSetAsReference(),
        show: (host, width, height) => graph.showMaximized(host, width, height),
        resize: (width, height) => graph.resizeMaximized(width, height),
        close: () => graph.closeMaximized(),
      },
      zeroPressure: () => graph.resetPressure(),
    };
  }

  public ngOnDestroy() {
    this.endAutomaticSave();
    this.recordings.note(this, false);
    this.deattachToRefractometerChange();
    try {
      this.brewBrewingGraphEl?.destroy();
    } catch (ex) {}
  }

  /** The method was chosen in its select. */
  public preparationChosen() {
    // The graph follows the method on its own, see followGraphDevices.
    this.setChoosenPreparation();
    const machine = machineForMethod(
      this.data.preparationDeviceBrew,
      this.machineAside,
      this.getPreparation()?.connectedPreparationDevice?.type,
    );
    this.data.preparationDeviceBrew = machine.data;
    this.machineAside = machine.aside;
    this.resetPreparationTools();
    if (
      !this.isEdit &&
      !this.vesselChosenByHand &&
      // In a repeated brew, too, it follows the switches of a new one.
      filledFields('new', this.getPreparation(), this.settings)('vessel')
    ) {
      this.data.vessel = this.vesselOfTheMethod(
        this.data.method_of_preparation,
      );
    }
  }

  public refractometerConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }

    const refractometer: RefractometerDevice =
      this.bleManager.getRefractometerDevice();
    return !!refractometer;
  }

  public attachToRefractometerChanges() {
    // refractometerConnected() is always true in the web build so the read
    // button stays visible there, but no device exists to listen to. Guard on
    // the device itself, as the scale, pressure and temperature code does.
    const refractometerDevice = this.bleManager.getRefractometerDevice();
    if (refractometerDevice) {
      this.deattachToRefractometerChange();
      this.refractometerDeviceSubscription =
        refractometerDevice.resultEvent.subscribe(async () => {
          this.uiLog.log('Got Refractometer Read');
          this.data.tds = refractometerDevice.getLastReading().tds;
          this.uiLog.log(
            'Got Refractometer Read - Set new value:' + this.data.tds,
          );
          await this.uiAlert.hideLoadingSpinner();
          this.uiToast.showInfoToastBottom('REFRACTOMETER.READ_END');
          this.checkChanges();
        });
    }
  }

  public setCoffeeDripTime($event, by: 'scale' | 'user' = 'user'): void {
    this.noteMeasured('coffee_first_drip_time');
    const at = firstDripTime({
      seconds: this.getTime(),
      milliseconds: this.timer?.getMilliseconds() ?? 0,
    });
    const { seconds, milliseconds } = at;
    this.data.coffee_first_drip_time = seconds;
    if (this.settings.brew_milliseconds) {
      this.data.coffee_first_drip_time_milliseconds = milliseconds;
    }
    this.brewFirstDripTime?.setTime(
      this.data.coffee_first_drip_time,
      this.data.coffee_first_drip_time_milliseconds,
    );

    this.brewBrewingGraphEl.setFirstDripFromMachine();
    this.tellMark('firstDrip', at, by);
  }

  private tellMark(
    mark: 'bloom' | 'firstDrip',
    at: ClockTime,
    by: 'scale' | 'user',
  ): void {
    this.session().progress.tell({ kind: 'marked', mark, at, by });
  }

  /**
   * Said after the live weight still being said, not by stopping it: on
   * Android a weight taken while the voice spoke was not heard.
   */
  private speakCurrentScaleWeight(
    _value: number,
    _label: string = this.translate.instant('BREW_FLOW_WEIGHT'),
  ) {
    if (this.settings.text_to_speech_active) {
      this.textToSpeech.speakInFull(
        _label +
          ' ' +
          spokenWeight(
            _value,
            spokenWeightDecimals(this.settings.text_to_speech_whole_grams),
            this.settings.language,
          ),
      );
    }
  }

  public bluetoothScaleSetGrindWeight() {
    if (this.keepsBeanParts('scale dose')) {
      return;
    }
    this.data.grind_weight = this.getActualBluetoothWeight();
    this.takenForOneBean('grind_weight', this.data.grind_weight);
    this.speakCurrentScaleWeight(this.data.grind_weight);
    this.checkChanges();
  }

  public bluetoothScaleSetBeanWeightIn() {
    if (this.keepsBeanParts('scale bean weight')) {
      return;
    }
    this.data.bean_weight_in = this.getActualBluetoothWeight();
    this.takenForOneBean('bean_weight_in', this.data.bean_weight_in);
    this.speakCurrentScaleWeight(this.data.bean_weight_in);
    this.checkChanges();
  }

  /**
   * With several beans each part takes its own weight from the scale, less
   * what the beans before left on it.
   */
  public bluetoothScaleSetPartWeight(_request: BeanPartScaleRequest) {
    this.watchScale();
    const parts = this.data.bean_parts ?? [];
    const take = scaleTake(
      this.beanScaleTakes[_request.key],
      _request.index,
      this.getActualBluetoothWeight(),
    );
    this.beanScaleTakes = {
      ...this.beanScaleTakes,
      [_request.key]: take.takes,
    };
    this.beanScaleHint = {
      part: _request.index,
      key: _request.key,
      grams: take.grams ?? parts[_request.index]?.[_request.key] ?? 0,
      take,
    };
    if (take.grams === undefined) {
      this.checkChanges();
      return;
    }
    this.beanPartsChanged(
      withPartWeight(parts, _request.index, _request.key, take.grams),
    );
    this.speakCurrentScaleWeight(take.grams, `${_request.name}:`);
  }

  /** A part was removed: what the scale gave the later ones moves up. */
  public beanPartRemoved(_index: number) {
    this.changeBeanScaleTakes((_takes) =>
      scaleTakesWithoutPart(_takes, _index),
    );
    this.beanScaleHint = undefined;
  }

  /** A single bean has all the scale shows; a bean added later counts from there. */
  private takenForOneBean(_key: BeanPartWeight, _grams: number) {
    this.watchScale();
    this.beanScaleTakes = {
      ...this.beanScaleTakes,
      [_key]: scaleTake(NO_SCALE_TAKES, 0, _grams).takes,
    };
  }

  private changeBeanScaleTakes(_change: (_takes: ScaleTakes) => ScaleTakes) {
    this.beanScaleTakes = {
      grind_weight: _change(this.beanScaleTakes.grind_weight),
      bean_weight_in: _change(this.beanScaleTakes.bean_weight_in),
    };
  }

  /**
   * Follows the readings of the scale, which tell a scale tared in between
   * from beans weighed one after the other. A scale connected anew may have
   * tared itself, so the next bean counts from 0.
   */
  private watchScale() {
    const scale: BluetoothScale | undefined = this.bleManager.getScale();
    if (!scale || scale === this.watchedScale) {
      return;
    }
    if (this.watchedScale) {
      this.changeBeanScaleTakes((_takes) => scaleReading(_takes, 0));
    } else {
      this.session()?.parts.scaleLink.read({
        weight: ({ actual }) =>
          this.changeBeanScaleTakes((_takes) => scaleReading(_takes, actual)),
      });
    }
    this.watchedScale = scale;
  }

  /**
   * Called to brew directly with a bean: with this bean alone, also when the
   * last brew used several. The dose stays. The machine starts a brew with the
   * stop of its bean, so it is instanced after this.
   */
  public applyBeanPreset() {
    if (!this.beanPreset?.config?.uuid) {
      return;
    }
    if (hasBeanParts(this.data)) {
      this.uiLog.log('Brew form - bean preset replaces several beans');
      delete this.data.bean_parts;
    }
    this.data.bean = this.beanPreset.config.uuid;
  }

  /** Uses a second bean in this brew: the form then edits the parts. */
  public async useAnotherBean() {
    const bean = await BeanModalSelectComponent.chooseOne(
      this.modalController,
      [],
      this.data.bean ? [this.data.bean] : [],
    );
    if (bean === undefined) {
      return;
    }
    this.beanPartToFocus = 1;
    this.beanPartsChanged(
      startBeanParts(this.data, bean, this.beanWeightInShown()),
    );
  }

  /** A new brew on a machine starts "Per bean" from the bean's last brew. */
  public beanChosen(): void {
    this.brewBrewingPreparationDeviceEl?.beanChanged();
  }

  /** The parts were changed: the bean and the totals follow at once. */
  public beanPartsChanged(_parts: IBrewBeanPart[]) {
    writeBrewBeans(this.data, formBeansOfParts(_parts));
    this.beanChosen();
    if (!hasBeanParts(this.data)) {
      // Back to one bean: the focus goes where the parts were.
      this.beanPartToFocus = undefined;
      afterNextRender(() => void this.focusBean(), {
        injector: this.injector,
      });
    }
    this.checkChanges();
  }

  /** The bean, or the weight in whose place the parts were. */
  private async focusBean() {
    const place = this.beanPartsPlace();
    if (place !== 'bean_type') {
      const input = (
        place === 'grind_weight'
          ? this.grindWeightInput()
          : this.beanWeightInInput()
      )?.nativeElement as HTMLIonInputElement | undefined;
      await input?.componentOnReady?.();
      await input?.setFocus();
      return;
    }
    const select = this.beanSelect()?.nativeElement as
      HTMLIonSelectElement | undefined;
    // Ionic shows the item and the select once both are ready.
    await select?.closest<HTMLIonItemElement>('ion-item')?.componentOnReady?.();
    await select?.componentOnReady?.();
    select?.shadowRoot?.querySelector('button')?.focus();
  }

  /**
   * A writer of the bean or the whole dose (the scale, a machine) leaves a
   * brew with several beans alone, so the parts stay the only truth.
   */
  public keepsBeanParts(_writer: string): boolean {
    if (hasBeanParts(this.data)) {
      this.uiLog.log(`Brew form - ${_writer} not applied to several beans`);
      return true;
    }
    return false;
  }

  /** To be called before the value is written into its field. */
  public noteMeasured(field: MeasuredBrewField): void {
    if (!this.measured.has(field)) {
      this.measured.set(field, this.data[field]);
    }
  }

  /** Takes over what a device weighed; a reset gives back what stood there before. */
  public takeWeighed(amount: WeighedAmount, grams: number): void {
    const field = FIELD_OF_AMOUNT[amount];
    this.noteMeasured(field);
    this.data[field] = grams;
  }

  /** What stood in the field of the beverage before a device has written there. */
  private typedBeverage(): number {
    const field = 'brew_beverage_quantity';
    const isWeighed =
      this.takenOver.beverage !== undefined && this.measured.has(field);
    return (isWeighed ? this.measured.get(field) : this.data[field]) ?? 0;
  }

  /**
   * What devices have measured since it was called last goes into the brew. Nobody but the form
   * writes there. A value that is the same as before leaves alone what somebody has typed since.
   */
  public takeMeasured(): void {
    const measured = this.session().measured();
    const before = this.takenOver;
    if (measured === before) {
      return;
    }
    this.takenOver = measured;
    const isNew = (name: keyof Measured) =>
      measured[name] !== undefined && measured[name] !== before[name];
    if (isNew('temperature')) {
      this.data.brew_temperature = measured.temperature;
    }
    if (isNew('profile')) {
      this.data.pressure_profile = measured.profile;
    }
    const amounts = WEIGHED_AMOUNTS.filter(isNew);
    amounts.forEach((amount) => this.takeWeighed(amount, measured[amount]));
    if (amounts.length > 0) {
      this.checkChanges();
    }
  }

  private brewTells(event: BrewEvent): void {
    this.takeMeasured();
    if (event.kind === 'tared' && event.by === 'scale') {
      // Also where nothing was weighed yet: what was typed counts from 0 g then, too.
      const { kind } = this.session().sources();
      this.data[FIELD_OF_AMOUNT[weighedAmount(kind)]] = 0;
    }
    if (event.kind === 'stopped') {
      void this.timerPaused(
        this.endsForSaving ? 'saving' : event.shot.stoppedBy,
      );
    }
    if (event.kind === 'resumed') {
      this.endAutomaticSave();
      if (this.liveViewReturns) {
        void this.maximizeFlowGraph();
      }
    }
    if (event.kind === 'reset') {
      this.takeReset(event.shot !== undefined);
    }
  }

  /** What was here is thrown away. `wasBrewed`: it was more than the wait for the machine. */
  private takeReset(wasBrewed: boolean): void {
    const { parts, progress } = this.session();
    if (this.isEdit && parts.hasDevice()) {
      this.dropStoredGraph();
    }
    if (progress.phase() === 'waiting') {
      // The wait for the first weight begins with it. Times taken over from the last brew stay
      // until this one takes its own; those of an edited brew belong to the run this one replaces.
      if (this.isEdit) {
        this.clearTakenTimes();
      }
      return;
    }
    this.endAutomaticSave();
    const hasRun = this.measured.has('brew_time');
    if (hasRun && !wasBrewed) {
      // The timer ran, but no brew: the times stay.
      this.measured.delete('brew_time');
    } else {
      this.clearTakenTimes();
      if (hasRun) {
        this.forgetMeasured();
      }
    }
    this.scaleRecording.set(false);
    this.liveViewReturns = false;
  }

  /**
   * To call before an imported shot takes the place of what is here, or makes room again for what
   * was before it: a brew that still runs is over then, nobody waits for one any more, and none is
   * about to save itself. False, and nothing changes, while a start gets ready: that goes on, and no
   * shot can take its place.
   */
  public makeRoomForShot(): boolean {
    const session = this.session();
    if (session.progress.phase() === 'starting') {
      return false;
    }
    if (session.progress.awaitsShot()) {
      void session.reset();
    } else {
      this.endWaitForScale();
      this.endForSaving();
      this.endAutomaticSave();
    }
    return true;
  }

  /** What is here of a brew. Undefined where nothing was brewed or stored. */
  public shotSoFar(): Shot | undefined {
    return this.session().shotSoFar();
  }

  /** Shows that shot in place of what is here, once there is room for it. */
  public showShot(shot: LoadedShot): void {
    this.session().load(shot);
    this.brewBrewingGraphEl?.shotLoaded();
    this.noteMeasured('brew_time');
    // Each of its values is a new one, also where it is the same as before.
    this.takenOver = {};
    this.timer?.showClockTime();
    this.takeTime();
  }

  /** The same for a form in which nothing was brewed. The time that stands there is of no shot. */
  public showNoShot({ seconds, milliseconds }: ClockTime): void {
    this.session().load(undefined);
    this.brewBrewingGraphEl?.shotLoaded();
    this.timer?.setTime(seconds, milliseconds);
    this.clockChanged();
  }

  /** Of such a shot, or of what was here before it, with the time that is worked out from it. */
  public showFirstDrip({ seconds, milliseconds }: ClockTime): void {
    // Else a time without any would keep the milliseconds of the one that stands there.
    this.brewFirstDripTime?.initTimer();
    this.brewFirstDripTime?.setTime(seconds, milliseconds);
    this.brewFirstDripTime?.changeEvent();
    this.writeCalculatedCoffeeBrewTime();
  }

  /**
   * To call before it is saved by hand: a brew that runs ends. Returns whether one did. Not for
   * whoever hears an event of the brew: its stop would be told only after this then.
   */
  public endForSaving(): boolean {
    const session = this.session();
    const runs = session?.clock.status().running === true;
    this.endsForSaving = true;
    try {
      session?.endForSaving();
    } finally {
      this.endsForSaving = false;
    }
    return runs;
  }

  /**
   * An empty weight of a new brew shows the default target weight of the
   * webhook before the start; a weight it already has (typed, repeated,
   * last parameters, weighed by now) wins, whichever loads first, and an
   * edited brew keeps its measured one. The webhook stops at the weight held
   * at the start.
   */
  protected prefillWebhookTarget(grams: number): void {
    if (!this.isEdit && !(this.data.brew_beverage_quantity > 0)) {
      this.data.brew_beverage_quantity = grams;
    }
  }

  /**
   * It is recorded anew. The file stays until the brew is saved, so that
   * leaving the form without saving keeps the graph.
   */
  private dropStoredGraph(): void {
    this.data.flow_profile = '';
  }

  /** What was weighed so far was none of the brew: what stood there before comes back. */
  public forgetWeighed(): void {
    for (const field of Object.values(FIELD_OF_AMOUNT)) {
      if (this.measured.has(field)) {
        this.data[field] = this.measured.get(field);
      }
    }
  }

  /**
   * The brew counts from 0 again. What was measured before is no time of this
   * shot. A time taken over from the last brew stays until this one takes its own.
   */
  public countAnew(): void {
    if (this.measured.has('coffee_blooming_time')) {
      this.clearBloomingTime();
    }
    if (this.measured.has('coffee_first_drip_time')) {
      this.clearFirstDrip();
    }
    this.rearmFirstDrip();
    this.data.brew_time = 0;
    this.data.brew_time_milliseconds = 0;
  }

  /**
   * A new timer run lets the scale find the first drip again: a time taken
   * over from a repeated or the last brew belongs to another shot, and the
   * timer offers no button for it.
   */
  public rearmFirstDrip(): void {
    if (
      !this.baristamode &&
      this.brewFirstDripTime &&
      firstDripDetected(
        this.data.getPreparation()?.style_type,
        this.session().sources().clock === 'weight',
      )
    ) {
      this.clearFirstDrip();
    }
  }

  /** Bloom time and first drip belong to the run that is thrown away, also when typed in. */
  private clearTakenTimes(): void {
    this.clearBloomingTime();
    this.clearFirstDrip();
    this.writeCalculatedCoffeeBrewTime();
  }

  // The field is set back, too: with setTime(0, 0) it would keep its milliseconds.
  private clearFirstDrip(): void {
    this.data.coffee_first_drip_time = 0;
    this.data.coffee_first_drip_time_milliseconds = 0;
    this.brewFirstDripTime?.initTimer();
  }

  private clearBloomingTime(): void {
    this.data.coffee_blooming_time = 0;
    this.data.coffee_blooming_time_milliseconds = 0;
    this.brewCoffeeBloomingTime?.initTimer();
  }

  /** The brew is thrown away, and with it all that was measured of it. */
  private forgetMeasured(): void {
    this.forgetWeighed();
    this.data.tds = 0;
    this.measured.clear();
    this.beverageTyped();
    this.checkChanges();
  }

  public bluetoothScaleSetBrewQuantityWeight() {
    this.takeWeighed('water', this.getActualBluetoothWeight());
    this.speakCurrentScaleWeight(this.data.brew_quantity);
    this.checkChanges();
  }

  /** The empty weight of the vessel of the brew, 0 without one. */
  private vesselWeight(): number {
    return vesselGrams(this.data.getVessel());
  }

  /**
   * The scale less the vessel, unless the scale was tared with the vessel
   * on it (V5 T13); the line below the field says which.
   */
  public bluetoothScaleSetBrewBeverageQuantityWeight() {
    const vesselWeight = this.vesselWeight();
    const taken = beverageFromScale(
      this.getActualBluetoothWeight(),
      vesselWeight,
      this.session()?.taredWithLoad() === true,
    );
    this.takeWeighed(
      'beverage',
      this.uiHelper.toFixedIfNecessary(taken.quantity, 2),
    );
    this.showBeverageNote(taken.note, vesselWeight);
    this.checkChanges();
  }

  private showBeverageNote(note: BeverageNote, vesselWeight: number): void {
    const keys: Record<Exclude<BeverageNote, undefined>, string> = {
      subtracted: 'VESSEL.BEV_SUBTRACTED',
      tared_start: 'VESSEL.BEV_TARED_START',
      tared: 'VESSEL.BEV_TARED',
    };
    const text = note
      ? this.vesselWords.t(keys[note], {
          value: this.vesselWords.grams(vesselWeight),
        })
      : '';
    this.beverageNote.set(text);
    void this.describeBeverage(text !== '');
    if (text) {
      this.announcer.announce(text);
    }
  }

  /** A typed or calculated beverage quantity is no longer from the scale. */
  protected beverageTyped(): void {
    this.beverageNote.set('');
    void this.describeBeverage(false);
  }

  /**
   * Links the note to the field, so it is read when the field is focused
   * later. ion-input copies ARIA only once, so on its native field.
   */
  private async describeBeverage(described: boolean): Promise<void> {
    try {
      const field = this.beverageInput()?.nativeElement as
        HTMLIonInputElement | undefined;
      const input = await field?.getInputElement?.();
      if (described) {
        input?.setAttribute('aria-describedby', 'brew-beverage-note');
      } else {
        input?.removeAttribute('aria-describedby');
      }
    } catch {
      // Without its native field the note is still shown and announced.
    }
  }

  /** The vessel was chosen in the vessel field. */
  protected vesselChosen(uuid: string): void {
    this.data.vessel = uuid;
    this.vesselChosenByHand = true;
    this.checkChanges();
  }

  /** The current vessel used last with a method, else none. */
  private vesselOfTheMethod(_method: string): string {
    return vesselOfMethod(
      recentVesselUuids(
        this.brewUsage.storedBrewsOf('method_of_preparation', _method),
      ),
      this.vesselStore.entries(),
    );
  }

  public deattachToRefractometerChange() {
    if (this.refractometerDeviceSubscription) {
      this.refractometerDeviceSubscription.unsubscribe();
      this.refractometerDeviceSubscription = undefined;
    }
  }

  /**
   * With two scales the one of the method connects (brewScaleStyle), on
   * opening and on every change of the method; within a recording only after
   * its reset.
   */
  private followScale(): void {
    const preparation = this.preparation();
    const style = brewScaleStyle(
      preparation ? styleOf(preparation) : undefined,
      {
        baristamode: this.baristamode,
        isEdit: this.isEdit,
        recording: this.scaleRecording(),
      },
    );
    if (style !== undefined) {
      untracked(() => {
        this.scaleSwitch.follow(style, !this.scaleFollowed);
        this.scaleFollowed = true;
      });
    }
  }

  public ngOnInit(): void {
    this.settings = this.uiSettingsStorage.getSettings();
    if (this.data.config.uuid) {
      this.customCreationDate = moment
        .unix(this.data.config.unix_timestamp)
        .toISOString();
    } else {
      this.appClock.tick();
    }

    this.maxBrewRating = this.settings.brew_rating;
    this.setChoosenPreparation();
    this.openSession();
  }

  private openSession(): void {
    const session = runInInjectionContext(this.injector, () =>
      openForFormerForm({
        mode: modeOfFormerForm({
          barista: this.baristamode,
          edits: this.isEdit,
        }),
        plan: () => this.plan,
        machine: this.machine,
        chart: this.chart,
        marks: () => [
          this.data.coffee_blooming_time,
          this.data.coffee_first_drip_time,
        ],
        clockSetBySession: () => this.takeTime(),
        cover: (work) => this.uiAlert.withLoadingSpinner(work),
      }),
    );
    session.readings.changes$.subscribe(() => this.takeMeasured());
    session.events$.subscribe((event) => this.brewTells(event));
    session.clock.ticks$.subscribe(() => this.clockTicked());
    this.session.set(session);
  }

  public getTime(): number {
    if (this.timer) {
      return this.timer.getSeconds();
    }

    return 0;
  }

  public async startListeningToScaleChange($event) {
    this.brewBrewingGraphEl.startListeningToScaleChange($event);
  }

  public async timerStarted(_cause: StartCause) {
    if (this.timer.isTimerRunning()) {
      //Maybe we got temperature threshold, bar threshold, and weight threshold, it could be three triggers. so we ignore that one
      return;
    }
    this.brewBrewingGraphEl.timerStarted(_cause);
    const { progress } = this.session();
    // Whoever has heard of the start can have thrown the brew away by now.
    if (!progress.records()) {
      return;
    }
    this.scaleRecording.set(true);
    if (!progress.awaitsShot()) {
      this.feelStart();
    }
  }

  /** The brew began: with the tap, or with the report of the machine. */
  protected feelStart(): void {
    if (
      this.settings.haptic_feedback_active &&
      this.settings.haptic_feedback_brew_started
    ) {
      this.hapticService.vibrate();
    }
  }

  public setCoffeeBloomingTime($event): void {
    this.noteMeasured('coffee_blooming_time');
    this.data.coffee_blooming_time = this.getTime();
    if (this.settings.brew_milliseconds) {
      this.data.coffee_blooming_time_milliseconds =
        this.timer.getMilliseconds();
    }
    this.brewCoffeeBloomingTime.setTime(
      this.data.coffee_blooming_time,
      this.data.coffee_blooming_time_milliseconds,
    );
    this.tellMark('bloom', this.session().clock.now(), 'user');
  }

  /** The time of this brew was entered in the dialog of its timer. */
  protected brewTimeEntered = false;

  /** The session has heard the tick by then, with which the brew can be over. */
  private clockTicked(): void {
    this.takeMeasured();
    this.brewTimeTicked();
    // What devices have written into the brew since the last one shows now, as that is a plain object.
    this.changeDetectorRef.markForCheck();
  }

  /** The clock was started or set here, of which the session does not know yet. */
  protected clockChanged(): void {
    this.takeTime();
    this.session().timeChanged();
    this.takeMeasured();
  }

  private takeTime(): void {
    this.brewTimeTicked();
    this.takeMeasured();
  }

  /** The brew has another time. */
  public brewTimeTicked(): void {
    const seconds = this.timer?.getSeconds() ?? 0;
    this.timerSeconds.set(seconds);
    this.brewStartedAt.update((before) =>
      brewStart(before, { seconds, beganAt: this.timer?.beganAt() }),
    );
    // A machine starts the timer without telling, so its ticks say it runs.
    const running = this.timer?.isTimerRunning() === true;
    this.recordings.note(this, running);
    if (running) {
      this.noteMeasured('brew_time');
    }
    if (this.timer) {
      this.data.brew_time = this.timer.getSeconds();
      if (this.settings.brew_milliseconds) {
        this.data.brew_time_milliseconds = this.timer.getMilliseconds();
      }
    } else {
      this.data.brew_time = 0;
      if (this.settings.brew_milliseconds) {
        this.data.brew_time_milliseconds = 0;
      }
    }
    this.writeCalculatedCoffeeBrewTime();
    this.timeTicked.next();
    this.brewBrewingGraphEl?.moveTimeAxis();
    this.speakBrewTime();
  }

  /**
   * Says the brew time from the timer's own ticks, so the time said is the
   * one shown and falls on the multiples of the interval.
   */
  private speakBrewTime() {
    if (
      !this.timer?.isTimerRunning() ||
      !spokenBrewValues(this.settings).time ||
      this.brewBrewingGraphEl?.awaitsShot()
    ) {
      this.spokenTimeStep = undefined;
      return;
    }
    const showsMilliseconds = this.settings.brew_milliseconds === true;
    const elapsedMs =
      this.timer.getSeconds() * 1000 +
      (showsMilliseconds ? this.timer.getMilliseconds() : 0);
    const { step, say } = brewTimeToSay(
      this.spokenTimeStep,
      elapsedMs,
      this.settings.text_to_speech_brew_time_interval,
      showsMilliseconds,
    );
    this.spokenTimeStep = step;
    if (say !== undefined) {
      this.textToSpeech.speakTime(
        this.translate.instant('TEXT_TO_SPEECH.TIME') + ' ' + say,
      );
    }
  }

  /**
   * Written into its element on every tick, as the timer writes its own
   * time: a signal would check the whole form every few milliseconds.
   */
  private writeCalculatedCoffeeBrewTime() {
    const element: HTMLElement | undefined =
      this.calculatedCoffeeBrewTime?.nativeElement;
    if (element) {
      element.textContent = this.data.getFormattedCoffeeBrewTime(
        this.language(),
      );
    }
  }

  public async timerStartPressed(_cause: StartCause) {
    // Without the brew time parameter there is no timer, and a brew records
    // only while it runs: a pressure or temperature threshold starts nothing.
    // The graph has said so when the device connected.
    if (!this.timer) {
      return;
    }
    // A tap, the button of the scale and a sensor can all ask for the start, also
    // while one of them still tares or waits. The clock belongs to the first.
    if (this.startPressedRunning || this.timer.isTimerRunning()) {
      return;
    }
    this.startPressedRunning = true;
    try {
      await this.startPressed(_cause);
    } finally {
      this.startPressedRunning = false;
    }
  }

  private standingTime(): StandingTime {
    return {
      seconds: this.data.brew_time,
      stored: this.isEdit,
      measured: this.measured.has('brew_time'),
      entered: this.brewTimeEntered,
      suppliers: this.brewBrewingGraphEl.sources(),
    };
  }

  private async startPressed(_cause: StartCause) {
    const { progress } = this.session();
    const time = timeAtStart(this.standingTime());
    if (time === 'makesWay') {
      this.timer.makeWay();
    }
    if (time === 'lockedByDevice' || time === 'lockedByMachine') {
      progress.tell({ kind: 'startRefused', why: time });
      this.uiAlert.showMessage(
        START_LOCKED[time],
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_TITLE',
        undefined,
        true,
      );
      return;
    }
    progress.starts();
    const open = await this.brewBrewingGraphEl.timerStartPressed(_cause);
    if (!open) {
      return;
    }

    if (
      isTap(_cause) &&
      this.settings.brew_timer_start_delay_active &&
      !(await this.startDelay())
    ) {
      return;
    }

    /** We need to do check changes, because the resolve with the timer start delay, destroys the angualr focus, so the graph does not update anymore when you come from the Detail-Repeat view (Don't ask me why) **/
    this.checkChanges();

    await this.timerStarted(_cause);
    if (progress.records()) {
      this.timer.startTimer();
    }
  }

  /**
   * Counts the seconds down that the settings put before the start, no longer
   * than the form is there. Resolves whether it still is, once the devices are
   * ready for the start.
   */
  private async startDelay(): Promise<boolean> {
    const seconds = this.settings.brew_timer_start_delay_time;
    const startingIn = (time: number) =>
      this.translate.instant('STARTING_IN', { time }) as string;
    const shown = this.uiAlert.showLoadingSpinner(startingIn(seconds));
    await lastValueFrom(
      interval(1000).pipe(
        map((passed) => seconds - 1 - passed),
        takeWhile((left) => left > 0),
        tap((left) =>
          this.uiAlert.setLoadingSpinnerMessage(startingIn(left), false),
        ),
        takeUntilDestroyed(this.destroyRef),
      ),
      { defaultValue: undefined },
    );
    // A message that is still coming in cannot be hidden.
    await shown;
    void this.uiAlert.hideLoadingSpinner();
    return (
      !this.destroyRef.destroyed && this.brewBrewingGraphEl.startDelayOver()
    );
  }

  /**
   * A time that is entered starts nothing at a machine: it can belong to a
   * brew that is over. The script of a Xenia follows the drip itself, see
   * setCoffeeDripTime().
   */
  public coffeeFirstDripTimeChanged(_event): void {
    if (this.brewFirstDripTime) {
      this.data.coffee_first_drip_time = this.brewFirstDripTime.getSeconds();
      if (this.settings.brew_milliseconds) {
        this.data.coffee_first_drip_time_milliseconds =
          this.brewFirstDripTime.getMilliseconds();
      }
    } else {
      this.data.coffee_first_drip_time = 0;
      this.data.coffee_first_drip_time_milliseconds = 0;
    }
  }

  public ignoreWeightClicked() {
    this.brewBrewingGraphEl.ignoreWeightClicked();
  }

  public unignoreWeightClicked() {
    this.brewBrewingGraphEl.unignoreWeightClicked();
  }

  /** The brew is over, and `_cause` has ended it. */
  public async timerPaused(_cause: StopCause) {
    // Before the first wait: what ends the countdown can come while the lag is
    // still stored.
    const countdown = this.claimCountdown(_cause);
    let ranOut: boolean;
    try {
      await this.followStop();
      ranOut = !!countdown && (await this.countDown(countdown.signal));
    } finally {
      if (this.savingCountdown === countdown) {
        this.savingCountdown = undefined;
      }
    }
    if (ranOut) {
      // Not awaited: a view that does not close must not hold back the save.
      void this.closeIfOpen(BrewFlowComponent.COMPONENT_ID);
      void this.closeIfOpen(BrewMaximizeControlsComponent.COMPONENT_ID);
      this.automaticSave.emit();
    } else if (this.waitsInForm(_cause, countdown?.signal)) {
      this.stopped.next();
    }
  }

  /**
   * Whether a brew that stopped goes on in the form. Not one that is saved, by
   * hand or by the countdown of a stop before, nor one that went on or was
   * reset during its own countdown. The barista mode goes on with the next
   * shot, so its live view stays.
   */
  private waitsInForm(_cause: StopCause, _countdown?: AbortSignal): boolean {
    return (
      !this.baristamode &&
      _cause !== 'saving' &&
      !this.savingCountdown &&
      !_countdown?.aborted
    );
  }

  /** The lag is learned and the barista mode gets its shot. */
  private async followStop(): Promise<void> {
    await this.learnWebhookLag();
    if (this.baristamode) {
      const prepSanremoDeviceCall = this.machine.connection()
        .driver as SanremoYOUDevice;

      const program = this.brewBrewingGraphEl.shotProgram;
      const shotData: SanremoShotData =
        prepSanremoDeviceCall.getActualShotData();
      // Before the lag is stored: that can take longer than the second after
      // which the brew is reset for the next shot.
      const brew = this.uiHelper.cloneData(this.data);
      const flowProfile = this.uiHelper.cloneData(
        this.brewBrewingGraphEl.flow_profile_raw,
      );
      const avgFlow = this.uiHelper.toFixedIfNecessary(
        this.brewBrewingGraphEl.getAvgFlow(),
        2,
      );
      try {
        const lesson = this.takeLagLesson();
        if (program && lesson && lesson.lag !== lesson.used) {
          this.uiLog.log(
            `[BBW] Auto-adjusting Lag Time from ${lesson.used} to ${lesson.lag}`,
          );
          await this.brewBrewingPreparationDeviceEl.setResidualLagTimeByProgram(
            sanremoProgramNamed(program).number,
            lesson,
          );
        }
      } catch (error) {
        this.uiLog.error('Sanremo lag time could not be learned', error);
      }

      try {
        const shotWeight = brew.brew_beverage_quantity;
        this.brewBrewingGraphEl.setLastShotInformation({
          program,
          grams: shotWeight,
          gramsPerSecond: avgFlow,
          seconds: brew.brew_time,
          millilitres: shotData.counterVol,
        });

        const { params } = this.data.preparationDeviceBrew;
        this.lastShotInformation.emit({
          shotWeight: shotWeight,
          avgFlow: avgFlow,
          brew,
          flowProfile,
          shotData: shotData,
          desiredWeight: program
            ? params[stopWeightParam('barista', program)]
            : 0,
          usedProfile: program ?? '',
        });
      } catch (error) {
        this.uiLog.error('Last shot information could not be handed on', error);
      }
    }
    if (
      this.settings.haptic_feedback_active &&
      this.settings.haptic_feedback_brew_stopped
    ) {
      this.hapticService.vibrate();
    }
  }

  /**
   * "Save brew automatically": a new brew that stopped, by hand or by itself,
   * is saved once a countdown has run out. A brew saved by hand needs none,
   * and a machine that reports its end several times gets no second one.
   */
  private claimCountdown(_cause: StopCause): AbortController | undefined {
    if (
      !this.settings.brew_save_automatic_active ||
      this.baristamode ||
      this.isEdit ||
      _cause === 'saving' ||
      this.savingCountdown
    ) {
      return undefined;
    }
    this.savingCountdown = new AbortController();
    return this.savingCountdown;
  }

  /**
   * Resolves whether the countdown ran out. Not when it was ended, nor for a
   * brew that runs again by then.
   */
  private async countDown(_end: AbortSignal): Promise<boolean> {
    if (_end.aborted || this.timer?.isTimerRunning()) {
      return false;
    }
    const role = await this.uiToast.showAutomaticSaveTimer(
      this.settings.brew_save_automatic_active_delay,
      _end,
    );
    return role !== 'cancel' && !_end.aborted;
  }

  private async closeIfOpen(_id: string): Promise<void> {
    try {
      await this.modalController.dismiss(undefined, undefined, _id);
    } catch {
      // Ionic rejects when no such view is open.
    }
  }

  /** The brew goes on, is reset, saved by hand, left or makes way for another: it saves itself no more. */
  public endAutomaticSave(): void {
    this.savingCountdown?.abort();
    this.savingCountdown = undefined;
  }

  /**
   * What the recorded shot teaches about the lag, which it does once: after
   * "Resume" it goes on as the same recording, also when its scale was away the
   * first time. `_cup`: what it weighed, when that is not in its last frame.
   */
  private takeLagLesson(_cup?: number): LagLesson | undefined {
    const { flow_profile_raw: recording, scaleLink } = this.brewBrewingGraphEl;
    if (recording === this.lagTaughtBy) {
      return undefined;
    }
    this.markLagTaught();
    // Without the scale nobody knows what has dripped since its last weight.
    return scaleLink.weighs() ? lagLesson(recording, _cup) : undefined;
  }

  /**
   * From now on the recorded shot teaches nothing about the lag. One that its
   * weight has not stopped still can: it may go on.
   */
  private markLagTaught(): void {
    const recording = this.brewBrewingGraphEl.flow_profile_raw;
    if (stoppedByWeight(recording)) {
      this.lagTaughtBy = recording;
    }
  }

  /**
   * The webhook's predictive stop learns its lag from a new brew it stopped,
   * by the rule the Sanremo learns with. Its frames end where it fired, so
   * the cup is what the scale weighed last.
   */
  private async learnWebhookLag(): Promise<void> {
    const webhookCfg = this.settings.brew_by_weight_webhook;
    const flow = this.brewBrewingGraphEl.flow_profile_raw;
    // Most users never switch the webhook on: nothing else is read then.
    if (
      !webhookCfg?.active ||
      !webhookLearns({
        webhook: webhookCfg,
        baristaMode: this.baristamode,
        called: this.brewBrewingGraphEl.webhookWasCalled,
        machineHadWeight: this.brewBrewingGraphEl.machineHasWeight,
        frames: flow?.brewbyweight?.length ?? 0,
      })
    ) {
      return;
    }
    const cup = flow.weight?.[flow.weight.length - 1]?.actual_weight;
    if (typeof cup !== 'number') {
      return;
    }
    try {
      const lesson = this.takeLagLesson(cup);
      if (lesson && lesson.lag !== lesson.used) {
        this.uiLog.log(
          `[Webhook BBW] Auto-adjusting lag from ${lesson.used}s to ${lesson.lag}s`,
        );
        await this.settingsCommands.change({
          brew_by_weight_webhook: { learnedLagTime: lesson.lag },
        });
      }
    } catch (error) {
      this.uiLog.error('Webhook lag could not be learned', error);
    }
  }

  public async tareScale(_event) {
    const scale = this.session()?.parts.scaleLink;
    if (scale?.connected()) {
      void scale.tare();
      this.session().progress.tell({ kind: 'tared', by: 'app' });
      this.beanScaleTakes = NO_BEAN_SCALE_TAKES;
      this.beanScaleHint = undefined;
      if (
        this.settings.haptic_feedback_active &&
        this.settings.haptic_feedback_tare
      ) {
        this.hapticService.vibrate();
      }
    }
  }

  /** The brew is saved: what the clocks of the user count until now belongs to it. */
  public takeRunningClocks(): void {
    this.brewMillTimer?.tellRunningTime();
    this.brewTemperatureTime?.tellRunningTime();
  }

  public temperatureTimeChanged(_event): void {
    if (this.brewTemperatureTime) {
      this.data.brew_temperature_time = this.brewTemperatureTime.getSeconds();
      if (this.settings.brew_milliseconds) {
        this.data.brew_temperature_time_milliseconds =
          this.brewTemperatureTime.getMilliseconds();
      }
    } else {
      this.data.brew_temperature_time = 0;
      this.data.brew_temperature_time_milliseconds = 0;
    }
  }

  public millTimerChanged(_event): void {
    this.touchedGrind.add('mill_timer');
    if (this.brewMillTimer) {
      this.data.mill_timer = this.brewMillTimer.getSeconds();
      if (this.settings.brew_milliseconds) {
        this.data.mill_timer_milliseconds =
          this.brewMillTimer.getMilliseconds();
      }
    } else {
      this.data.mill_timer = 0;
      this.data.mill_timer_milliseconds = 0;
    }
  }

  public coffeeBloomingTimeChanged(_event): void {
    if (this.brewCoffeeBloomingTime) {
      this.data.coffee_blooming_time = this.brewCoffeeBloomingTime.getSeconds();
      if (this.settings.brew_milliseconds) {
        this.data.coffee_blooming_time_milliseconds =
          this.brewCoffeeBloomingTime.getMilliseconds();
      }
    } else {
      this.data.coffee_blooming_time = 0;
      this.data.coffee_blooming_time_milliseconds = 0;
    }
  }

  public setChoosenPreparation() {
    this.choosenPreparation = this.data.getPreparation();
    this.preparationUuid.set(this.data.method_of_preparation ?? '');
    this.setUIParams();
  }
  public getPreparation(): Preparation {
    if (this.choosenPreparation === undefined) {
      this.setChoosenPreparation();
    }
    return this.choosenPreparation;
  }

  public chooseDateTime(_event) {
    if (this.platform.is('capacitor')) {
      _event.target.blur();
      _event.cancelBubble = true;
      _event.preventDefault();
      _event.stopImmediatePropagation();
      _event.stopPropagation();

      const myDate = new Date(); // From model.

      cordova.plugins.DateTimePicker.show({
        mode: 'datetime',
        date: myDate,
        okText: this.translate.instant('CHOOSE'),
        todayText: this.translate.instant('TODAY'),
        cancelText: this.translate.instant('CANCEL'),
        success: (newDate) => {
          this.customCreationDate = moment(newDate).toISOString();
          const newUnix = moment(this.customCreationDate).unix();
          if (newUnix !== this.data.config.unix_timestamp) {
            this.data.config.unix_timestamp = newUnix;
          }
        },
        error: () => {},
      });
    }
  }

  public changedRating() {
    if (typeof this.brewStars !== 'undefined') {
      this.brewStars.setRating(this.data.rating);
    }
  }

  public async downloadFlowProfile() {
    await this.uiExcel.exportBrewFlowProfile(
      this.brewBrewingGraphEl.flow_profile_raw,
    );
  }

  public hasWaterEntries(): boolean {
    return hasChoosableWater(this.uiWaterStorage.getAllEntries(), this.isEdit);
  }

  public async calculateBrixToTds() {
    const modal = await this.modalController.create({
      component: BrewBrixCalculatorComponent,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.35],
      // One sheet size only: the drag handle cannot change anything, so it stays
      // out of the tab order (Ionic 9 makes it a keyboard stop by default).
      handleBehavior: 'none',
      initialBreakpoint: 0.35,
      id: BrewBrixCalculatorComponent.COMPONENT_ID,
    });
    await modal.present();

    const { data } = await modal.onWillDismiss();
    if (data?.tds !== undefined) {
      this.data.tds = data.tds;
      // The tap in the sheet refreshes only the sheet.
      this.checkChanges();
    }
  }

  public async requestRefractometerRead() {
    if (this.refractometerConnected()) {
      await this.uiAlert.showLoadingSpinner();
      const refractometerDevice = this.bleManager.getRefractometerDevice();

      let refractometerSubscription;
      const hideLoadingSpinnerTimeout = setTimeout(async () => {
        try {
          await this.uiAlert.hideLoadingSpinner();
          refractometerSubscription.unsubscribe();
        } catch (ex) {}
      }, 5000);
      refractometerSubscription = refractometerDevice.resultEvent.subscribe(
        async () => {
          try {
            // We got triggered, cancel set timeout
            clearTimeout(hideLoadingSpinnerTimeout);
            refractometerSubscription.unsubscribe();
            await this.uiAlert.hideLoadingSpinner();
          } catch (ex) {}
        },
      );

      // Changed to the bottom, subscribe first, and start the loading spinner.
      refractometerDevice.requestRead();
    }
  }

  public async calculateBrewBeverageQuantity() {
    const modal = await this.modalController.create({
      component: BrewBeverageQuantityCalculatorComponent,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.5, 1],
      initialBreakpoint: 0.5,
      componentProps: {
        vesselWeight: this.vesselWeight(),
      },
      id: BrewBeverageQuantityCalculatorComponent.COMPONENT_ID,
    });
    await modal.present();

    const { data } = await modal.onWillDismiss();
    if (data !== undefined && data.brew_beverage_quantity > 0) {
      this.data.brew_beverage_quantity = this.uiHelper.toFixedIfNecessary(
        data.brew_beverage_quantity,
        1,
      );
      this.beverageTyped();
      this.checkChanges();
    }
  }

  private async __connectRefractometerDevice(_firstStart: boolean) {
    if (this.refractometerConnected()) {
      this.deattachToRefractometerChange();

      this.attachToRefractometerChanges();

      this.checkChanges();
    }
  }

  public checkChanges() {
    // Callers change plain fields of the brew in device callbacks: the next
    // tick refreshes the form, and no check finds it stale before.
    this.changeDetectorRef.markForCheck();
    // #507 Wrapping check changes in set timeout so all values get checked
    setTimeout(() => {
      this.changeDetectorRef.detectChanges();
      window.getComputedStyle(window.document.getElementsByTagName('body')[0]);
    }, 15);
  }

  /** To a tenth of a gram, 0 without a scale. */
  private getActualBluetoothWeight(): number {
    return this.uiHelper.toFixedIfNecessary(
      this.session()?.parts.scaleLink.weight() ?? 0,
      1,
    );
  }

  private async __loadLastBrew() {
    await this.startFrom(
      brewToStartFrom(
        this.prefill.index,
        this.data.method_of_preparation,
        this.settings,
        this.preparations(),
      ),
    );
  }

  /**
   * "Brew" at a method: the form starts with that method and, only where
   * presetting with the last brew is on, with the values of its last brew.
   */
  private async __loadLastBrewOf(preparation: Preparation) {
    this.data.method_of_preparation = preparation.config.uuid;
    this.setChoosenPreparation();
    await this.startFrom(
      lastBrewWith(this.prefill.index, preparation, this.settings),
    );
  }

  private async startFrom(_last: FoundBrew | undefined) {
    if (_last) {
      await this.__loadBrew(toLegacyBrew(_last.brew), false, _last.rule);
      return;
    }
    this.applyBeanPreset();
    // The machine connects without a brew to start from as well.
    await this.brewBrewingPreparationDeviceEl?.instancePreparationDevice();
  }

  private async __loadBrew(brew: Brew, _template: boolean, _rule?: BrewRule) {
    const { values, origins } = draftFrom(brew, {
      entry: _template ? 'repeat' : 'new',
      rule: _rule,
      values: this.data,
      preparation: this.getPreparation(),
      settings: this.settings,
      index: this.prefill.index,
      milliseconds: this.settings.brew_milliseconds,
      openBean: (_uuid) => {
        const bean = this.uiBeanStorage.getByUUID(_uuid) as Bean | undefined;
        return !!bean && !bean.finished;
      },
      openPreparation: (_uuid) => openEntry(this.preparations(), _uuid),
      openMill: (_uuid) => openEntry(this.millStore.entries(), _uuid),
      vesselOf: (_method) => this.vesselOfTheMethod(_method),
    });
    writeValues(this.data, values);
    if (origins.method_of_preparation) {
      this.setChoosenPreparation();
    }
    this.showTakenTimes(origins);

    this.applyBeanPreset();
    this.data.flow_profile = '';
    this.data.reference_flow_profile = new ReferenceGraph();
    // The values are plain fields; a tick during the await below would
    // otherwise skip the form and leave it showing the empty brew.
    this.changeDetectorRef.markForCheck();

    await this.brewBrewingPreparationDeviceEl?.instancePreparationDevice(
      brew,
      _template,
    );
  }

  /**
   * A timer that was built before its time was taken over shows it a moment
   * later. One that is built since starts with it, and one can be gone again,
   * e.g. for a grinder without timer.
   */
  private showTakenTimes(_taken: Origins): void {
    this.takenTimesTask = setTimeout(() => {
      const { data } = this;
      if (_taken.mill_timer) {
        this.brewMillTimer?.setTime(
          data.mill_timer,
          data.mill_timer_milliseconds,
        );
      }
      if (_taken.brew_temperature_time) {
        this.brewTemperatureTime?.setTime(
          data.brew_temperature_time,
          data.brew_temperature_time_milliseconds,
        );
      }
      if (_taken.brew_time) {
        this.timer?.setTime(data.brew_time, data.brew_time_milliseconds);
      }
      if (_taken.coffee_first_drip_time) {
        this.brewFirstDripTime?.setTime(
          data.coffee_first_drip_time,
          data.coffee_first_drip_time_milliseconds,
        );
      }
      if (_taken.coffee_blooming_time) {
        this.brewCoffeeBloomingTime?.setTime(
          data.coffee_blooming_time,
          data.coffee_blooming_time_milliseconds,
        );
      }
    }, 250);
  }

  public async showExtractionChart(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EXTRACTION_GRAPH,
    );
    //Animated false, else backdrop would sometimes not disappear and stay until user touches again.
    const popover = await this.modalCtrl.create({
      component: BrewPopoverExtractionComponent,
      animated: true,
      componentProps: { brew: this.data },
      id: BrewPopoverExtractionComponent.COMPONENT_ID,
      cssClass: 'popover-extraction',
      initialBreakpoint: 1,
    });
    await popover.present();
    const data = await popover.onWillDismiss();
  }

  /** Grind fields the user changed; a change of grinder leaves them. */
  private readonly touchedGrind = new Set<GrindField>();

  public touchGrind(field: GrindField): void {
    this.touchedGrind.add(field);
  }

  /**
   * The user chose a grinder or burrs. A new brew takes the grind fields of
   * them; an edited brew keeps what was stored.
   */
  public millChosen(): void {
    this.setChoosenMill();
    const mill = this.millStore
      .entries()
      .find((entry) => entry.config.uuid === this.data.mill);
    if (this.isEdit || !mill) {
      return;
    }
    const shown = managedBrewParameters(this.getPreparation(), this.settings);
    const burr = this.data.mill_burr || burrInMill(mill, this.prefill.index);
    const { origins, change } = changeMill(
      {
        entry: this.brewTemplate ? 'repeat' : 'new',
        values: valuesOfBrew(this.data),
        origins: Object.fromEntries(
          [...this.touchedGrind].map((field) => [field, { kind: 'own' }]),
        ),
      },
      { mill: mill.config.uuid, mill_burr: burr },
      {
        index: this.prefill.index,
        openMill: () => mill,
        shows: (field) => shown[field] === true,
        // Here they follow the grinder also while new brews start empty.
        fills: () => true,
      },
    );
    this.writeGrind(change.fields);
    if (shown.grind_size && !this.touchedGrind.has('grind_size')) {
      const burrName = showsBurrChoice(mill)
        ? activeBurrs(mill).find((entry) => entry.config.uuid === burr)?.name
        : undefined;
      this.announceGrind(
        burrName ? `${mill.name}, ${burrName}` : mill.name,
        origins.grind_size,
      );
    }
  }

  private writeGrind(fields: readonly FieldChange[]): void {
    for (const { field, became, after } of fields) {
      if (became !== 'changed' && became !== 'emptied') {
        continue;
      }
      Object.assign(this.data, after);
      if (field === 'mill_timer') {
        this.brewMillTimer?.setTime(
          this.data.mill_timer,
          this.data.mill_timer_milliseconds,
        );
      }
    }
  }

  private announceGrind(millName: string, origin: Origin | undefined): void {
    const rule = origin?.kind === 'prefilled' ? origin.rule : undefined;
    const key =
      rule === 'group-mill-preparation'
        ? 'BREW.GRIND_PREFILLED_BEAN'
        : rule === 'mill-preparation'
          ? 'BREW.GRIND_PREFILLED_MILL'
          : 'BREW.GRIND_EMPTIED';
    this.announcer.announce(
      this.translate.instant(key, {
        mill: millName,
        value: this.data.grind_size,
      }),
      'polite',
    );
  }

  public setChoosenMill(): void {
    if (this.data.mill) {
      this.choosenMill = this.data.getMill();
    } else {
      this.choosenMill = undefined;
    }
  }

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
}
