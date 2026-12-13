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
import { Subscription } from 'rxjs';

import { BrewPopoverExtractionComponent } from 'src/app/brew/brew-popover-extraction/brew-popover-extraction.component';
import { RefractometerDevice } from 'src/classes/devices/refractometerBluetoothDevice';
import { BeanModalSelectComponent } from '../../../app/beans/bean-modal-select/bean-modal-select.component';
import { BrewBeverageQuantityCalculatorComponent } from '../../../app/brew/brew-beverage-quantity-calculator/brew-beverage-quantity-calculator.component';
import { BrewBrixCalculatorComponent } from '../../../app/brew/brew-brix-calculator/brew-brix-calculator.component';
import { BrewFlowComponent } from '../../../app/brew/brew-flow/brew-flow.component';
import { BrewMaximizeControlsComponent } from '../../../app/brew/brew-maximize-controls/brew-maximize-controls.component';
import { VesselFieldComponent } from '../../../app/vessel/vessel-field/vessel-field.component';
import { VesselWording } from '../../../app/vessel/vessel-wording';
import {
  aroundBlockGroups,
  BREW_FORM_FIELDS,
  brewFieldGroups,
  brewFieldLayout,
  EMPTY_BREW_FIELD_LAYOUT,
} from '../../../brew-session/rules/brewFieldLayout';
import { storedBrewTexts } from '../../../brew-session/rules/brewSuggestions';
import {
  GraphDeviceState,
  graphDeviceStep,
} from '../../../brew-session/rules/graphDeviceStep';
import { AppEvent } from '../../../classes/appEvent/appEvent';
import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import { BluetoothScale, sleep } from '../../../classes/devices';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { MeticulousDevice } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import { SanremoShotData } from '../../../classes/preparationDevice/sanremo/sanremoShotData';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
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
import { AppEventType } from '../../../enums/appEvent/appEvent';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { MILL_FUNCTION_PIPE_ENUM } from '../../../enums/mills/millFunctionPipe';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBrewBeanPart } from '../../../interfaces/brew/iBrewBeanPart';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { BrewFunction } from '../../../pipes/brew/brewFunction';
import { KeysPipe } from '../../../pipes/keys';
import { MillFunction } from '../../../pipes/mill/millFunction';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../services/hapticService/haptic.service';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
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
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExcel } from '../../../services/uiExcel';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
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
import {
  beansFromPreviousBrew,
  hasBeanParts,
} from '../../../stores/brews/brew-bean-rules';
import {
  NO_SCALE_TAKES,
  scaleReading,
  scaleTake,
  ScaleTakes,
  scaleTakesWithoutPart,
} from '../../../stores/brews/brew-bean-scale-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  bloomTimerShown,
  dripTimerShown,
  hasActivePreparationTools,
  hasChoosableWater,
  MeasuredBrewField,
} from '../../../stores/brews/brew-visibility-rules';
import { liveRecordingRow } from '../../../stores/brews/live-view-rules';
import {
  beanAsGroup,
  GrindField,
  MillChangeFill,
  millChangeFill,
  prefillIndex,
} from '../../../stores/brews/prefill-rules';
import {
  FormShotImport,
  withShotTime,
} from '../../../stores/brews/shot-import-rules';
import {
  activeBurrs,
  burrUses,
  installedBurr,
  showsBurrChoice,
} from '../../../stores/mills/burr-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { styleOf } from '../../../stores/preparations/preparation-type-rules';
import {
  brewScaleStyle,
  differentRoles,
  readSetups,
} from '../../../stores/settings/scale-role-rules';
import {
  webhookLag,
  webhookLearns,
} from '../../../stores/settings/settings-rules';
import { ratingAsStars } from '../../../stores/settings/settings-view-rules';
import {
  beverageFromScale,
  BeverageNote,
  prefillsVessel,
  recentVesselUuids,
  vesselOfMethod,
} from '../../../stores/vessels/vessel-choice-rules';
import { vesselGrams } from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { BrewTimerComponent } from '../../brew-timer/brew-timer.component';
import { PhotoAddComponent } from '../../photo-add/photo-add.component';
import { SuggestionListComponent } from '../../suggestion-list/suggestion-list.component';
import { NEW_TIMER_STATUS } from '../../timer/timer-status';
import { TimerComponent } from '../../timer/timer.component';
import type { BrewBarAction } from '../../ui/brew-bar/brew-bar.component';
import {
  BeanPartScaleHint,
  BeanPartScaleRequest,
  BrewBeanPartsComponent,
} from '../brew-bean-parts/brew-bean-parts.component';
import {
  BrewBrewingGraphComponent,
  SCALE_BUTTON,
} from '../brew-brewing-graph/brew-brewing-graph.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { BrewScaleRowComponent } from '../brew-scale-row/brew-scale-row.component';

declare var cordova;

const NO_BEAN_SCALE_TAKES: Readonly<Record<BeanPartWeight, ScaleTakes>> = {
  grind_weight: NO_SCALE_TAKES,
  bean_weight_in: NO_SCALE_TAKES,
};

/** The buttons of the bar that only pass a tap on to the timer. */
const TIMER_BAR_ACTIONS: Partial<
  Record<BrewBarAction, (_timer: BrewTimerComponent) => void>
> = {
  start: (_timer) => _timer.__startTimer(undefined),
  timer: (_timer) => _timer.__startTimer(undefined),
  waitForScale: (_timer) => _timer.startListening(),
  finish: (_timer) => _timer.pauseTimer('click'),
  resume: (_timer) => _timer.__resumeTimer(),
  reset: (_timer) => _timer.reset(true),
  tare: (_timer) => _timer.__tareScale(),
};

@Component({
  selector: 'brew-brewing',
  templateUrl: './brew-brewing.component.html',
  styleUrls: ['./brew-brewing.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BrewScaleRowComponent,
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
    KeysPipe,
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
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly millStore = inject(MillStore);
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly announcer = inject(Announcer);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  readonly uiHelper = inject(UIHelper);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly eventQueue = inject(EventQueueService);
  private readonly hapticService = inject(HapticService);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly beanStore = inject(BeanStore);
  private readonly vesselStore = inject(VesselStore);
  private readonly vesselWords = inject(VesselWording);
  /** The vessel was chosen in this form; the method no longer changes it. */
  private vesselChosenByHand = false;
  /** How the beverage quantity was taken from the scale, below its field. */
  protected readonly beverageNote = signal('');
  /** The multiple of the speech interval the brew timer reached last. */
  private spokenTimeStep: number | undefined;
  private startPressedRunning = false;

  @ViewChild('timer', { static: false }) public timer: BrewTimerComponent;
  @ViewChild('brewBrewingGraphEl', { static: false })
  public brewBrewingGraphEl: BrewBrewingGraphComponent;
  /**
   * The graph of the blocks, there as soon as a method is chosen. The scale
   * buttons of the fields and the tare button of the toolbar read it; as a
   * signal query, a graph that comes during a check renders them again in
   * the same check. The brew's code keeps the field above.
   */
  public readonly graph =
    viewChild<BrewBrewingGraphComponent>('brewBrewingGraphEl');
  protected readonly flowProfileDownloadable = computed(
    () => this.graph()?.hasFlowProfile() === true,
  );
  @ViewChild('brewBrewingPreparationDeviceEl', { static: false })
  public brewBrewingPreparationDeviceEl: BrewBrewingPreparationDeviceComponent;
  /** The graph shows the machine this part connects to. */
  public readonly preparationDeviceSection = viewChild(
    'brewBrewingPreparationDeviceEl',
    { read: BrewBrewingPreparationDeviceComponent },
  );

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
  @Output() public dataChange = new EventEmitter<Brew>();

  @Input('baristamode') public baristamode: boolean = false;
  @Output() public lastShotInformation = new EventEmitter();
  public readonly baristaGraphShown = output<void>();
  /** The form has filled itself in (last brew, device, graph). */
  public readonly loaded = output<void>();

  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public brewQuantityTypeEnums = BREW_QUANTITY_TYPES_ENUM;
  public settings: Settings;
  // Changed by the date picker's callback.
  private readonly creationDate = signal('');
  public get customCreationDate(): string {
    return this.creationDate();
  }
  public set customCreationDate(value: string) {
    this.creationDate.set(value);
  }

  public maxBrewRating: number = 5;

  public refractometerDeviceSubscription: Subscription = undefined;
  private preparationMethodFocusedSubscription: Subscription = undefined;

  public brewFlowGraphSubject: EventEmitter<any> = new EventEmitter();
  public brewPressureGraphSubject: EventEmitter<any> = new EventEmitter();
  public brewTemperatureGraphSubject: EventEmitter<any> = new EventEmitter();
  public brewTimerTickedSubject: EventEmitter<any> = new EventEmitter();
  public maximizeFlowGraphIsShown: boolean = false;
  /** The live view is open; the form shows no second live picture then. */
  public readonly liveOpen = signal(false);

  public preparationDevice: XeniaDevice | MeticulousDevice = undefined;

  public PREPARATION_DEVICE_TYPE_ENUM = PreparationDeviceType;
  public readonly PreparationDeviceType = PreparationDeviceType;

  public readonly storedPressureProfiles = (): string[] =>
    storedBrewTexts(this.uiBrewStorage.getAllEntries(), 'pressure_profile');
  public readonly storedCoffeeTypes = (): string[] =>
    storedBrewTexts(this.uiBrewStorage.getAllEntries(), 'coffee_type');

  protected readonly MILL_FUNCTION_PIPE_ENUM = MILL_FUNCTION_PIPE_ENUM;

  /**
   * The settings and the chosen preparation the form is laid out by, until
   * the settings are available as a signal. Both are changed in place, so
   * setting the same object again counts as a change as well.
   */
  private readonly layoutSettings = signal<Settings>(undefined, {
    equal: () => false,
  });
  /** With two scales for different roles the devices show which one the brew looks for. */
  protected readonly scaleRowShown = computed(() => {
    const settings = this.layoutSettings();
    return (
      !this.isEdit &&
      settings !== undefined &&
      differentRoles(readSetups(settings))
    );
  });
  private readonly preparation = signal<Preparation>(undefined, {
    equal: () => false,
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
  /** A scale or machine delivers the weight; the graph sets it. */
  public readonly weightDelivered = signal(false);
  /**
   * The first drip button, only where the app does not detect the drip
   * itself; a detected time is changed by a tap on its mark in the graph.
   */
  protected readonly dripTimerShown = computed(() => {
    const weightDelivered = this.weightDelivered();
    return this.withLayout((preparation, settings) =>
      dripTimerShown(preparation, settings, weightDelivered),
    );
  });
  protected readonly espresso = computed(
    () => this.preparation()?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
  );
  /** The style of the method the form shows, e.g. for the title. */
  public readonly style = computed(() => {
    const preparation = this.preparation();
    return preparation ? styleOf(preparation) : undefined;
  });
  // Waters and the refractometer change in storage and Bluetooth callbacks.
  protected readonly uiHasWaterEntries = signal(false);
  protected readonly uiRefractometerConnected = signal(false);
  /**
   * The ratio of the maximized flow while the timer stands. The scale, the
   * machine and the form write the quantities as plain fields, so each of them
   * publishes the ratio here; an unchanged ratio notifies nobody.
   */
  public readonly brewRatio = signal('1 / ?');
  /**
   * What the timer and the devices measured in this brew. Saving keeps it,
   * also when its field is switched off.
   */
  public readonly measured = new Set<MeasuredBrewField>();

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
  private beanScaleReadings: Subscription | undefined;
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
  /** The cards of fields before and after the blocks of machine and graph. */
  protected readonly groups = computed(() =>
    aroundBlockGroups(brewFieldGroups(this.brewFields())),
  );

  private readonly brewTimer = viewChild('timer', { read: BrewTimerComponent });
  private readonly ratingRange = viewChild('ratingRange', { read: ElementRef });
  /** Whole seconds of the timer, so the bar renders once a second. */
  private readonly timerSeconds = signal(0);
  /** The buttons of the bar "Brewing" of the add and edit form. */
  public readonly barButtons = computed(() => {
    const timer = this.brewTimer();
    const status = timer?.status() ?? NEW_TIMER_STATUS;
    const graph = this.graph();
    const scale = graph?.uiSmartScaleConnected === true;
    const autoStart =
      this.settings?.bluetooth_scale_listening_threshold_active === true;
    return brewBarButtons({
      started: status.started,
      running: status.running,
      hasTime: status.hasTime,
      listening: scale && autoStart && timer?.showListeningButton === false,
      scale,
      canTare: graph?.uiSmartScaleSupportsTaring === true,
      autoStart,
      machine: !!this.preparationDeviceSection()?.sanremoStart(),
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
    const timerAction = TIMER_BAR_ACTIONS[_action];
    if (timerAction) {
      timerAction(timer);
      return;
    }
    switch (_action) {
      case 'startNow':
        this.brewBrewingGraphEl?.deattachToScaleListening();
        timer.__startTimer(undefined);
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
        timer.bloomTime();
        this.announceTaken('BREW_DATA_COFFEE_BLOOMING_TIME');
        break;
      case 'drip':
        timer.dripTime();
        this.announceTaken('BREW_DATA_COFFEE_FIRST_DRIP_TIME');
        break;
      case 'rate':
        this.focusRating();
        break;
    }
  }

  /**
   * "Recording · 0:24 · Live ›" at the top of the form while the brew runs
   * with a device and the live view is closed.
   */
  protected readonly recordingRow = computed(() => {
    const graph = this.graph();
    return (
      !!graph &&
      liveRecordingRow(
        {
          scale: graph.uiSmartScaleConnected,
          pressure: graph.uiPressureConnected,
          temperature: graph.uiTemperatureConnected,
          machine: graph.uiPreparationDeviceType ?? null,
          espresso: this.espresso(),
        },
        this.barButtons().phase,
        this.liveOpen(),
      )
    );
  });

  /** The scale reached the first drip threshold of an espresso. */
  public firstDripDetected(): void {
    this.setCoffeeDripTime(undefined);
    this.announcer.announce(this.translate.instant('LIVE.FIRST_DRIP'));
  }

  /** "Undo" of the origin line: the form as before the import. */
  protected undoShotImport(): void {
    this.brewBrewingPreparationDeviceEl?.undoShotImport();
    this.announcer.announce(
      this.translate.instant('SHOT_IMPORT.UNDONE') as string,
    );
  }

  /** "Bloom time, 0:40": the value went into its field, the button is gone. */
  private announceTaken(_label: string): void {
    this.announcer.announce(
      `${this.translate.instant(_label)}, ${brewBarClock(this.timer.getSeconds())}`,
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
    // After rendering, so a graph shown for the new method exists.
    afterRenderEffect(() =>
      this.followGraphDevices({
        graph: this.graph(),
        espresso: this.espresso(),
      }),
    );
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
        void _now.graph.preparationChanged();
      }
    });
  }

  public openURL(_url) {
    if (_url) {
      this.uiHelper.openExternalWebpage(_url);
    }
  }
  private withLayout(
    rule: (preparation: Preparation, settings: Settings) => boolean,
  ): boolean {
    const settings = this.layoutSettings();
    const preparation = this.preparation();
    return !!settings && !!preparation && rule(preparation, settings);
  }

  public setUIParams() {
    this.uiHasWaterEntries.set(this.hasWaterEntries());
    this.uiRefractometerConnected.set(this.refractometerConnected());
  }
  public pinFormatter(value: any) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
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

        this.applyBeanPreset();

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
        brewComponent: this,
        brew: this.data,
        brewTimerTickedEvent: this.brewTimerTickedSubject,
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
    this.publishBrewRatio();

    const modal = await this.modalController.create({
      component: BrewFlowComponent,

      id: BrewFlowComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      componentProps: {
        brewComponent: this,
        brew: this.data,
        brewFlowGraphEvent: this.brewFlowGraphSubject,
        brewPressureGraphEvent: this.brewPressureGraphSubject,
        brewTemperatureGraphEvent: this.brewTemperatureGraphSubject,
        brewTimerTickedEvent: this.brewTimerTickedSubject,
      },
    });

    await modal.present();
    await modal.onWillDismiss();
    // Also when the automatic save closes the view by its id: the form shows through its leave animation.
    this.brewBrewingGraphEl?.closeMaximized();
    this.maximizeFlowGraphIsShown = false;
    this.liveOpen.set(false);
  }

  public ngOnDestroy() {
    this.deattachToRefractometerChange();
    this.deattachToPreparationMethodFocused();
    try {
      this.brewBrewingGraphEl?.destroy();
    } catch (ex) {}
  }

  public preparationMethodFocused() {
    this.deattachToPreparationMethodFocused();
    const eventSubs = this.eventQueue.on(
      AppEventType.PREPARATION_SELECTION_CHANGED,
    );
    this.preparationMethodFocusedSubscription = eventSubs.subscribe((next) => {
      // The graph follows the method on its own, see followGraphDevices.
      this.setChoosenPreparation();
      this.resetPreparationTools();
      if (
        !this.isEdit &&
        !this.vesselChosenByHand &&
        prefillsVessel(this.getPreparation(), this.settings)
      ) {
        this.data.vessel = this.vesselOfTheMethod();
      }
      this.deattachToPreparationMethodFocused();
    });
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

  public setCoffeeDripTime($event): void {
    this.measured.add('coffee_first_drip_time');
    this.data.coffee_first_drip_time = this.getTime();
    if (this.settings.brew_milliseconds) {
      this.data.coffee_first_drip_time_milliseconds =
        this.timer.getMilliseconds();
    }
    this.brewFirstDripTime?.setTime(
      this.data.coffee_first_drip_time,
      this.data.coffee_first_drip_time_milliseconds,
    );

    this.brewBrewingGraphEl.setFirstDripFromMachine();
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
    this.beanScaleReadings?.unsubscribe();
    if (this.watchedScale) {
      this.changeBeanScaleTakes((_takes) => scaleReading(_takes, 0));
    }
    this.watchedScale = scale;
    this.beanScaleReadings = scale.weightChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((_weight) =>
        this.changeBeanScaleTakes((_takes) =>
          scaleReading(_takes, _weight.actual),
        ),
      );
  }

  /**
   * Called to brew directly with a bean: with this bean alone, also when the
   * last brew used several. The dose stays.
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

  public bluetoothScaleSetBrewQuantityWeight() {
    this.measured.add('brew_quantity');
    this.data.brew_quantity = this.getActualBluetoothWeight();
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
      this.graph()?.scaleTaredWithLoad === true,
    );
    this.measured.add('brew_beverage_quantity');
    this.data.brew_beverage_quantity = this.uiHelper.toFixedIfNecessary(
      taken.quantity,
      2,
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

  /** The current vessel used last with the method of the brew, else none. */
  private vesselOfTheMethod(): string {
    return vesselOfMethod(
      recentVesselUuids(
        this.brewUsage.storedBrewsOf(
          'method_of_preparation',
          this.data.method_of_preparation,
        ),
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

  public deattachToPreparationMethodFocused() {
    if (this.preparationMethodFocusedSubscription) {
      this.preparationMethodFocusedSubscription.unsubscribe();
      this.preparationMethodFocusedSubscription = undefined;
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
    this.layoutSettings.set(this.settings);
    // Parameters can change while the form is open, e.g. connecting a
    // refractometer switches TDS on. Settings and preparations are changed in
    // place, so the fields are laid out again with the objects at hand.
    this.uiSettingsStorage
      .attachOnEvent()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.layoutSettings.set(this.settings));
    this.uiPreparationStorage
      .attachOnEvent()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.preparation.set(this.choosenPreparation));
    if (!this.data.config.uuid) {
      this.customCreationDate = moment().toISOString();
    } else {
      this.customCreationDate = moment
        .unix(this.data.config.unix_timestamp)
        .toISOString();
    }

    this.maxBrewRating = this.settings.brew_rating;
    this.setChoosenPreparation();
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

  public async timerStarted(_event) {
    if (this.timer.isTimerRunning()) {
      //Maybe we got temperature threshold, bar threshold, and weight threshold, it could be three triggers. so we ignore that one
      return;
    }
    this.brewBrewingGraphEl.timerStarted(_event);
    this.scaleRecording.set(true);
    if (
      this.settings.haptic_feedback_active &&
      this.settings.haptic_feedback_brew_started
    ) {
      this.hapticService.vibrate();
    }
  }

  public setCoffeeBloomingTime($event): void {
    this.measured.add('coffee_blooming_time');
    this.data.coffee_blooming_time = this.getTime();
    if (this.settings.brew_milliseconds) {
      this.data.coffee_blooming_time_milliseconds =
        this.timer.getMilliseconds();
    }
    this.brewCoffeeBloomingTime.setTime(
      this.data.coffee_blooming_time,
      this.data.coffee_blooming_time_milliseconds,
    );
  }

  public brewTimeTicked(_event): void {
    this.timerSeconds.set(this.timer?.getSeconds() ?? 0);
    // A machine starts the timer without telling, so its ticks say it runs.
    if (this.timer?.isTimerRunning()) {
      this.measured.add('brew_time');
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
    this.brewTimerTickedSubject.next(true);
    this.brewBrewingGraphEl?.timerTicked();
    this.speakBrewTime();
  }

  /**
   * Says the brew time from the timer's own ticks, so the time said is the
   * one shown and falls on the multiples of the interval.
   */
  private speakBrewTime() {
    if (
      !this.timer?.isTimerRunning() ||
      !spokenBrewValues(this.settings).time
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
      element.textContent = this.data.getFormattedCoffeeBrewTime();
    }
  }

  public async timerStartPressed(_event) {
    // Without the brew time parameter there is no timer, and a brew records
    // only while it runs: a pressure or temperature threshold starts nothing.
    // The graph has said so when the device connected.
    if (!this.timer) {
      return;
    }
    // The app and the scale button may both start while one still tares or waits.
    if (this.startPressedRunning) {
      return;
    }
    this.startPressedRunning = true;
    try {
      await this.startPressed(_event);
    } finally {
      this.startPressedRunning = false;
    }
  }

  private async startPressed(_event) {
    if (this.data.brew_time > 0) {
      if (
        this.brewBrewingGraphEl.smartScaleConnected() ||
        this.brewBrewingGraphEl.pressureDeviceConnected() ||
        this.brewBrewingGraphEl.temperatureDeviceConnected() ||
        !this.platform.is('capacitor')
      ) {
        this.uiAlert.showMessage(
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_TITLE',
          undefined,
          true,
        );
        return;
      } else if (
        this.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
        this.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
          PreparationDeviceType.METICULOUS
      ) {
        this.uiAlert.showMessage(
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_TITLE',
          undefined,
          true,
        );
        return;
      }
    }
    await this.brewBrewingGraphEl.timerStartPressed(_event);

    if (
      _event !== 'AUTO_LISTEN_SCALE' &&
      _event !== 'AUTO_START_PRESSURE' &&
      _event !== 'AUTO_START_TEMPERATURE' &&
      _event !== SCALE_BUTTON
    ) {
      if (this.settings.brew_timer_start_delay_active) {
        await new Promise((resolve) => {
          let delayCounter = this.settings.brew_timer_start_delay_time;
          this.uiAlert.showLoadingSpinner(
            this.translate.instant('STARTING_IN', {
              time: delayCounter,
            }),
          );
          const delayIntv = setInterval(() => {
            delayCounter = delayCounter - 1;
            if (delayCounter <= 0) {
              this.uiAlert.hideLoadingSpinner();
              clearInterval(delayIntv);
              resolve(undefined);
            } else {
              this.uiAlert.setLoadingSpinnerMessage(
                this.translate.instant('STARTING_IN', {
                  time: delayCounter,
                }),
                false,
              );
            }
          }, 1000);
        });
      }
    }

    /** We need to do check changes, because the resolve with the timer start delay, destroys the angualr focus, so the graph does not update anymore when you come from the Detail-Repeat view (Don't ask me why) **/
    this.checkChanges();

    await this.timerStarted(_event);
    this.timer.startTimer();
  }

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

    this.brewBrewingGraphEl.coffeeFirstDripTimeChanged(_event);
  }

  public async timerResumedPressed(_event) {
    await this.timerResumed(_event);
    this.timer.resumeTimer();
  }

  public async timerResumed(_event) {
    await this.brewBrewingGraphEl.timerResumed(_event);
  }

  public ignoreWeightClicked() {
    this.brewBrewingGraphEl.ignoreWeightClicked();
  }

  public unignoreWeightClicked() {
    this.brewBrewingGraphEl.unignoreWeightClicked();
  }

  public async timerPaused(_event) {
    await this.brewBrewingGraphEl.timerPaused(_event);
    await this.learnWebhookLag();
    if (this.baristamode) {
      const prepSanremoDeviceCall: SanremoYOUDevice = this
        .brewBrewingPreparationDeviceEl.preparationDevice as SanremoYOUDevice;

      const lastRunnedProgramm: number =
        prepSanremoDeviceCall.lastRunnedProgramm;
      const shotData: SanremoShotData =
        prepSanremoDeviceCall.getActualShotData();
      try {
        if (
          this.brewBrewingGraphEl.flow_profile_raw &&
          this.brewBrewingGraphEl.flow_profile_raw.weight.length > 0
        ) {
          let oldResidualLagTime =
            prepSanremoDeviceCall.getResidualLagTimeByProgram(
              lastRunnedProgramm,
            );

          // 1. Calculate the new value
          const newLagTime = this.calculateNextResidualLagTime(
            this.brewBrewingGraphEl.flow_profile_raw,
            oldResidualLagTime,
          );

          // 2. Update and Save if changed
          if (newLagTime !== oldResidualLagTime) {
            this.uiLog.log(
              `[BBW] Auto-adjusting Lag Time from ${oldResidualLagTime} to ${newLagTime}`,
            );
            await this.brewBrewingPreparationDeviceEl.setResidualLagTimeByProgram(
              lastRunnedProgramm,
              newLagTime,
            );
          }
        }
      } catch (ex) {}

      try {
        const shotWeight = this.data.brew_beverage_quantity;
        const avgFlow = this.uiHelper.toFixedIfNecessary(
          this.brewBrewingGraphEl.getAvgFlow(),
          2,
        );

        this.brewBrewingGraphEl.setLastShotInformation(
          shotWeight,
          avgFlow,
          this.data.brew_time,
        );

        let desired_beverage_quantity: number = 0;
        let usedProfile: string = '';
        if (prepSanremoDeviceCall.lastRunnedProgramm === 1) {
          usedProfile = 'P1';
          desired_beverage_quantity =
            this.data.preparationDeviceBrew.params.stopAtWeightP1;
        } else if (prepSanremoDeviceCall.lastRunnedProgramm === 2) {
          usedProfile = 'P2';
          desired_beverage_quantity =
            this.data.preparationDeviceBrew.params.stopAtWeightP2;
        } else if (prepSanremoDeviceCall.lastRunnedProgramm === 3) {
          usedProfile = 'P3';
          desired_beverage_quantity =
            this.data.preparationDeviceBrew.params.stopAtWeightP3;
        } else if (prepSanremoDeviceCall.lastRunnedProgramm === 4) {
          usedProfile = 'M';
          desired_beverage_quantity =
            this.data.preparationDeviceBrew.params.stopAtWeightM;
        }

        this.lastShotInformation.emit({
          shotWeight: shotWeight,
          avgFlow: avgFlow,
          brew: this.uiHelper.cloneData(this.data),
          flowProfile: this.uiHelper.cloneData(
            this.brewBrewingGraphEl.flow_profile_raw,
          ),
          shotData: shotData,
          desiredWeight: desired_beverage_quantity,
          usedProfile: usedProfile,
        });
      } catch (ex) {}
    }
    if (
      this.settings.haptic_feedback_active &&
      this.settings.haptic_feedback_brew_stopped
    ) {
      this.hapticService.vibrate();
    }
    if (this.settings.brew_save_automatic_active && !this.baristamode) {
      const delayTimer = this.settings.brew_save_automatic_active_delay;
      const response = await this.uiToast.showAutomaticSaveTimer(delayTimer);
      if (response !== 'cancel') {
        this.eventQueue.dispatch(
          new AppEvent(AppEventType.BREW_AUTOMATIC_SAVE, undefined),
        );

        setTimeout(() => {
          try {
            this.modalController.dismiss(
              null,
              null,
              BrewFlowComponent.COMPONENT_ID,
            );
            this.modalController.dismiss(
              null,
              null,
              BrewMaximizeControlsComponent.COMPONENT_ID,
            );
          } catch (ex) {}
        }, 250);
      }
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
        machineConnected:
          this.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() ??
          false,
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
      const currentLag = webhookLag(webhookCfg);
      const newLag = this.calculateNextResidualLagTime(flow, currentLag, cup);
      if (newLag !== currentLag) {
        this.uiLog.log(
          `[Webhook BBW] Auto-adjusting lag from ${currentLag}s to ${newLag}s`,
        );
        webhookCfg.learnedLagTime = newLag;
        await this.uiSettingsStorage.saveSettings(this.settings);
      }
    } catch (error) {
      this.uiLog.error('Webhook lag could not be learned', error);
    }
  }

  /** `finalWeight`: the cup; by default the last frame, which a machine writes after its stop too. */
  private calculateNextResidualLagTime(
    history: BrewFlow,
    currentLag: number,
    finalWeight = history.brewbyweight[history.brewbyweight.length - 1]
      .actual_scale_weight,
  ): number {
    const MIN_LAG = 0.1;
    const MAX_LAG = 2.0;
    const STEP_SIZE = 0.05;
    const SMOOTHING_FACTOR = 0.5;

    // 1. Find the trigger frame (when stop was requested)
    const triggerFrame = history.brewbyweight.find(
      (row) => row.calc_exceeds_weight === true,
    );

    // Safety: If manual stop (no trigger found), do nothing
    if (!triggerFrame) {
      return currentLag;
    }

    // 2. Get Data
    // Ensure we parse numbers correctly
    const flowAtTrigger = triggerFrame.average_flow_rate;
    const targetWeight = triggerFrame.target_weight;

    // Safety: Invalid flow
    if (!flowAtTrigger || flowAtTrigger < 0.1) {
      return currentLag;
    }

    // 3. Calculate Logic
    const weightError = finalWeight - targetWeight;
    const timeCorrection = weightError / flowAtTrigger;
    const idealLag = currentLag + timeCorrection;

    // 4. Smoothing
    let newLag =
      currentLag * (1 - SMOOTHING_FACTOR) + idealLag * SMOOTHING_FACTOR;

    // 5. Constraints
    if (newLag < MIN_LAG) newLag = MIN_LAG;
    if (newLag > MAX_LAG) newLag = MAX_LAG;

    // 6. Rounding to 0.05
    return parseFloat(
      Number(Math.round(newLag / STEP_SIZE) * STEP_SIZE).toFixed(2),
    );
  }

  public async tareScale(_event) {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale) {
      const graph = this.graph();
      if (graph) {
        graph.appTares(scale);
      } else {
        void scale.tare();
      }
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

  public async timerReset(_event) {
    await this.brewBrewingGraphEl.timerReset(_event);
    this.scaleRecording.set(false);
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
    this.preparation.set(this.choosenPreparation);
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

  /**
   * This function is triggered outside of add/edit component, because the uuid is not existing on adding at start
   * @param _uuid
   */
  public async saveFlowProfile(_uuid: string): Promise<string> {
    try {
      const savingPath = 'brews/' + _uuid + '_flow_profile.json';
      await this.uiFileHelper.replaceInternalFileFromText(
        JSON.stringify(this.brewBrewingGraphEl.flow_profile_raw),
        savingPath,
      );
      return savingPath;
    } catch (ex) {
      return '';
    }
  }

  /**
   * This function is triggered outside of add/edit component, because the uuid is not existing on adding at start
   * @param _uuid
   */
  public async saveReferenceFlowProfile(_uuid: string): Promise<string> {
    try {
      const savingPath = 'importedGraph/' + _uuid + '_flow_profile.json';
      await this.uiFileHelper.replaceInternalFileFromText(
        JSON.stringify(this.brewBrewingGraphEl.reference_profile_raw),
        savingPath,
      );
      return savingPath;
    } catch (ex) {
      return '';
    }
  }

  public getActualScaleWeight() {
    try {
      return this.uiHelper.toFixedIfNecessary(
        this.bleManager.getScale().getWeight(),
        1,
      );
    } catch (ex) {
      return 0;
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

  public publishBrewRatio() {
    if (this.data) {
      this.brewRatio.set(
        this.data.getBrewRatio(this.translate.getCurrentLang() ?? 'en'),
      );
    }
  }

  public checkChanges() {
    this.publishBrewRatio();
    // Callers change plain fields of the brew in device callbacks: the next
    // tick refreshes the form, and no check finds it stale before.
    this.changeDetectorRef.markForCheck();
    // #507 Wrapping check changes in set timeout so all values get checked
    setTimeout(() => {
      this.changeDetectorRef.detectChanges();
      window.getComputedStyle(window.document.getElementsByTagName('body')[0]);
    }, 15);
  }

  private getActualBluetoothWeight() {
    try {
      const scale: BluetoothScale = this.bleManager.getScale();
      return this.uiHelper.toFixedIfNecessary(scale.getWeight(), 1);
    } catch (ex) {
      return 0;
    }
  }

  private async __loadLastBrew() {
    let wasAnythingLoaded: boolean = false;
    if (
      this.settings.manage_parameters.set_last_coffee_brew ||
      this.getPreparation().manage_parameters.set_last_coffee_brew
    ) {
      const brews: Array<Brew> = this.uiBrewStorage.getAllEntries();
      if (brews.length > 0) {
        const sortedBrews = UIBrewHelper.sortBrews(brews);
        const lastBrew: Brew = sortedBrews[0];
        await this.__loadBrew(lastBrew, false);
        wasAnythingLoaded = true;
      }
    }
    if (!wasAnythingLoaded) {
      //If we didn't load any brew, we didn't fire instancePreparationDevice with a brew, so we need to fire it here in the end at all.
      if (this.brewBrewingPreparationDeviceEl) {
        await this.brewBrewingPreparationDeviceEl.instancePreparationDevice();
      }
    }
  }

  /**
   * "Brew" at a method: the form starts with that method and, only where
   * presetting with the last brew is on, with the values of its last brew.
   */
  private async __loadLastBrewOf(preparation: Preparation) {
    this.data.method_of_preparation = preparation.config.uuid;
    this.setChoosenPreparation();
    const lastBrew =
      this.settings.manage_parameters.set_last_coffee_brew ||
      preparation.manage_parameters.set_last_coffee_brew
        ? UIBrewHelper.sortBrews(
            this.uiBrewStorage
              .getAllEntries()
              .filter(
                (brew) =>
                  brew.method_of_preparation === preparation.config.uuid,
              ),
          )[0]
        : undefined;
    if (lastBrew) {
      await this.__loadBrew(lastBrew, false);
    } else if (this.brewBrewingPreparationDeviceEl) {
      await this.brewBrewingPreparationDeviceEl.instancePreparationDevice();
    }
  }

  private async __loadBrew(brew: Brew, _template: boolean) {
    if (
      this.settings.default_last_coffee_parameters.method_of_preparation ||
      _template === true
    ) {
      const brewPreparation: IPreparation = this.uiPreparationStorage.getByUUID(
        brew.method_of_preparation,
      );
      if (brewPreparation && !brewPreparation.finished) {
        this.data.method_of_preparation = brewPreparation.config.uuid;
        /**We need to set the choosen preparation here, else we get the wrong reference,
         *  after we've changed the getPreparation to temporary store
         *  to not always request the database**/
        this.setChoosenPreparation();
      }
    }
    let checkData: Settings | Preparation;
    if (
      _template === true &&
      this.getPreparation().use_custom_parameters === true &&
      this.getPreparation()?.repeat_coffee_parameters?.repeat_coffee_active ===
        true
    ) {
      checkData = this.getPreparation();
    } else if (
      _template === false &&
      this.getPreparation().use_custom_parameters === true &&
      this.getPreparation().manage_parameters.set_last_coffee_brew === true
    ) {
      checkData = this.getPreparation();
    } else {
      checkData = this.settings;
    }

    const previousBeans = beansFromPreviousBrew(
      brew,
      _template === true
        ? checkData.repeat_coffee_parameters
        : checkData.default_last_coffee_parameters,
      (_uuid) => {
        const bean: IBean = this.uiBeanStorage.getByUUID(_uuid);
        return !!bean && !bean.finished;
      },
    );
    if (previousBeans?.bean) {
      this.data.bean = previousBeans.bean;
    }

    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.grind_size) ||
      (_template === true && checkData.repeat_coffee_parameters.grind_size)
    ) {
      this.data.grind_size = brew.grind_size;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.grind_weight) ||
      (_template === true && checkData.repeat_coffee_parameters.grind_weight)
    ) {
      this.data.grind_weight = brew.grind_weight;
    }

    if (
      (_template === false && checkData.default_last_coffee_parameters.mill) ||
      (_template === true && checkData.repeat_coffee_parameters.mill)
    ) {
      if (brew.mill) {
        const brewMill = this.millStore
          .entries()
          .find((mill) => mill.config.uuid === brew.mill);
        if (brewMill && !brewMill.finished) {
          this.data.mill = brewMill.config.uuid;
        }
      }
    }

    if (this.brewMillTimer) {
      if (
        (_template === false &&
          checkData.default_last_coffee_parameters.mill_timer) ||
        (_template === true && checkData.repeat_coffee_parameters.mill_timer)
      ) {
        this.data.mill_timer = brew.mill_timer;
        if (this.settings.brew_milliseconds) {
          this.data.mill_timer_milliseconds = brew.mill_timer_milliseconds;
        }
        // The field can be gone by then, e.g. for a grinder without timer; a new one starts with the data.
        setTimeout(() => {
          this.brewMillTimer?.setTime(
            this.data.mill_timer,
            this.data.mill_timer_milliseconds,
          );
        }, 250);
      }
    }

    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.mill_speed) ||
      (_template === true && checkData.repeat_coffee_parameters.mill_speed)
    ) {
      this.data.mill_speed = brew.mill_speed;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.pressure_profile) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.pressure_profile)
    ) {
      this.data.pressure_profile = brew.pressure_profile;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.brew_temperature) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.brew_temperature)
    ) {
      this.data.brew_temperature = brew.brew_temperature;
    }

    if (this.brewTemperatureTime) {
      if (
        (_template === false &&
          checkData.default_last_coffee_parameters.brew_temperature_time) ||
        (_template === true &&
          checkData.repeat_coffee_parameters.brew_temperature_time)
      ) {
        this.data.brew_temperature_time = brew.brew_temperature_time;
        if (this.settings.brew_milliseconds) {
          this.data.brew_temperature_time_milliseconds =
            brew.brew_temperature_time_milliseconds;
        }
        setTimeout(() => {
          this.brewTemperatureTime?.setTime(
            this.data.brew_temperature_time,
            this.data.brew_temperature_time_milliseconds,
          );
        }, 250);
      }
    }

    if (this.timer) {
      if (
        (_template === false &&
          checkData.default_last_coffee_parameters.brew_time) ||
        (_template === true && checkData.repeat_coffee_parameters.brew_time)
      ) {
        this.data.brew_time = brew.brew_time;
        if (this.settings.brew_milliseconds) {
          this.data.brew_time_milliseconds = brew.brew_time_milliseconds;
        }
        setTimeout(() => {
          this.timer?.setTime(
            this.data.brew_time,
            this.data.brew_time_milliseconds,
          );
        }, 250);
      }
    }

    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.brew_quantity) ||
      (_template === true && checkData.repeat_coffee_parameters.brew_quantity)
    ) {
      this.data.brew_quantity = brew.brew_quantity;
      this.data.brew_quantity_type = brew.brew_quantity_type;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.coffee_type) ||
      (_template === true && checkData.repeat_coffee_parameters.coffee_type)
    ) {
      this.data.coffee_type = brew.coffee_type;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.coffee_concentration) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.coffee_concentration)
    ) {
      this.data.coffee_concentration = brew.coffee_concentration;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.coffee_first_drip_time) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.coffee_first_drip_time)
    ) {
      this.data.coffee_first_drip_time = brew.coffee_first_drip_time;
      if (this.settings.brew_milliseconds) {
        this.data.coffee_first_drip_time_milliseconds =
          brew.coffee_first_drip_time_milliseconds;
      }

      setTimeout(() => {
        if (this.brewFirstDripTime) {
          this.brewFirstDripTime.setTime(
            this.data.coffee_first_drip_time,
            this.data.coffee_first_drip_time_milliseconds,
          );
        }
      }, 250);
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.coffee_blooming_time) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.coffee_blooming_time)
    ) {
      this.data.coffee_blooming_time = brew.coffee_blooming_time;
      if (this.settings.brew_milliseconds) {
        this.data.coffee_blooming_time_milliseconds =
          brew.coffee_blooming_time_milliseconds;
      }

      setTimeout(() => {
        if (this.brewCoffeeBloomingTime) {
          this.brewCoffeeBloomingTime.setTime(
            this.data.coffee_blooming_time,
            this.data.coffee_blooming_time_milliseconds,
          );
        }
      }, 250);
    }

    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.rating) ||
      (_template === true && checkData.repeat_coffee_parameters.rating)
    ) {
      this.data.rating = brew.rating;
    }
    if (
      (_template === false && checkData.default_last_coffee_parameters.note) ||
      (_template === true && checkData.repeat_coffee_parameters.note)
    ) {
      this.data.note = brew.note;
    }
    if (
      (_template === false && checkData.default_last_coffee_parameters.tds) ||
      (_template === true && checkData.repeat_coffee_parameters.tds)
    ) {
      this.data.tds = brew.tds;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.brew_beverage_quantity) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.brew_beverage_quantity)
    ) {
      this.data.brew_beverage_quantity = brew.brew_beverage_quantity;
      this.data.brew_beverage_quantity_type = brew.brew_beverage_quantity_type;
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.method_of_preparation_tool) ||
      (_template === true &&
        checkData.repeat_coffee_parameters.method_of_preparation_tool)
    ) {
      const repeatTools = brew.method_of_preparation_tools;
      this.data.method_of_preparation_tools = [];
      for (const id of repeatTools) {
        const tool = this.data
          .getPreparation()
          .tools.find((e) => e.config.uuid === id);
        // Tools stored before the archive existed carry no flag
        if (tool && !tool.archived) {
          this.data.method_of_preparation_tools.push(tool.config.uuid);
        }
      }
    }
    if (
      (_template === false && checkData.default_last_coffee_parameters.water) ||
      (_template === true && checkData.repeat_coffee_parameters.water)
    ) {
      this.data.water = brew.water;
    }

    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.vessel) ||
      (_template === true && checkData.repeat_coffee_parameters.vessel)
    ) {
      // Repeat takes the vessel of the brew; a new brew the one last used
      // with its method (V5 T13).
      this.data.vessel = _template ? brew.vessel : this.vesselOfTheMethod();
    }
    if (
      (_template === false &&
        checkData.default_last_coffee_parameters.bean_weight_in) ||
      (_template === true && checkData.repeat_coffee_parameters.bean_weight_in)
    ) {
      this.data.bean_weight_in = brew.bean_weight_in;
    }
    if (previousBeans?.parts) {
      writeBrewBeans(this.data, formBeansOfParts(previousBeans.parts));
    }

    this.data.flow_profile = '';
    this.data.reference_flow_profile = new ReferenceGraph();

    if (this.brewBrewingPreparationDeviceEl) {
      await this.brewBrewingPreparationDeviceEl.instancePreparationDevice(
        brew,
        _template,
      );
    }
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
    if (this.isEdit) {
      return;
    }
    const mill = this.millStore
      .entries()
      .find((entry) => entry.config.uuid === this.data.mill);
    if (!mill) {
      return;
    }
    const brews = this.brewUsage.storedBrewsOf('mill', mill.config.uuid);
    const burr =
      this.data.mill_burr ||
      installedBurr(mill, burrUses(brews, mill))?.config.uuid ||
      '';
    const fill = millChangeFill(
      prefillIndex(brews),
      {
        group: beanAsGroup({ bean: this.data.bean }),
        mill: mill.config.uuid,
        burr,
        preparation: this.data.method_of_preparation ?? '',
      },
      { touched: this.untouchableGrind(), repeat: !!this.brewTemplate },
    );
    if (fill.mill_speed !== undefined) {
      this.data.mill_speed = fill.mill_speed;
    }
    if (fill.mill_timer) {
      this.data.mill_timer = fill.mill_timer.mill_timer;
      this.data.mill_timer_milliseconds =
        fill.mill_timer.mill_timer_milliseconds;
      this.brewMillTimer?.setTime(
        this.data.mill_timer,
        this.data.mill_timer_milliseconds,
      );
    }
    if (fill.grind_size !== undefined) {
      this.data.grind_size = fill.grind_size;
      const burrName = showsBurrChoice(mill)
        ? activeBurrs(mill).find((entry) => entry.config.uuid === burr)?.name
        : undefined;
      this.announceGrind(
        burrName ? `${mill.name}, ${burrName}` : mill.name,
        fill,
      );
    }
  }

  /** The grind fields a change of grinder leaves: set by the user, or hidden. */
  private untouchableGrind(): Set<GrindField> {
    const managed = (
      this.getPreparation()?.use_custom_parameters
        ? this.getPreparation()
        : this.settings
    ).manage_parameters;
    const fields = new Set(this.touchedGrind);
    for (const field of ['grind_size', 'mill_speed', 'mill_timer'] as const) {
      if (!managed[field]) {
        fields.add(field);
      }
    }
    return fields;
  }

  private announceGrind(millName: string, fill: MillChangeFill): void {
    const key =
      fill.grindRule === 'group-mill-preparation'
        ? 'BREW.GRIND_PREFILLED_BEAN'
        : fill.grindRule === 'mill-preparation'
          ? 'BREW.GRIND_PREFILLED_MILL'
          : 'BREW.GRIND_EMPTIED';
    this.announcer.announce(
      this.translate.instant(key, { mill: millName, value: fill.grind_size }),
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
