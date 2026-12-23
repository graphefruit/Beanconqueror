import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DoCheck,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  Input,
  OnDestroy,
  OnInit,
  output,
  signal,
  untracked,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCheckbox,
  IonChip,
  IonCol,
  IonGrid,
  IonIcon,
  IonItem,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  beakerOutline,
  chevronCollapseOutline,
  chevronExpandOutline,
  thermometerOutline,
  timerOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subject, Subscription } from 'rxjs';

import { BrewChooseGraphReferenceComponent } from '../../../app/brew/brew-choose-graph-reference/brew-choose-graph-reference.component';
import {
  FlowRecorder,
  type SensorReading,
} from '../../../brew-session/flow-recorder';
import type {
  BrewMachine,
  MachineFrame,
  MachineListener,
  MachineStopCause,
} from '../../../brew-session/machines/brew-machine';
import { SanremoBrewMachine } from '../../../brew-session/machines/sanremo';
import {
  DEVICE_SILENCE_MS,
  deviceSilenceHint,
  SilentDevice,
} from '../../../brew-session/rules/deviceSilenceHint';
import { firstDripReached } from '../../../brew-session/rules/first-drip';
import {
  endsShot,
  MACHINE_CAPABILITIES,
} from '../../../brew-session/rules/machine-capabilities';
import {
  amountOnSecondCell,
  weighedAmount,
  type WeighedAmount,
} from '../../../brew-session/rules/measured-weight';
import type { ScaleReading } from '../../../brew-session/rules/scale-reading';
import { ShotStart, shotStart } from '../../../brew-session/rules/start-rules';
import {
  filterWeight,
  MAX_RISE,
  MAX_RISE_BARISTA,
  scaleHasSettled,
} from '../../../brew-session/rules/weight-filter';
import {
  predictStop,
  type WeightStopTarget,
} from '../../../brew-session/rules/weight-stop';
import { ScaleLink } from '../../../brew-session/scale-link';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import {
  BluetoothScale,
  SCALE_TIMER_COMMAND,
  ScaleType,
  sleep,
} from '../../../classes/devices';
import { PressureDevice } from '../../../classes/devices/pressureBluetoothDevice';
import { TemperatureDevice } from '../../../classes/devices/temperatureBluetoothDevice';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { MeticulousDevice } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import { MeticulousShotData } from '../../../classes/preparationDevice/meticulous/meticulousShotData';
import {
  Move2Device,
  Move2Params,
} from '../../../classes/preparationDevice/move2/move2Device';
import { sanremoProgramNamed } from '../../../classes/preparationDevice/sanremo/sanremo-programs';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { triggerBrewByWeightWebhook } from '../../../classes/settings/brewByWeightWebhook';
import { Settings } from '../../../classes/settings/settings';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { ISanremoYOUParams } from '../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { BrewFunction } from '../../../pipes/brew/brewFunction';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { appText } from '../../../services/i18n/app-language';
import {
  spokenBrewValues,
  spokenWeight,
  spokenWeightDecimals,
} from '../../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { firstDripDetected } from '../../../stores/brews/brew-visibility-rules';
import {
  LiveReading,
  liveViewOnStart,
} from '../../../stores/brews/live-view-rules';
import { sanremoShotKey } from '../../../stores/brews/sanremo-brew-rules';
import {
  hasShotEndedByPressure,
  hasShotEndedByWeight,
  machineFlow,
  pressureRises,
  scaleShowsShotEnd,
  shotEndMinimumWeight,
} from '../../../stores/brews/shot-end-rules';
import { wholeSecondPauseStart } from '../../../stores/brews/timer-pause-rules';
import { positiveDecimal } from '../../../stores/core/number-text';
import { DeviceState } from '../../../stores/devices/device-state';
import { sanremoBrewLag } from '../../../stores/preparations/machine-rules';
import type { StopProgram } from '../../../stores/preparations/stop-weight-rules';
import {
  differentRoles,
  readSetups,
  setupValues,
} from '../../../stores/settings/scale-role-rules';
import {
  webhookLag,
  webhookTarget,
} from '../../../stores/settings/settings-rules';
import {
  StartAxes,
  startAxes,
  withStartAxes,
} from '../../../stores/settings/settings-view-rules';
import { BrewBrewingComponent } from '../brew-brewing/brew-brewing.component';
import type { Box, ChartAnnotation } from '../graph/brew-chart-port';
import { brewMarksIn } from '../graph/brew-marks';
import { FlowProfileReader } from '../graph/flow-profile-reader.service';
import { FlowSeriesBuffer } from '../graph/flow-series-buffer';
import { GraphMarkButtonComponent } from '../graph/graph-mark-button/graph-mark-button.component';
import { describeMarks } from '../graph/graph-text-alternative';
import {
  FIXED_SERIES_IDS,
  fixedSeriesDef,
  graphSettingsFor,
  isCustomId,
  seriesDefsFor,
  type SeriesDef,
  type SeriesId,
  type Translate,
} from '../graph/series-def';
import { formatSeconds, UplotRenderer } from '../graph/uplot-renderer';
import { CoveredText } from './covered-text';
import {
  awaitedLiveSeries,
  initiallyHidden,
  liveCurves,
  liveSeriesId,
  liveSeriesState,
  liveTileColumns,
  liveViewport,
  shownReferenceDefs,
} from './live-series-state';

/** Height of the graph in the brew form. */
const GRAPH_HEIGHT = 150;

/** What the page of the barista mode says of the last shot. */
interface LastShot {
  /** The one it is stored with; undefined for a place, which names none. */
  readonly program: StopProgram | undefined;
  readonly grams: number;
  /** On average. */
  readonly gramsPerSecond: number;
  readonly seconds: number;
  readonly millilitres: number;
}

/** The weight that stops a shot, and the machine it stops. */
interface ShotTarget extends WeightStopTarget {
  readonly machine: PreparationDeviceType;
}

/** What the part of a machine says of it now; null where no weight stops it. */
function targetOf(machine: BrewMachine | undefined): ShotTarget | null {
  const stop = machine?.weightStop();
  return stop ? { ...stop, machine: machine.type } : null;
}

/**
 * Start event of the scale's own button: its timer runs already, so the app
 * neither tares, nor waits for the start delay, nor starts the scale again.
 */
export const SCALE_BUTTON = 'SCALE_BUTTON';

@Component({
  selector: 'brew-brewing-graph',
  templateUrl: './brew-brewing-graph.component.html',
  styleUrls: ['./brew-brewing-graph.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    TranslatePipe,
    BrewFunction,
    IonButton,
    IonCol,
    IonIcon,
    IonCardHeader,
    IonGrid,
    IonItem,
    IonRow,
    IonCardContent,
    IonCard,
    IonCheckbox,
    IonChip,
    ChipButtonDirective,
    GraphMarkButtonComponent,
  ],
})
export class BrewBrewingGraphComponent implements OnInit, OnDestroy, DoCheck {
  private readonly platform = inject(Platform);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly deviceState = inject(DeviceState);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly modalController = inject(ModalController);
  private readonly uiLog = inject(UILog);
  readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly announcer = inject(Announcer);
  private readonly theme = inject(ThemeService);
  private readonly flowReader = inject(FlowProfileReader);
  private readonly brewUsage = inject(BrewUsageStore);
  /** The start axes of the method last asked for, read once per method. */
  private startAxesOf:
    { method: string; espresso: boolean; axes: StartAxes } | undefined;

  @ViewChild('smartScaleWeight', { read: ElementRef })
  public smartScaleWeightEl: ElementRef;
  @ViewChild('smartScaleWeightPerSecond', { read: ElementRef })
  public smartScaleWeightPerSecondEl: ElementRef;
  @ViewChild('smartScaleAvgFlowPerSecond', { read: ElementRef })
  public smartScaleAvgFlowPerSecondEl: ElementRef;

  /** Barista mode **/

  @ViewChild('smartScaleWeightPerSecondBarista', { read: ElementRef })
  public smartScaleWeightPerSecondBaristaEl: ElementRef;
  @ViewChild('smartScaleAvgFlowPerSecondBarista', { read: ElementRef })
  public smartScaleAvgFlowPerSecondBaristaEl: ElementRef;
  @ViewChild('timerBarista', { read: ElementRef })
  public timerBaristaEl: ElementRef;

  @ViewChild('shotVolume', { read: ElementRef })
  public shotVolumeEl: ElementRef;

  @ViewChild('lastShot', { read: ElementRef })
  public lastShotEl: ElementRef;

  /** Barista mode end **/

  @ViewChild('smartScaleSecondWeight', { read: ElementRef })
  public smartScaleSecondWeightEl: ElementRef;

  @ViewChild('smartScaleBrewRatio', { read: ElementRef })
  public smartScaleBrewRatio: ElementRef;

  @ViewChild('smartScaleWeightSecondPerSecond', { read: ElementRef })
  public smartScaleWeightSecondPerSecondEl: ElementRef;

  @ViewChild('pressure', { read: ElementRef })
  public pressureEl: ElementRef;

  @ViewChild('temperature', { read: ElementRef })
  public temperatureEl: ElementRef;

  // Set before the first check, so the machine signal below is tracked.
  @Input() public brewComponent: BrewBrewingComponent;
  /**
   * Reads the scale and tells it what to do; nothing else in a brew does. The page
   * of the barista mode listens here too.
   */
  public readonly scaleLink = new ScaleLink({
    scale: this.deviceState.scale,
    awaitedScale: () => this.bleManager.scaleTarget(),
    twoScales: () => differentRoles(readSetups(this.settings)),
    commandDelay: (id) => setupValues(this.settings, id).commandDelay,
  });
  /** Each ends what it is named after, as far as it listens to the scale. */
  private endScaleRecording: (() => void) | undefined;
  private endScaleView: (() => void) | undefined;
  private endScaleWait: (() => void) | undefined;

  @Input() public data: Brew;
  /** The barista page opened the graph, so it can be sized to the room left. */
  public readonly baristaGraphShown = output<void>();
  /** The app waits for the machine to report the shot that is started at it. */
  public readonly awaitsShot = signal(false);
  /** The awaited shot began. */
  public readonly shotBegan = output<void>();

  @Input() public isEdit = false;

  @Input() public baristamode = false;
  /** The brew of the form runs. */
  public readonly brewRunning = input(false);
  /**
   * The one a shot of the barista mode is stored with: the first the machine
   * names, as its weight and its lag stop the shot. For a place it names none.
   */
  public shotProgram: StopProgram | undefined;
  /**
   * This flag will toggle graph and the timer to be displayed.
   */
  public showAdvancedBarista = false;

  public PREPARATION_DEVICE_TYPE_ENUM = PreparationDeviceType;
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;

  public bluetoothSubscription: Subscription = undefined;
  private scaleSubscription: Subscription | undefined;

  /**
   * What the graph draws, from the start, so a reading before the graph is
   * shown is kept. The recorder writes it beside the recording that is saved.
   */
  private readonly liveBuffer = new FlowSeriesBuffer();
  private readonly recorder = new FlowRecorder(
    { seconds: () => this.brewComponent.getTime(), now: () => Date.now() },
    this.liveBuffer,
  );
  /** Whether there is a weight, pressure or temperature curve, so the form shows its download. */
  public readonly hasFlowProfile = this.recorder.hasData;
  public reference_profile_raw: BrewFlow = new BrewFlow();

  public pressureDeviceSubscription: Subscription = undefined;
  public temperatureDeviceSubscription: Subscription = undefined;

  private readonly referenceBuffer = new FlowSeriesBuffer();
  private renderer: UplotRenderer | null = null;
  private marks: readonly ChartAnnotation[] = [];
  private marksKey = '';
  /** The timer second the time axis last moved to. */
  private axisSec = 0;
  /** The graph's name for screen readers, with its marks. */
  public readonly graphLabel = signal('');
  /** The name of the first drip's button while its mark can be tapped. */
  public readonly firstDripButton = signal<string | null>(null);
  /** The same graph again in the maximized view, drawn from the same buffers. */
  private maximizedRenderer: UplotRenderer | null = null;
  /** The value tiles of the form, which the maximized view covers. */
  private readonly formText = new CoveredText();
  private readonly readings = new Subject<LiveReading>();
  /** What the tiles show, as it comes, for the maximized view. */
  public readonly readings$ = this.readings.asObservable();
  private readonly seriesDefs = signal<readonly SeriesDef[]>([]);
  private readonly hiddenSeries = signal<ReadonlySet<SeriesId>>(new Set());
  /** Chip state of the live series; read this instead of the drawing internals. */
  public readonly seriesState = computed(() =>
    liveSeriesState(this.seriesDefs(), this.hiddenSeries(), this.theme.dark()),
  );
  /** Height the graph is drawn at in its own container; the barista page sets another. */
  private graphHeight = GRAPH_HEIGHT;
  /** From the start of the timer until its pause; the timer itself runs a moment later. */
  private recording = false;
  /** The form was left: what was still waited for goes no further. */
  private left = false;
  private graphSizes: ResizeObserver | null = null;

  private graphTimerTest: any = undefined;
  private pressureThresholdWasHit = false;
  private temperatureThresholdWasHit = false;
  private xeniaOverviewInterval: any = undefined;
  private meticulousInterval: any = undefined;
  /** Aborted once a Meticulous is not to be read any more. */
  private machineRead: AbortController | undefined;
  private move2FetchingInterval: any = undefined;
  /** What machineOfBrew() made last, and for which driver. */
  private usedMachine:
    | { readonly driver: object; readonly machine: BrewMachine | undefined }
    | undefined;
  /** Ends the listening to that machine. */
  private endListening: (() => void) | undefined;
  /** The user knows that the machine is away; a brew says it once, until its reset. */
  private toldMachineAway = false;
  /** Since the brew began or last went on, so the fall of the pressure can end it. */
  private pressureHasRisen = false;
  /** The brew went on after a pause and had a pressure before. */
  private pressurePaused = false;
  /**
   * What the weights are compared with, once for the whole shot: null where none
   * stops it, undefined until its machine is there and, in the barista mode, has
   * named its program.
   */
  private shotTarget: ShotTarget | null | undefined;

  public ignoreScaleWeight = false;

  public settings: Settings = undefined;

  /** The machine was told to stop since the brew began or last went on. */
  public machineStopScriptWasTriggered = false;
  /** It was told so before the brew went on, which starts nothing there. */
  private toldToStopBefore = false;
  /** It has not answered yet what became of its stop. */
  private stopUnderWay = false;
  /** The weight that has stopped it; 0 before that, and when it did not take the stop. */
  private stoppedAt = 0;

  // Separate flag so scale reconnect mid-shot cannot re-arm the webhook.
  private webhookFired = false;

  // Target weight captured once at brew start — brew_beverage_quantity
  // is overwritten with the live scale reading during the brew, so we
  // cannot use it as a stable threshold reference mid-shot.
  private webhookTargetWeight = 0;
  /** The timer was started or reset in this form. */
  private timerTouched = false;

  @ViewChild('canvaContainer', { read: ElementRef, static: true })
  private canvaContainer: ElementRef;
  @ViewChild('profileDiv', { read: ElementRef, static: true })
  private profileDiv: ElementRef;

  @ViewChild('graphContainer', { read: ElementRef, static: true })
  public graphContainerEl: ElementRef;

  @ViewChild('tileContainer', { read: ElementRef, static: false })
  public tileContainerEl: ElementRef;

  private readonly silenceTimers: Record<
    SilentDevice,
    ReturnType<typeof setTimeout> | undefined
  > = { scale: undefined, pressure: undefined };
  private readonly silenceHints = {
    scale: signal<string | null>(null),
    pressure: signal<string | null>(null),
  };
  public readonly deviceSilenceHints = computed(() =>
    [this.silenceHints.scale(), this.silenceHints.pressure()].filter(
      (_key) => _key !== null,
    ),
  );

  public textToSpeechWeightInterval: any = undefined;

  private readonly iconColSize = signal(2);
  public get graphIconColSize(): number {
    return this.iconColSize();
  }

  public espressoJustOneCup = false;

  constructor() {
    addIcons({
      beakerOutline,
      chevronCollapseOutline,
      chevronExpandOutline,
      thermometerOutline,
      timerOutline,
      waterOutline,
    });
    effect(() => {
      // Lines, axes and grid are drawn in the colours of the theme.
      const dark = this.theme.dark();
      this.renderers().forEach((renderer) => renderer.setDark(dark));
    });
    let drawnMachine: PreparationDeviceType | undefined;
    effect(() => {
      // A machine connects after the graph was drawn, e.g. once another
      // method was chosen or a brew is edited; its tiles, chips and series
      // come with a new drawing, which a running brew must not lose.
      const machine = this.connectedMachine();
      if (machine === drawnMachine) {
        return;
      }
      drawnMachine = machine;
      untracked(() => {
        if (this.brewComponent?.timer?.isTimerRunning() !== true) {
          this.redrawGraph();
        }
      });
    });
  }

  /**
   * Grams at which the program of a barista shot is stopped, 0 for one without
   * a weight; undefined until the machine names it, for a shot that has no
   * scale, and in the form.
   */
  public get baristaModeTargetWeight(): number | undefined {
    return this.baristamode &&
      this.shotTarget !== undefined &&
      this.scaleLink.inRecording()
      ? (this.shotTarget?.grams ?? 0)
      : undefined;
  }

  /** What is recorded so far, in the format of the graph files. */
  public get flow_profile_raw(): BrewFlow {
    return this.recorder.flow;
  }

  /** The files of the first graphs lack the series. */
  private get recordedPressures(): BrewFlow['pressureFlow'] {
    return this.flow_profile_raw.pressureFlow ?? [];
  }

  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
    // The chips ask for the style before the first drawing.
    this.preparationStyle.set(this.data?.getPreparation()?.style_type);

    // An empty weight of a new brew shows the default target weight of the
    // webhook before the start; a weight it already has (typed, repeated,
    // last parameters) wins, whichever loads first, and an edited brew keeps
    // its measured one. The webhook stops at the weight held at the start.
    const prefill = webhookTarget({
      webhook: this.settings?.brew_by_weight_webhook,
      baristaMode: this.baristamode,
      // Before the machine connects, its method says whether it ends the shot.
      machineEnds: endsShot(
        this.data?.getPreparation()?.connectedPreparationDevice.type,
        true,
      ),
      quantity: this.data?.brew_beverage_quantity ?? 0,
    });
    if (!this.isEdit && this.data && prefill > 0) {
      this.data.brew_beverage_quantity = prefill;
    }

    this.graphSizes = new ResizeObserver(([entry]) => {
      this.renderer?.resize(entry.contentRect.width, this.graphHeight);
    });
    this.graphSizes.observe(this.canvaContainer.nativeElement);

    this.listenToScale();
  }

  /**
   * From the start on, as a scale can also come or go while the form waits for
   * its machine or sets the scale back.
   */
  private listenToScale(): void {
    // For good: also of a scale that comes later, or after another one.
    this.scaleLink.read({
      button: (command) => this.scaleButtonPressed(command),
      tared: () => this.scaleTared(),
    });
    this.scaleSubscription = this.bleManager
      .attachOnEvent()
      .subscribe((event) => {
        if (event === CoffeeBluetoothServiceEvent.CONNECTED_SCALE) {
          this.scaleCame();
        } else if (event === CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE) {
          this.scaleWent();
        }
      });
  }

  public async instance() {
    if (this.isEdit) {
      // This needs to be done before initialize the flow chart
      if (this.data.flow_profile !== '') {
        // We had a flow profile, so read data now.
        await this.readFlowProfile();

        if (this.data.reference_flow_profile) {
          await this.readReferenceFlowProfile(this.data);
        }

        if (this.left) {
          return;
        }
        this.redrawGraph();
      }
    }

    // The form asks for this only once its machine has answered.
    if (this.left) {
      return;
    }
    this.toggleGraphElementsOnBaristaMode();
    let isSomethingConnected = false;
    if (this.smartScaleConnected()) {
      // A stored brew is only recorded anew after a reset, which sets it back.
      if (!this.isEdit && !(await this.setScaleBack())) {
        return;
      }
      this.showScale();
      isSomethingConnected = true;
    }
    if (
      this.pressureDeviceConnected() &&
      this.data.getPreparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO
    ) {
      await this.__connectPressureDevice(true);
      isSomethingConnected = true;
    }
    if (this.temperatureDeviceConnected()) {
      await this.__connectTemperatureDevice(true);
      isSomethingConnected = true;
    }
    const prepDeviceType =
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType();
    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      (prepDeviceType === PreparationDeviceType.METICULOUS ||
        prepDeviceType === PreparationDeviceType.XENIA ||
        prepDeviceType === PreparationDeviceType.SANREMO_YOU ||
        prepDeviceType === PreparationDeviceType.MOVE2)
    ) {
      isSomethingConnected = true;
    }
    if (isSomethingConnected === true || this.smartScaleConnected()) {
      this.redrawGraph();
    }

    this.bluetoothSubscription = this.bleManager
      .attachOnEvent()
      .subscribe((event) => this.sensorCameOrWent(event));
  }

  /** The scale is followed from the start on, see listenToScale(). */
  private sensorCameOrWent(event: CoffeeBluetoothServiceEvent): void {
    switch (event) {
      case CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE:
        void this.__connectPressureDevice(false);
        this.showDevices(true);
        break;
      case CoffeeBluetoothServiceEvent.CONNECTED_TEMPERATURE:
        void this.__connectTemperatureDevice(false);
        this.showDevices(true);
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE:
        this.deattachToPressureChange();
        this.showDevices(false);
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE:
        this.deattachToTemperatureChange();
        this.showDevices(false);
        break;
    }
  }

  /** The tiles, the axes and the form follow a device that `came` or went. */
  private showDevices(came: boolean): void {
    if (came && !this.brewRuns()) {
      this.redrawGraph();
    }
    // If scale disconnected, sometimes the timer run but the screen was not refreshed, so maybe it helpes to detect the change.
    setTimeout(() => {
      this.iconColSize.set(this.tileColumns());
      this.setUIParams();
    }, 200);
    this.brewComponent?.checkChanges();
  }

  // Known from the first render: the form swaps its header buttons once a
  // device counts as connected, and a swapped button loses the focus.
  // Devices connect in Bluetooth callbacks, so the form and the tiles read
  // signals.
  // The web build has no Bluetooth and shows every device.
  private readonly allDevicesShown = !this.platform.is('capacitor');
  private readonly scaleConnected = computed(
    () => this.allDevicesShown || this.deviceState.scaleConnected(),
  );
  /** Not while a running brew keeps another one than the connected scale. */
  private readonly scaleRead = computed(
    () => this.allDevicesShown || this.scaleLink.readsConnected(),
  );
  /**
   * The one of a running brew keeps its tiles and curves while it is away, as
   * the machine below: its values go on once it is back.
   */
  private readonly scaleShown = computed(
    () =>
      this.scaleConnected() ||
      (this.brewRunning() && this.scaleLink.inRecording()),
  );
  private readonly pressureShown = computed(
    () => this.allDevicesShown || this.deviceState.pressureConnected(),
  );
  private readonly temperatureShown = computed(
    () => this.allDevicesShown || this.deviceState.temperatureConnected(),
  );
  /**
   * Type of the machine that delivers; undefined while none is connected. The
   * one the running brew holds keeps its tiles and curves while it is out of
   * reach: its values go on once it is back.
   */
  private readonly connectedMachine = computed(() => {
    const section = this.brewComponent?.preparationDeviceSection?.();
    const machine = section?.machine();
    const held = this.brewRunning() && section?.preparationDevice !== undefined;
    return machine?.connected || held ? machine?.type : undefined;
  });
  /** The brew's preparation is a plain field; setUIParams publishes its style. */
  private readonly preparationStyle = signal<
    PREPARATION_STYLE_TYPE | undefined
  >(undefined);
  /** The series the connected devices deliver, for the axes and the chips. */
  private readonly awaitedSeries = computed(() =>
    awaitedLiveSeries({
      scale: this.scaleShown(),
      scaleTwoWeights: this.scaleShown() && this.scaleLink.twoWeights(),
      pressure: this.pressureShown(),
      temperature: this.temperatureShown(),
      machine: this.connectedMachine(),
      style: this.preparationStyle(),
    }),
  );
  /**
   * The chips above the graph: the series the connected devices deliver and
   * the recorded custom metrics.
   */
  public readonly liveChips = computed(() =>
    liveCurves(this.seriesState(), {
      ids: this.awaitedSeries(),
      text: this.text,
    }),
  );
  public get uiSmartScaleConnected(): boolean {
    return this.scaleConnected();
  }
  /** The brew takes its weight, so it can be ignored and has a source. */
  public get uiSmartScaleRead(): boolean {
    return this.scaleRead();
  }
  /** Also while the scale of a running brew is away. */
  public get uiSmartScaleShown(): boolean {
    return this.scaleShown();
  }
  public get uiSmartScaleSupportsTaring(): boolean {
    return this.scaleLink.canTare();
  }
  public get uiPressureConnected(): boolean {
    return this.pressureShown();
  }
  public get uiTemperatureConnected(): boolean {
    return this.temperatureShown();
  }
  public get uiPreparationDeviceConnected(): boolean {
    return this.connectedMachine() !== undefined;
  }
  public get uiPreparationDeviceType(): PreparationDeviceType | undefined {
    return this.connectedMachine();
  }
  public get uiSmartScaleConnectedSupportsTwoWeights(): boolean {
    return this.scaleLink.twoWeights();
  }
  private setUIParams(): void {
    this.preparationStyle.set(this.data?.getPreparation()?.style_type);
    const awaited = this.awaitedSeries();
    this.renderers().forEach((renderer) => renderer.setAwaited(awaited));
    // While the scale is away, too, nothing but a tap takes the first drip.
    const machine = MACHINE_CAPABILITIES[this.connectedMachine()];
    this.brewComponent?.weightDelivered?.set(
      this.scaleRead() || machine?.live.includes('weight') === true,
    );
  }

  /** Loads the reference the brew was made against; see loadReference. */
  private async readReferenceFlowProfile(_brew: Brew): Promise<void> {
    const reference = _brew.reference_flow_profile;
    if (!reference || reference.type === REFERENCE_GRAPH_TYPE.NONE) {
      return;
    }
    await this.uiAlert.showLoadingSpinner();
    try {
      await this.loadReference(this.flowReader.referencePath(reference) ?? '');
    } finally {
      await this.uiAlert.hideLoadingSpinner();
    }
  }

  /**
   * Reads a reference graph. One that cannot be read, e.g. because its brew
   * was deleted, is reported and leaves the current reference as it is.
   */
  private async loadReference(path: string): Promise<boolean> {
    const flow = await this.flowReader.read(path);
    if (!flow) {
      void this.uiToast.showInfoToast('REFERENCE_GRAPH_NOT_READ');
      return false;
    }
    this.reference_profile_raw = flow;
    return true;
  }

  /** The app tared the scale with something on it, so a vessel there no longer weighs in. */
  public get scaleTaredWithLoad(): boolean {
    return this.scaleLink.taredWithLoad;
  }

  /**
   * Until the timer starts or resets, the edit form shows the stored run. It
   * kept the stop of its machine, connected now or not, and no scale runs along.
   */
  private get showsStoredRun(): boolean {
    return this.isEdit && !this.timerTouched;
  }

  public smartScaleConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }

    const scale: BluetoothScale = this.bleManager.getScale();
    return !!scale;
  }

  public temperatureDeviceConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }

    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();
    return !!temperatureDevice;
  }

  public pressureDeviceConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }

    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    return !!pressureDevice;
  }

  public shallFlowProfileBeHidden(): boolean {
    try {
      if (
        this.uiSmartScaleShown === true ||
        this.uiTemperatureConnected === true ||
        (this.uiPressureConnected === true &&
          this.brewComponent.choosenPreparation?.style_type ===
            PREPARATION_STYLE_TYPE.ESPRESSO) ||
        this.brewComponent?.brewBrewingPreparationDeviceEl
          ?.preparationDevice !== undefined
      ) {
        return false;
      }
      if (this.isEdit === true && this.data.flow_profile !== '') {
        return false;
      }
      return !this.recorder.hasData();
    } catch (ex) {
      return true;
    }
  }

  public getPreparation(): Preparation {
    return this.data.getPreparation();
  }

  /**
   * The axis settings with the weight from the last brews of the chosen
   * method, from their stored values only, never their graph files.
   */
  private liveAxisSettings() {
    const method = this.data?.method_of_preparation ?? '';
    const espresso =
      this.getPreparation()?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO;
    if (
      this.startAxesOf?.method !== method ||
      this.startAxesOf.espresso !== espresso
    ) {
      this.startAxesOf = {
        method,
        espresso,
        axes: startAxes(
          this.brewUsage.storedBrewsOf('method_of_preparation', method),
          espresso,
        ),
      };
    }
    return withStartAxes(this.settings, espresso, this.startAxesOf.axes);
  }

  public resetPressure() {
    if (this.pressureDeviceConnected()) {
      const pressureDevice: PressureDevice =
        this.bleManager.getPressureDevice();
      try {
        pressureDevice.updateZero();
      } catch (ex) {}
    }
  }

  private tileColumns(): number {
    const machineEl = this.brewComponent?.brewBrewingPreparationDeviceEl;
    return liveTileColumns({
      scale: this.scaleShown(),
      pressure: this.pressureDeviceConnected(),
      temperature: this.temperatureDeviceConnected(),
      machine: machineEl?.preparationDeviceConnected()
        ? machineEl.getPreparationDeviceType()
        : undefined,
      style: this.data.getPreparation().style_type,
    });
  }

  private toggleGraphElementsOnBaristaMode() {
    if (this.baristamode == true) {
      if (!this.showAdvancedBarista) {
        this.tileContainerEl.nativeElement.style.display = 'none';
        this.graphContainerEl.nativeElement.style.display = 'none';
      } else {
        this.tileContainerEl.nativeElement.style.display = 'block';
        this.graphContainerEl.nativeElement.style.display = 'block';
      }
    }
  }

  public toggleGraphOnBaristaMode() {
    this.showAdvancedBarista = !this.showAdvancedBarista;
    this.toggleGraphElementsOnBaristaMode();
    if (this.showAdvancedBarista) {
      this.baristaGraphShown.emit();
    }
  }

  public toggleChartLines(_type: string) {
    const id = liveSeriesId(_type);
    const hidden = new Set(this.hiddenSeries());
    const visible = hidden.has(id);
    if (visible) {
      hidden.delete(id);
    } else {
      hidden.add(id);
    }
    this.hiddenSeries.set(hidden);
    // Hides or shows the reference line of the series too.
    this.renderers().forEach((renderer) => renderer.setVisible(id, visible));
  }

  /** Shows a shot imported from a machine in place of what was recorded. */
  public showShot(flow: BrewFlow): void {
    this.loadGraph(flow);
    this.redrawGraph();
  }

  private clearRecording(): void {
    this.recorder.clear();
    this.awaitPressureRise(false);
  }

  /** In place of what was recorded; a brew that begins in it counts its pressure as well. */
  private loadGraph(flow: BrewFlow): void {
    this.recorder.load(flow);
    this.awaitPressureRise(false);
    this.recordedPressures.forEach(({ actual_pressure }) =>
      this.notePressure(actual_pressure),
    );
  }

  /**
   * Draws flow_profile_raw and reference_profile_raw anew, e.g. after a brew
   * was loaded or imported, a reference chosen or a device connected.
   */
  public redrawGraph(): void {
    this.iconColSize.set(this.tileColumns());
    this.setUIParams();
    this.recorder.redraw();
    this.referenceBuffer.load(this.reference_profile_raw);
    this.setUpSeries();
    void this.mountGraph();
    this.updateChart();
  }

  /** The series of the live graph, every fixed one and the recorded custom metrics. */
  private setUpSeries(): void {
    const colors = this.settings.graph_colors;
    const translate: Translate = (key) => String(this.translate.instant(key));
    const live: SeriesDef[] = [
      ...FIXED_SERIES_IDS.map((id) =>
        fixedSeriesDef(id, 'live', colors, translate),
      ),
      ...seriesDefsFor(this.liveBuffer, 'live', colors, translate).filter(
        (def) => isCustomId(def.id),
      ),
    ];
    const machine = this.connectedMachine() !== undefined;
    const browser = !this.platform.is('capacitor');
    const references = shownReferenceDefs(
      seriesDefsFor(this.referenceBuffer, 'reference', colors, translate),
      live,
      {
        pressure:
          (!!this.bleManager.getPressureDevice() &&
            this.getPreparation().style_type ===
              PREPARATION_STYLE_TYPE.ESPRESSO) ||
          machine ||
          browser,
        temperature:
          !!this.bleManager.getTemperatureDevice() || machine || browser,
      },
    );
    const defs = [...live, ...references];
    const hidden = initiallyHidden(
      live,
      graphSettingsFor(this.settings.graph, this.getPreparation().style_type),
    );
    this.seriesDefs.set(defs);
    this.hiddenSeries.set(hidden);
    this.showSeries();
  }

  /** Hands the series, their buffers and their visibility to the renderers. */
  private showSeries(): void {
    this.renderers().forEach((renderer) => this.showSeriesIn(renderer));
  }

  private showSeriesIn(renderer: UplotRenderer): void {
    const defs = this.seriesDefs();
    const hidden = this.hiddenSeries();
    renderer.setSeries(defs);
    renderer.attach(this.liveBuffer);
    renderer.setReferences(
      defs.some((def) => def.kind === 'reference')
        ? this.referenceBuffer
        : null,
    );
    for (const def of defs) {
      renderer.setVisible(def.id, !hidden.has(def.id));
    }
    renderer.setAwaited(this.awaitedSeries());
    renderer.setAnnotations(this.marks);
  }

  /**
   * Hands blooming, first drip and stop weight to the graphs when one of
   * them changed. The brew is a plain object written by the timer, the
   * fields and the devices, so every check compares the marks.
   */
  public ngDoCheck(): void {
    if (!this.data) {
      return;
    }
    const marks = brewMarksIn(this.translate, this.data, {
      machineConnected: this.showsStoredRun
        ? undefined
        : !!this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
          this.machineEndsShot(),
      programTarget: this.baristaModeTargetWeight,
      webhookTarget: this.webhookTargetWeight,
      firstDripTappable: !!this.brewComponent?.brewFirstDripTime,
    });
    const key = JSON.stringify(marks);
    if (key === this.marksKey) {
      return;
    }
    this.marksKey = key;
    this.marks = marks;
    this.renderers().forEach((renderer) => renderer.setAnnotations(marks));
    const t = (name: string, params?: Record<string, string>): string =>
      String(this.translate.instant(name, params));
    const language = this.translate.getCurrentLang() ?? 'en';
    this.graphLabel.set(
      [
        t('A11Y.GRAPH_VALUES_AS_TEXT', {
          graph: t('A11Y.FLOW_PROFILE_GRAPH'),
        }),
        describeMarks(marks, language, t),
      ]
        .filter(Boolean)
        .join(' '),
    );
    const drip = marks.find((mark) => mark.id === 'firstDrip' && mark.tappable);
    this.firstDripButton.set(
      drip
        ? t('A11Y.GRAPH_MARK_CHANGE', {
            name: drip.label,
            time: formatSeconds(drip.t ?? 0),
          })
        : null,
    );
  }

  /**
   * A new timer run lets the scale find the first drip again: a time taken
   * over from a repeated or the last brew belongs to another shot, and the
   * timer offers no button for it.
   */
  private rearmFirstDrip(): void {
    const form = this.brewComponent;
    if (
      !this.baristamode &&
      form?.brewFirstDripTime &&
      firstDripDetected(
        this.data.getPreparation()?.style_type,
        form.weightDelivered(),
      )
    ) {
      this.clearFirstDrip();
    }
  }

  // The field is set back, too: with setTime(0, 0) it would keep its milliseconds.
  private clearFirstDrip(): void {
    this.data.coffee_first_drip_time = 0;
    this.data.coffee_first_drip_time_milliseconds = 0;
    this.brewComponent?.brewFirstDripTime?.initTimer();
  }

  private clearBloomingTime(): void {
    this.data.coffee_blooming_time = 0;
    this.data.coffee_blooming_time_milliseconds = 0;
    this.brewComponent?.brewCoffeeBloomingTime?.initTimer();
  }

  /** Opens the time input of the first drip, from a tap on its mark. */
  public correctFirstDrip(event: Event): void {
    void this.brewComponent?.brewFirstDripTime?.showTimeOverlay(event);
  }

  protected readonly locateFirstDrip = (): Box | null =>
    this.firstDripBox(false);

  /** Where the first drip's label lies in the form's or the maximized graph. */
  public firstDripBox(maximized: boolean): Box | null {
    return (
      (maximized ? this.maximizedRenderer : this.renderer)?.markBox(
        'firstDrip',
      ) ?? null
    );
  }

  private renderers(): UplotRenderer[] {
    return [this.renderer, this.maximizedRenderer].filter(
      (renderer): renderer is UplotRenderer => renderer !== null,
    );
  }

  private newRenderer(): UplotRenderer {
    return new UplotRenderer();
  }

  /**
   * Loads the chart library and draws into the element; false when it cannot
   * be loaded, so the form works on without a graph.
   */
  private async mountLive(
    renderer: UplotRenderer,
    el: HTMLElement,
    width: number,
    height: number,
  ): Promise<boolean> {
    try {
      await renderer.mount(el, {
        width,
        height,
        dark: this.theme.dark(),
        mode: 'live',
        axisSettings: this.liveAxisSettings(),
        style: this.getPreparation().style_type,
      });
      return true;
    } catch (error) {
      this.uiLog.error('Live graph could not be drawn', error);
      return false;
    }
  }

  /** Loads the chart library once and draws into the graph container. */
  private async mountGraph(): Promise<void> {
    if (this.renderer) {
      return;
    }
    const renderer = this.newRenderer();
    if (this.maximizedRenderer) {
      // The live view was opened before the form had found its devices.
      renderer.setPaused(true);
    }
    this.renderer = renderer;
    const mounted = await this.mountLive(
      renderer,
      this.profileDiv.nativeElement,
      this.canvaContainer.nativeElement.offsetWidth,
      this.graphHeight,
    );
    if (this.renderer !== renderer) {
      return;
    }
    if (!mounted) {
      this.renderer = null;
      return;
    }
    this.showSeries();
    this.updateChart();
  }

  /**
   * Draws the live graph a second time into the maximized view. Both graphs
   * read the same buffers, so they show the same samples at the same time.
   */
  public async showMaximized(
    host: HTMLElement,
    width: number,
    height: number,
  ): Promise<void> {
    this.closeMaximized();
    const renderer = this.newRenderer();
    this.maximizedRenderer = renderer;
    const mounted = await this.mountLive(renderer, host, width, height);
    if (this.maximizedRenderer !== renderer) {
      return;
    }
    if (!mounted) {
      this.maximizedRenderer = null;
      return;
    }
    this.showSeriesIn(renderer);
    // The form's graph and tiles lie hidden underneath; drawing them too costs the visible one frames.
    this.renderer?.setPaused(true);
    this.formText.setCovered(true);
    this.updateChart();
  }

  public resizeMaximized(width: number, height: number): void {
    this.maximizedRenderer?.resize(width, height);
  }

  /** Lets go of the graph of the maximized view; the form's graph draws again. */
  public closeMaximized(): void {
    this.maximizedRenderer?.destroy();
    this.maximizedRenderer = null;
    this.renderer?.setPaused(false);
    this.formText.setCovered(false);
  }

  /** Redraws the live graph at the given size, e.g. on the barista page. */
  public resize(width: number, height: number): void {
    this.graphHeight = height;
    this.renderer?.resize(width, height);
  }

  /** Position and width of the graph inside its own container. */
  public graphBox(): { top: number; width: number } {
    const container: HTMLElement = this.canvaContainer.nativeElement;
    return { top: container.offsetTop, width: container.offsetWidth };
  }

  private async __connectPressureDevice(_firstStart: boolean) {
    // pressureDeviceConnected() is always true in the browser to preview the
    // graph, so only the real device decides whether there is one to talk to.
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    if (pressureDevice) {
      this.deattachToPressureChange();

      if (!_firstStart) {
        /** IF we're a PRS or Bookoo-device we stop the transmission and start it after 300ms again **/
        await this.stopPressureSensor(pressureDevice);
        await sleep(300);
        if (this.bleManager.getPressureDevice() !== pressureDevice) {
          // Disconnected or replaced while waiting.
          return;
        }
      }
      if (_firstStart) {
        pressureDevice.updateZero();
      }
      pressureDevice.enableValueTransmission().catch((ex) => {
        this.uiLog.error('Pressure device - enable transmission failed', ex);
      });
      if (
        this.brewComponent?.timer?.isTimerRunning() === true &&
        _firstStart === false
      ) {
        this.attachToPressureChange();
      } else if (this.settings.pressure_threshold_active) {
        this.attachToPressureChange();
      }

      this.changeDetectorRef.markForCheck();
    }
  }

  /** A sensor that is just going away refuses the write; nothing depends on its answer. */
  private async stopPressureSensor(sensor: PressureDevice): Promise<void> {
    try {
      await sensor?.disableValueTransmission();
    } catch (ex) {
      this.uiLog.error('Pressure device - disable transmission failed', ex);
    }
  }

  private async __connectTemperatureDevice(_firstStart: boolean) {
    if (this.temperatureDeviceConnected()) {
      this.deattachToTemperatureChange();

      if (_firstStart) {
        const temperatureDevice: TemperatureDevice =
          this.bleManager.getTemperatureDevice();
      }
      if (
        this.brewComponent?.timer?.isTimerRunning() === true &&
        _firstStart === false
      ) {
        this.attachToTemperatureChange();
      } else if (this.settings.temperature_threshold_active) {
        this.attachToTemperatureChange();
      }

      this.changeDetectorRef.markForCheck();
    }
  }

  /** The start button of the scale starts or resumes the brew as the app's does. */
  private startFromScale(): void {
    const timer = this.brewComponent?.timer;
    if (timer?.isTimerRunning() !== false) {
      return;
    }
    const start = timer.timer.hasStarted
      ? this.brewComponent.timerResumedPressed(SCALE_BUTTON)
      : this.brewComponent.timerStartPressed(SCALE_BUTTON);
    start.catch((error) =>
      this.uiLog.error('Brew - Start from the scale failed', error),
    );
  }

  private brewRuns(): boolean {
    return this.brewComponent.timer?.isTimerRunning() === true;
  }

  /** A button of the scale does what the one of the app does; null where one button starts and stops. */
  private scaleButtonPressed(command: SCALE_TIMER_COMMAND | null): void {
    if (command === SCALE_TIMER_COMMAND.RESET) {
      void this.askForReset();
    } else if (this.brewRuns() && command !== SCALE_TIMER_COMMAND.START) {
      this.brewComponent.timer.pauseTimer();
    } else if (command !== SCALE_TIMER_COMMAND.STOP) {
      // Without a brew there is nothing to stop, nor to save.
      this.startFromScale();
    }
    this.changeDetectorRef.markForCheck();
  }

  /** The timer of the scale is back at zero already; the brew follows only with a "yes". */
  private async askForReset(): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'SCALE_RESET_TRIGGERED_DESCRIPTION',
      'SCALE_RESET_TRIGGERED_TITLE',
      true,
    );
    if (choice === 'YES') {
      this.brewComponent.timer?.reset();
      this.changeDetectorRef.markForCheck();
    }
  }

  /** Someone tared the scale with its own button. */
  private scaleTared(): void {
    // Neither a stored brew nor one that waits for its machine has weighed anything.
    if (this.showsStoredRun || this.awaitsShot()) {
      return;
    }
    this.data[weighedAmount(this.data.getPreparation().style_type)] = 0;
    this.changeDetectorRef.markForCheck();
  }

  /** One that comes to a brew is left as it is: the coffee can be on it already. */
  private scaleCame(): void {
    this.scaleLink.followScale();
    if (!this.scaleLink.readsConnected()) {
      this.uiLog.log(
        'Brew - A scale other than the one of the recording connected, it is not used',
      );
      return;
    }
    this.deattachToWeightChange();
    if (this.brewRuns()) {
      this.attachToScaleWeightChange();
    }
    this.showScale();
    this.showDevices(true);
  }

  private scaleWent(): void {
    this.scaleLink.followScale();
    this.deattachToWeightChange();
    this.deattachToFlowChange();
    this.deattachToTextToSpeedChange();
    this.takeLastAmount();
    this.showDevices(false);
  }

  private showScale(): void {
    this.attachToFlowChange();
    this.attachToTextToSpeechChange();
    this.changeDetectorRef.markForCheck();
  }

  /** What the scale is told when a brew opens; resolves whether the brew is still there then. */
  private setScaleBack(): Promise<boolean> {
    return this.scaleLink.setBack({
      tare: this.settings.bluetooth_scale_tare_on_brew === true,
      stopTimer: this.settings.bluetooth_scale_stop_timer_on_brew === true,
      resetTimer: this.settings.bluetooth_scale_reset_timer_on_brew === true,
    });
  }

  public getActualSmoothedWeightPerSecond(): number {
    try {
      return this.uiHelper.toFixedIfNecessary(
        this.flow_profile_raw.realtimeFlow[
          this.flow_profile_raw.realtimeFlow.length - 1
        ].flow_value,
        2,
      );
    } catch (ex) {
      return 0;
    }
  }

  public getActualSmoothedWeightSecondPerSecond(): number {
    try {
      return this.uiHelper.toFixedIfNecessary(
        this.flow_profile_raw.realtimeFlowSecond[
          this.flow_profile_raw.realtimeFlowSecond.length - 1
        ].flow_value,
        2,
      );
    } catch (ex) {
      return 0;
    }
  }

  public setActualTemperatureInformation(_temperature) {
    this.readings.next({ temperature: _temperature });
    this.formText.write(
      this.temperatureEl?.nativeElement,
      _temperature + ' °C',
    );
  }

  public setActualPressureInformation(_pressure) {
    this.readings.next({ pressure: _pressure });
    this.formText.write(this.pressureEl?.nativeElement, _pressure + ' bar');
  }

  public getActualScaleWeight() {
    return this.uiHelper.toFixedIfNecessary(this.scaleLink.weight(), 1);
  }

  public setActualSmartInformation(_weight: number = null) {
    if (!this.canWePlot()) {
      //Ignore this method
      return;
    }
    let actualScaleWeight = this.getActualScaleWeight();

    if (_weight !== null) {
      actualScaleWeight = _weight;
    }
    const actualSmoothedWeightPerSecond =
      this.getActualSmoothedWeightPerSecond();
    const avgFlow = this.uiHelper.toFixedIfNecessary(this.getAvgFlow(), 2);
    this.readings.next({
      weight: actualScaleWeight,
      flow: actualSmoothedWeightPerSecond,
    });
    this.formText.write(
      this.smartScaleWeightEl?.nativeElement,
      actualScaleWeight + ' g',
    );
    this.formText.write(
      this.smartScaleWeightPerSecondEl?.nativeElement,
      actualSmoothedWeightPerSecond + ' g/s',
    );
    this.formText.write(
      this.smartScaleAvgFlowPerSecondEl?.nativeElement,
      'Ø ' + avgFlow + ' g/s',
    );
    const grindWeight = this.data?.grind_weight;
    let ratioText = '1 / ?';
    if (actualScaleWeight > 0 && grindWeight > 0) {
      ratioText = '1 / ' + (actualScaleWeight / grindWeight).toFixed(2);
    }
    this.formText.write(
      this.smartScaleBrewRatio?.nativeElement,
      '(' + ratioText + ')',
    );
  }

  public setActualSmartSecondInformation(_weight: number) {
    const actualScaleWeight = this.uiHelper.toFixedIfNecessary(_weight, 1);
    const actualSmoothedWeightPerSecond =
      this.getActualSmoothedWeightSecondPerSecond();
    this.formText.write(
      this.smartScaleSecondWeightEl?.nativeElement,
      actualScaleWeight + ' g',
    );
    this.formText.write(
      this.smartScaleWeightSecondPerSecondEl?.nativeElement,
      actualSmoothedWeightPerSecond + ' g/s',
    );
  }

  /**
   * Carries the time axis with the timer while no sample moves it, once per
   * second; with milliseconds shown the timer ticks every 10 ms.
   */
  public timerTicked(): void {
    const timer = this.brewComponent?.timer;
    const sec = timer?.isTimerRunning() ? timer.getSeconds() : 0;
    if (sec === this.axisSec) {
      return;
    }
    this.axisSec = sec;
    if (sec > this.liveBuffer.endTime() + 1) {
      this.updateChart();
    }
  }

  /**
   * Sets the visible time range for the timer and the maximized view; the
   * renderer draws new samples on its own, at most once per frame.
   */
  public updateChart(): void {
    const viewport = (maximized: boolean) =>
      liveViewport({
        graphTime: this.liveAxisSettings().graph_time,
        style: this.getPreparation().style_type,
        maximized,
        timerRunning:
          this.recording ||
          this.brewComponent?.timer?.isTimerRunning() === true,
        hasSamples: this.liveBuffer.seriesIds().length > 0,
        timerSec: this.axisSec,
      });
    this.renderer?.setViewport(viewport(false));
    this.maximizedRenderer?.setViewport(viewport(true));
  }

  private canWePlot(): boolean {
    if (!this.baristamode || (this.baristamode && this.showAdvancedBarista)) {
      return true;
    }
    return false;
  }

  public async timerReset(_event) {
    // Bloom time and first drip belong to the run the reset throws away, also
    // when typed in. In a wait for the machine none has begun: they stay.
    if (!this.awaitsShot()) {
      this.clearBloomingTime();
      this.clearFirstDrip();
    }
    await this.resetRecording();
  }

  private async resetRecording(): Promise<void> {
    this.awaitsShot.set(false);
    this.forgetStops();
    this.shotProgram = undefined;
    this.shotTarget = undefined;
    this.toldMachineAway = false;
    this.recording = false;
    // From its release on, another scale can be heard, too. That one had no part
    // in the brew, so it is not set back.
    this.deattachToWeightChange();
    this.scaleLink.doubleWeight(false);
    const setsScaleBack = this.scaleLink.readsConnected();
    this.scaleLink.releaseRecording();
    this.timerTouched = true;
    // At once: the next brew can begin while the devices are still set back.
    const hadData = this.recorder.hasData();
    this.clearRecording();
    const scale: BluetoothScale = this.bleManager.getScale();
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();

    this.stopReadingMachine();

    const devices = !!(scale || pressureDevice || temperatureDevice);
    if (!devices && !hadData) {
      this.lookForNextShot();
      return;
    }
    if (devices && this.isEdit) {
      // The file of the stored brew stays until the brew is saved, so
      // that leaving the form without saving keeps its graph.
      this.data.flow_profile = '';
    }
    await this.uiAlert.showLoadingSpinner();
    if (setsScaleBack) {
      await this.scaleLink.setBack();
    }
    this.lookForNextShot();
    // A brew that began meanwhile has its devices from its start on.
    if (!this.left && !this.recording) {
      await this.showDevicesAnew();
      // Give the buttons a bit of time, 100ms won't be an issue for user flow
      await sleep(200);
    }
    await this.uiAlert.hideLoadingSpinner();
  }

  /**
   * The barista mode looks for the next shot only once the scale is set back:
   * a machine that still ends the last one would count as the next.
   */
  private lookForNextShot(): void {
    if (this.baristamode && !this.left) {
      this.listenToMachine();
    }
  }

  /** The scale is shown all the time; a sensor only where it can start the next brew. */
  private async showDevicesAnew(): Promise<void> {
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();
    // 551 - Always attach to flow change, even when reset is triggerd
    this.attachToFlowChange();
    this.attachToTextToSpeechChange();

    if (pressureDevice) {
      /**for the PRS and the bookoo, we maybe just resetted the timer,
       *  because of preset, and we still want that the values keep sending,
       *  therefore we don't use disableValueTransmission here
       *  pressureDevice.disableValueTransmission();
       *  **/

      this.deattachToPressureChange();
      if (this.settings.pressure_threshold_active === true) {
        // After attaching attach again
        this.attachToPressureChange();
      }
    }

    if (temperatureDevice) {
      this.deattachToTemperatureChange();
      if (this.settings.temperature_threshold_active === true) {
        // After attaching attach again
        this.attachToTemperatureChange();
      }
    }

    //Check if we have an reference flow, and when reset, preset it again
    if (this.isEdit && this.data.reference_flow_profile) {
      await this.readReferenceFlowProfile(this.data);
    }

    // We just initialize flow chart for the pressure sensor when the type is espresso
    if (
      this.bleManager.getScale() ||
      temperatureDevice ||
      !pressureDevice ||
      this.data.getPreparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO
    ) {
      this.redrawGraph();
    }
  }

  /** The timer pauses at the brew's current time; the graph's clock runs on. */
  private openTimerPause(): void {
    const second = this.data?.brew_time || 0;
    this.recorder.openPause(
      this.settings?.brew_milliseconds
        ? second + (this.data?.brew_time_milliseconds || 0) / 1000
        : wholeSecondPauseStart(second, [
            this.data?.coffee_blooming_time,
            this.data?.coffee_first_drip_time,
          ]),
    );
  }

  public async timerPaused(_event) {
    if (this.awaitsShot()) {
      this.awaitsShot.set(false);
      // No report came: what was weighed since the tap is the brew.
      this.__setScaleWeight(this.recorder.amount);
      this.__setScaleSecondWeight(
        this.flow_profile_raw.weightSecond?.at(-1)?.actual_weight,
      );
    }
    if (this.recording) {
      this.openTimerPause();
    }
    this.recording = false;
    this.takeLastAmount();
    this.speakBrewEnd();
    this.scaleLink.doubleWeight(false);
    const scale: BluetoothScale = this.bleManager.getScale();
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();
    if (scale || pressureDevice || temperatureDevice) {
      if (scale) {
        this.stopScaleTimer();
        this.deattachToWeightChange();
        this.deattachToFlowChange();
        // The spoken weight stays attached: it is silent while paused, and a resume
        // from the scale button does not call timerResumed.
      }
      if (pressureDevice) {
        this.deattachToPressureChange();
      }
      if (temperatureDevice) {
        this.deattachToTemperatureChange();
      }
    }
    // A stopped brew is shown whole.
    this.updateChart();

    // If machineStopScriptWasTriggered would be true, we would already hit the weight mark, and therefore the stop was fired, and we don't fire it twice.
    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.XENIA &&
      this.machineStopScriptWasTriggered === false
    ) {
      this.machineStopScriptWasTriggered = true;
      // If the event is not xenia, we pressed buttons, if the event was triggerd by xenia, timer already stopped.
      // If we press pause, stop scripts.
      this.uiLog.log(`Xenia Script - Pause button pressed, stop script`);
      const prepDeviceCall: XeniaDevice = this.brewComponent
        ?.brewBrewingPreparationDeviceEl?.preparationDevice as XeniaDevice;
      prepDeviceCall.stopScript().catch((_msg) => {
        this.uiToast.showInfoToast(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_STOP_FAILED',
        );
        this.uiLog.log('We could not stop script - manual triggered: ' + _msg);
      });
      this.writeExecutionTimeToNotes(
        'Stop script (Pause button)',
        0,
        this.translate.instant(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_STOP',
        ),
      );
    }
    this.pauseMachine(_event);
    // Told to stop or not, the machine goes on reporting, and would report its
    // next shot: neither belongs to a brew that is over. The barista mode reads
    // it anew with its reset.
    this.stopReadingMachine();

    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.MOVE2 &&
      _event !== 'shot_ended' &&
      this.machineStopScriptWasTriggered === false
    ) {
      this.machineStopScriptWasTriggered = true;
      this.uiLog.log(`MOVE2 - Pause button pressed, stop shot`);
      const prepDeviceCall: Move2Device = this.brewComponent
        ?.brewBrewingPreparationDeviceEl?.preparationDevice as Move2Device;
      prepDeviceCall.stopShot().catch(() => this.reportMove2StopFailed());
    }

    if (!this.platform.is('capacitor')) {
      window.clearInterval(this.graphTimerTest);
    }
  }

  public async timerResumed(_event) {
    this.recorder.closePause();
    this.awaitPressureRise(this.recordedPressures.length > 0);
    this.toldToStopBefore ||= this.machineStopScriptWasTriggered;
    this.machineStopScriptWasTriggered = false;
    this.recording = true;
    this.holdTarget();
    // The scale of the recording stays, also when it dropped during the pause.
    this.holdScale();
    const scale: BluetoothScale | null = this.scaleLink.readsConnected()
      ? this.bleManager.getScale()
      : null;
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();
    const prepDeviceConnected =
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected();

    if (scale || pressureDevice || temperatureDevice || prepDeviceConnected) {
      if (scale && _event !== SCALE_BUTTON) {
        void this.scaleLink.timer(SCALE_TIMER_COMMAND.START);
      }

      if (scale) {
        this.attachToScaleWeightChange();
        this.attachToFlowChange();
        this.attachToTextToSpeechChange();
      }
      if (pressureDevice) {
        this.attachToPressureChange();
      }
      if (temperatureDevice) {
        this.attachToTemperatureChange();
      }
    }
    if (!this.baristamode) {
      this.listenToMachine(true);
    }
    this.updateChart();
  }

  /** The barista mode listens to its machine as soon as the form has connected it. */
  public sanremoYOUModeSelected() {
    if (
      this.data.preparationDeviceBrew?.params.selectedMode ===
      SanremoYOUMode.LISTENING_AND_CONTROLLING
    ) {
      this.listenToMachine();
    }
  }

  /**
   * The machine of the brew, made anew when the form connects another one.
   * Undefined without one, and for one this component still asks itself.
   */
  private machineOfBrew(): BrewMachine | undefined {
    const section = this.brewComponent?.brewBrewingPreparationDeviceEl;
    if (!section?.preparationDeviceConnected()) {
      return undefined;
    }
    const driver = section.preparationDevice;
    if (this.usedMachine?.driver !== driver) {
      const machine = this.machineWith(
        driver,
        section.getPreparationDeviceType(),
      );
      this.usedMachine = { driver, machine };
    }
    return this.usedMachine.machine;
  }

  /** The only place that knows which part goes with which driver. */
  private machineWith(
    driver: object,
    type: PreparationDeviceType,
  ): BrewMachine | undefined {
    switch (type) {
      case PreparationDeviceType.SANREMO_YOU:
        return new SanremoBrewMachine(driver as SanremoYOUDevice, {
          choice: () =>
            this.data.preparationDeviceBrew?.params as ISanremoYOUParams,
          lag: (program) =>
            this.sanremoLag(driver as SanremoYOUDevice, program),
          scaleConnected: () => this.scaleLink.readsConnected(),
          paddleCounts: !this.baristamode,
          weightPerProgram: this.baristamode,
          notice: (key) => this.machineNotice(key),
        });
      default:
        return undefined;
    }
  }

  /**
   * Seconds the coffee runs on after a stop: for a new brew those set for the
   * program on the page of the machine, in the barista mode those it learned.
   */
  private sanremoLag(driver: SanremoYOUDevice, program: StopProgram): number {
    const learned = this.baristamode ? sanremoProgramNamed(program) : undefined;
    return learned
      ? driver.getResidualLagTimeByProgram(learned.number)
      : sanremoBrewLag(
          this.data.getPreparation().connectedPreparationDevice.customParams ??
            {},
          program,
        );
  }

  /** A brew that is `resumed` reads on: neither the machine nor its times begin anew. */
  private listenToMachine(resumed = false): void {
    this.leaveMachine();
    const machine = this.machineOfBrew();
    this.endListening = machine?.listen(
      this.machineListener(machine, resumed),
      resumed,
    );
  }

  /** From then on the brew takes nothing more of what the machine reports. */
  public leaveMachine(): void {
    this.endListening?.();
    this.endListening = undefined;
  }

  /** Hands what the machine reports to the recorder, the clock and the end of the brew. */
  private machineListener(
    machine: BrewMachine,
    resumed: boolean,
  ): MachineListener {
    let begun = resumed;
    const lost = () => {
      this.tellMachineAway();
      // A brew of the form that runs goes on from the tap, also when the machine
      // is there later. One that waits begins with its shot all the same.
      begun ||= !this.baristamode && !this.awaitsShot();
    };
    return {
      shotStarted: () => {
        // Another one in the same brew goes into its graph without a word.
        if (!begun) {
          begun = true;
          this.shotReported();
        }
      },
      // The brew runs on: the coffee still drips.
      shotEnded: () => undefined,
      stands: () => {
        if (this.isOverWithMachine()) {
          this.endBaristaShot();
        }
      },
      frame: (frame) => {
        if (this.baristamode) {
          this.nameShot(machine);
        }
        this.takeMachineFrame(frame);
      },
      unreachable: () => {
        // One that goes on had its machine: no dialog lies over it.
        if (!resumed) {
          this.goOnWithoutMachine(machine.type);
        }
        lost();
      },
      lost,
      notice: (key) => this.machineNotice(key),
    };
  }

  /** In passing; the page of the barista mode shows it by itself between two shots. */
  private tellMachineAway(): void {
    if (!this.toldMachineAway && this.recording) {
      this.toldMachineAway = true;
      void this.uiToast.showInfoToast(
        'PREPARATION_DEVICE.CONNECTION_INTERRUPTED',
      );
    }
  }

  private shotReported(): void {
    if (this.baristamode && this.scaleLink.weight() !== 0) {
      //Just tare if the scale is not zero yet.
      void this.scaleLink.tare();
    }
    void this.uiAlert.hideLoadingSpinner();
    void this.uiToast.showInfoToast(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_STARTED',
    );
    this.takeShotReport();
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Whether a shot of the barista mode is over, now that the machine stands.
   * Without its scale, though another one may be there, its timer would run on
   * for ever and take in the next shot.
   */
  private isOverWithMachine(): boolean {
    return (
      this.baristamode &&
      (!this.scaleLink.readsConnected() ||
        (this.brewRuns() && scaleShowsShotEnd(this.flow_profile_raw.weight)))
    );
  }

  private endBaristaShot(): void {
    const weighed = this.scaleLink.readsConnected();
    this.brewComponent.timer?.pauseTimer('sanremo_you');
    this.leaveMachine();
    this.updateChart();
    if (!weighed) {
      void this.uiToast.showInfoToast(
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
      );
    }
  }

  private takeMachineFrame(frame: MachineFrame): void {
    const { pressure, temperature, water } = frame;
    if (pressure !== undefined) {
      this.__setPressureFlow({ actual: pressure, old: pressure });
    }
    if (temperature !== undefined) {
      this.__setTemperatureFlow({ actual: temperature, old: temperature });
    }
    if (water) {
      this.recorder.water(water.volume, water.flow);
    }
  }

  /** What the user has to know of the machine, also once the brew is over. */
  private machineNotice(key: string): void {
    void this.uiToast.showInfoToast(key);
  }

  private startMachine(): void {
    // First the listening: YOUmod has to hear before the shot that the app stops it.
    if (!this.baristamode) {
      this.listenToMachine();
    }
    this.machineOfBrew()
      .start()
      .catch((error) => this.uiLog.log(`The shot did not start: ${error}`));
  }

  private stopMachine(cause: MachineStopCause): void {
    this.stopUnderWay = true;
    void this.machineOfBrew()
      .stop(cause)
      .then((result) => {
        this.stopUnderWay = false;
        this.uiLog.log(`Stop of the machine, ${cause}: ${result}`);
      });
  }

  /** The brew stopped: so does the machine, unless its shot is over. */
  private pauseMachine(_event: unknown): void {
    const machine = this.machineOfBrew();
    if (!machine) {
      return;
    }
    if (_event !== 'sanremo_you' && _event !== 'shot_ended') {
      this.machineStopScriptWasTriggered = true;
      this.stopMachine('brewOver');
    }
    if (this.machineStopScriptWasTriggered && this.scaleLink.readsConnected()) {
      // The scale handler that paused the timer records its weight only after this.
      setTimeout(
        () => machine.finalWeight?.(this.data.brew_beverage_quantity),
        0,
      );
    }
    if (this.baristamode) {
      //Let this timeout stand, we don't want to have an await
      setTimeout(() => {
        this.brewComponent.timer?.reset();
      }, 1000);
    }
  }

  /**
   * The machine reports its shot, and the brew begins with it. Not one that
   * runs already though its shot is left to the machine, as somebody started
   * the timer in the wait or at the scale, or a sensor did: what was timed and
   * weighed since then stays, and the values of the machine join it.
   */
  private takeShotReport(): void {
    const runsAlready =
      !this.baristamode &&
      !this.awaitsShot() &&
      this.whoStartsShot() === 'machine';
    if (!runsAlready) {
      this.beginShot();
    }
  }

  /** The times of the brew begin, with the report of the machine or by hand in the wait for it. */
  public beginShot(): void {
    const { timer, measured } = this.brewComponent;
    const awaited = this.awaitsShot();
    this.endWait();
    // What was measured before is no time of this shot. A time taken over from
    // the last brew stays until this one takes its own.
    if (measured.has('coffee_blooming_time')) {
      this.clearBloomingTime();
    }
    if (measured.has('coffee_first_drip_time')) {
      this.clearFirstDrip();
    }
    this.rearmFirstDrip();
    this.data.brew_time = 0;
    this.data.brew_time_milliseconds = 0;
    timer?.initTimer(false);
    if (this.baristamode) {
      this.timerStarted('sanremo_barista_mode');
    }
    timer?.startTimer(false, false);
    if (awaited) {
      this.dropReadingsOfWait();
    }
    this.updateChart();
  }

  /** The app waits no longer and the brew runs, with the report of the machine or without. */
  private endWait(): void {
    if (this.awaitsShot()) {
      this.awaitsShot.set(false);
      this.brewBegins();
      this.shotBegan.emit();
    }
  }

  /** The cup put on the scale in the wait is no coffee, and the graph begins with the shot. */
  private dropReadingsOfWait(): void {
    this.clearRecording();
    void this.tareAtStart();
  }

  public startFetchingDataFromMeticulous() {
    const prepDeviceCall: MeticulousDevice = this.brewComponent
      .brewBrewingPreparationDeviceEl.preparationDevice as MeticulousDevice;

    this.stopFetchingDataFromMeticulous();
    const read = this.beginMachineRead();

    let hasShotStarted = false;
    prepDeviceCall.connectToSocket().then(
      (_connected) => {
        if (read.aborted) {
          return;
        }
        if (_connected) {
          if (!this.awaitsShot()) {
            void this.uiAlert.showLoadingSpinner(
              'PREPARATION_DEVICE.TYPE_METICULOUS.PROFILE_LOADED_SHOT_STARTING',
            );
          }
          this.meticulousInterval = setInterval(() => {
            const shotData: MeticulousShotData =
              prepDeviceCall.getActualShotData();

            if (shotData.extracting === true && hasShotStarted === false) {
              this.data.pressure_profile = shotData.loaded_profile;
              this.uiAlert.hideLoadingSpinner();
              this.uiToast.showInfoToast(
                'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_STARTED',
              );
              hasShotStarted = true;
              this.takeShotReport();
            } else if (
              shotData.extracting === false &&
              hasShotStarted === true
            ) {
              hasShotStarted = false;

              this.brewComponent.timer?.pauseTimer('meticulous');
              this.stopFetchingDataFromMeticulous();
              this.updateChart();
              this.uiToast.showInfoToast(
                'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
              );
              return;
            }
            if (hasShotStarted) {
              this.takeMeticulousReading(shotData);
            }
          }, 100);
        } else if (this.awaitsShot()) {
          this.goOnWithoutMachine('Meticulous');
        }
      },
      () => {
        //Should never trigger
      },
    );
  }

  /** Without a connection no report comes, so the brew goes on from the tap. */
  private goOnWithoutMachine(machine: string): void {
    this.toldMachineAway = true;
    this.uiLog.error(
      `Brew-Brewing-Graph - ${machine} - We could not connect to websocket`,
    );
    this.endWait();
    void this.uiAlert.showMessage(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT',
      undefined,
      undefined,
      true,
    );
  }

  private takeMeticulousReading(shotData: MeticulousShotData): void {
    this.__setPressureFlow(
      { actual: shotData.pressure, old: shotData.pressure },
      // The weight of the same report moves the second on.
      false,
    );

    /** this.__setTemperatureFlow({
                    actual: shotData.temperature,
                    old: shotData.temperature,
                  });**/

    this.__setFlowProfile({
      actual: shotData.weight,
      old: shotData.oldWeight,
      smoothed: shotData.smoothedWeight,
      oldSmoothed: shotData.oldSmoothedWeight,
      notMutatedWeight: shotData.weight,
    });

    // Override weight-based flow with Meticulous gravimetric flow if available
    const flow = machineFlow(shotData.gravimetric_flow);
    if (flow !== undefined) {
      this.recorder.overrideFlow(flow);
    }

    //this.__setMachineWeightFlow({ actual: shotData.weight, old: shotData.weight,smoothed:100,oldSmoothed:100 });
    //this.__setMachineWaterFlow({ actual: shotData.flow, old: shotData.flow });

    this.setActualSmartInformation(shotData.weight);

    // We have found a written weight which is above 5 grams at least
    this.__setScaleWeight(shotData.weight);
  }

  public startFetchingAndSettingDataFromXenia() {
    const prepDeviceCall: XeniaDevice = this.brewComponent
      ?.brewBrewingPreparationDeviceEl?.preparationDevice as XeniaDevice;

    this.stopFetchingAndSettingDataFromXenia();

    const setTempAndPressure = () => {
      const temp = prepDeviceCall.getTemperature();
      const press = prepDeviceCall.getPressure();
      this.__setPressureFlow({ actual: press, old: press });
      this.__setTemperatureFlow({ actual: temp, old: temp });
    };
    /**
     * This doesn't need to be awaited, we get the data from the device when it happens.
     * When we would await it we would maybe build in very big lag potential
     */
    prepDeviceCall.fetchPressureAndTemperature(() => {
      // before we start the interval, we fetch the data once to overwrite, and set them.
      setTempAndPressure();
    });
    setTimeout(() => {
      // Give the machine some time :)
      // After discussion with Holger we set this to 1s to give the machine more time
      prepDeviceCall.fetchAndSetDeviceTemperature(() => {
        try {
          const temp = prepDeviceCall.getDevicetemperature();
          if (temp > 70) {
            this.data.brew_temperature = this.uiHelper.toFixedIfNecessary(
              temp,
              2,
            );
          }
        } catch (ex) {}
      });
    }, 2500);

    this.xeniaOverviewInterval = setInterval(async () => {
      try {
        // We don't use the callback function to make sure we don't have to many performance issues
        prepDeviceCall.fetchPressureAndTemperature(() => {
          //before we start the interval, we fetch the data once to overwrite, and set them.
          setTempAndPressure();
        });
      } catch (ex) {}
    }, 500);
  }

  public stopFetchingAndSettingDataFromXenia() {
    if (this.xeniaOverviewInterval !== undefined) {
      clearInterval(this.xeniaOverviewInterval);
      this.xeniaOverviewInterval = undefined;
    }
  }

  /** The machine may answer late: the signal tells whether it is still to be read. */
  private beginMachineRead(): AbortSignal {
    this.machineRead?.abort();
    this.machineRead = new AbortController();
    return this.machineRead.signal;
  }

  public startFetchingDataFromMove2() {
    const section = this.brewComponent?.brewBrewingPreparationDeviceEl;
    const prepDeviceCall = section?.preparationDevice as Move2Device;

    // To continuously poll the updated pressure from the class property:
    this.stopFetchingDataFromMove2();
    let grabbedFirstTimeTemperature = undefined;
    this.move2FetchingInterval = setInterval(() => {
      // Out of reach, its driver only knows the values from before.
      if (!section.machine().connected) {
        return;
      }
      const pressure = prepDeviceCall.getPressure();

      if (grabbedFirstTimeTemperature === undefined) {
        grabbedFirstTimeTemperature = prepDeviceCall.getTemperature();
      }
      //The temperature would drop, because the temperature is taken out of the boiler, so we sample the first grabbed temperature.
      const temperature: number = grabbedFirstTimeTemperature;

      this.__setPressureFlow({ actual: pressure, old: pressure });
      if (temperature !== undefined) {
        this.__setTemperatureFlow({ actual: temperature, old: temperature });
      }
    }, 100);
  }

  public stopFetchingDataFromMove2() {
    if (this.move2FetchingInterval !== undefined) {
      clearInterval(this.move2FetchingInterval);
      this.move2FetchingInterval = undefined;
    }
  }

  public stopFetchingDataFromMeticulous() {
    this.machineRead?.abort();
    if (this.meticulousInterval !== undefined) {
      clearInterval(this.meticulousInterval);
      this.meticulousInterval = undefined;
    }
  }

  /** Ends the reading of the machine, whichever it is. */
  private stopReadingMachine(): void {
    this.stopFetchingAndSettingDataFromXenia();
    this.stopFetchingDataFromMeticulous();
    this.stopFetchingDataFromMove2();
    this.leaveMachine();
  }

  /**
   * "Tare when the timer starts": after a tap the brew waits until the scale
   * shows 0 g. Resolves to false when the brew was left meanwhile.
   */
  public async timerStartPressed(_event): Promise<boolean> {
    if (
      _event === 'AUTO_LISTEN_SCALE' ||
      _event === 'AUTO_START_PRESSURE' ||
      _event === 'AUTO_START_TEMPERATURE' ||
      _event === SCALE_BUTTON ||
      !this.canTareAtStart()
    ) {
      return true;
    }
    if (this.scaleLink.weight() !== 0) {
      await this.uiAlert.showLoadingSpinner();
      await this.scaleLink.settleAtZero();
    }
    this.brewComponent.checkChanges();
    this.changeDetectorRef.markForCheck();
    await this.uiAlert.hideLoadingSpinner();
    return !this.left;
  }

  public async timerStarted(_event) {
    if (this.left || this.brewComponent.timer?.isTimerRunning()) {
      //Maybe we got temperature threshold, bar threshold, and weight threshold, it could be three triggers. so we ignore that one
      return;
    }
    this.forgetStops();
    this.recording = true;
    this.holdTarget();
    this.scaleLink.releaseRecording();
    this.holdScale();
    this.timerTouched = true;

    const prepDeviceConnected =
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected();

    // Reset webhook flag here (not in attachToScaleWeightChange) so a
    // scale reconnect mid-shot cannot re-arm the webhook.
    this.webhookFired = false;
    // Capture target weight now, before brew_beverage_quantity gets
    // overwritten with the live scale reading during the shot.
    this.webhookTargetWeight = webhookTarget({
      webhook: this.settings?.brew_by_weight_webhook,
      baristaMode: this.baristamode,
      machineEnds: this.machineEndsShot(),
      quantity: this.data.brew_beverage_quantity,
    });
    this.awaitsShot.set(this.isLeftToMachine(_event));
    if (this.awaitsShot()) {
      void this.uiToast.showInfoToast('BREW_BAR.WAITING');
    } else {
      this.brewBegins();
    }
    const scale: BluetoothScale = this.bleManager.getScale();
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();
    if (!this.platform.is('capacitor')) {
      let weight = 0;
      let realtime_flow = 0;
      let flow = 0;
      let pressure = 0;
      let temperature = 0;

      weight = 0;
      const genRand = (min, max, decimalPlaces) => {
        const randomFloat =
          crypto.getRandomValues(new Uint8Array(1))[0] / Math.pow(2, 8);
        const rand = randomFloat * (max - min) + min;
        const power = Math.pow(10, decimalPlaces);
        return Math.floor(rand * power) / power;
      };
      // Pressure and temperature wander like a real reading instead of jumping
      // across the whole axis every 100 ms.
      const wander = (value: number, max: number): number => {
        const step =
          (crypto.getRandomValues(new Uint8Array(1))[0] / 255 - 0.5) * 0.6;
        return Math.min(max, Math.max(0, value + step));
      };
      pressure = genRand(0, 16, 2);
      temperature = genRand(0, 90, 2);
      this.graphTimerTest = setInterval(() => {
        flow = Math.floor(
          (crypto.getRandomValues(new Uint8Array(1))[0] / Math.pow(2, 8)) * 11,
        );
        realtime_flow = Math.floor(
          (crypto.getRandomValues(new Uint8Array(1))[0] / Math.pow(2, 8)) * 11,
        );
        weight = weight + genRand(0.1, 2, 2);
        pressure = wander(pressure, 16);
        temperature = wander(temperature, 90);
        if (spokenBrewValues(this.settings).weight) {
          this.textToSpeech.speak(weight.toString());
        }

        this.__setPressureFlow({ actual: pressure, old: pressure });

        this.__setTemperatureFlow({ actual: temperature, old: temperature });
        this.__setFlowProfile({
          actual: weight,
          old: 1,
          smoothed: 1,
          oldSmoothed: 1,
        });
        this.setActualSmartInformation();
      }, 100);
    }

    if (scale || pressureDevice || temperatureDevice || prepDeviceConnected) {
      // First the live view, then the timer, else it lags hard.
      if (
        liveViewOnStart(
          {
            scale: !!scale,
            pressure: !!pressureDevice,
            temperature: !!temperatureDevice,
            machine: prepDeviceConnected
              ? (this.brewComponent.brewBrewingPreparationDeviceEl.getPreparationDeviceType() ??
                null)
              : null,
            espresso:
              this.data.getPreparation().style_type ===
              PREPARATION_STYLE_TYPE.ESPRESSO,
          },
          {
            maximize: this.settings.bluetooth_scale_maximize_on_start_timer,
            barista: this.baristamode,
            shown: this.brewComponent.maximizeFlowGraphIsShown,
          },
        )
      ) {
        void this.brewComponent.maximizeFlowGraph();
      }

      if (scale) {
        /** We don't need any delay here anymore, because all taring action was already done before, so just trigger the start
         * This will also reduce the issue that the DiFluid reports the Start and we don't attach anymore to changes.
         * **/
        if (_event !== SCALE_BUTTON) {
          void this.scaleLink.timer(SCALE_TIMER_COMMAND.START);
        }
      }

      if (
        pressureDevice &&
        this.settings.pressure_threshold_active === false &&
        _event !== 'AUTO_LISTEN_SCALE'
      ) {
        // Just update to zero if there is no threshold active
        pressureDevice.updateZero();
      }
      if (pressureDevice) {
        /**We don't need the enableValueTransmission here, because we do it on the connect pressure, more reliable**/
        //pressureDevice.enableValueTransmission();
      }

      this.updateChart();

      if (scale) {
        this.attachToScaleWeightChange();
        this.attachToFlowChange();
        this.attachToTextToSpeechChange();
      }
      if (
        pressureDevice &&
        (this.settings.pressure_threshold_active === false ||
          _event !== 'AUTO_START_PRESSURE')
      ) {
        this.attachToPressureChange();
      }
      if (
        temperatureDevice &&
        (this.settings.temperature_threshold_active === false ||
          _event !== 'AUTO_START_TEMPERATURE')
      ) {
        this.attachToTemperatureChange();
      }
    }
    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.XENIA
    ) {
      if (this.whoStartsShot() === 'app') {
        this.uiLog.log(`Xenia Script - Script start -  Trigger script`);
        const prepDeviceCall: XeniaDevice = this.brewComponent
          .brewBrewingPreparationDeviceEl.preparationDevice as XeniaDevice;
        prepDeviceCall
          .startScript(this.data.preparationDeviceBrew.params.scriptStartId)
          .catch((_msg) => {
            this.uiLog.log('We could not start script: ' + _msg);
            this.uiToast.showInfoToast(
              'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
            );
          });

        setTimeout(() => {
          prepDeviceCall.getOverview().then(
            (_jsonResp: any) => {
              this.uiLog.log(
                'Check of xenia answer if script started MA_STATUS: ' +
                  _jsonResp.MA_Status,
              );
              if (_jsonResp.MA_STATUS === 3) {
                //Great we started.
              } else {
                //Oh no... lets try it again
                this.uiToast.showInfoToast(
                  'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_RETRY',
                );
                prepDeviceCall
                  .startScript(
                    this.data.preparationDeviceBrew.params.scriptStartId,
                  )
                  .catch((_msg) => {
                    this.uiLog.log('We could not start script: ' + _msg);
                    this.uiToast.showInfoToast(
                      'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
                    );
                  });
                try {
                  this.writeExecutionTimeToNotes(
                    'Start script - again',
                    this.data.preparationDeviceBrew.params.scriptStartId,
                    this.getScriptName(
                      this.data.preparationDeviceBrew.params.scriptStartId,
                    ),
                  );
                } catch (ex) {}
              }
            },
            () => {
              //Error... ignore
            },
          );
        }, 2000);
        this.writeExecutionTimeToNotes(
          'Start script',
          this.data.preparationDeviceBrew.params.scriptStartId,
          this.getScriptName(
            this.data.preparationDeviceBrew.params.scriptStartId,
          ),
        );
      }
      this.startFetchingAndSettingDataFromXenia();
    } else if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.METICULOUS
    ) {
      const prepDeviceCall: MeticulousDevice = this.brewComponent
        .brewBrewingPreparationDeviceEl.preparationDevice as MeticulousDevice;

      if (this.whoStartsShot() === 'app') {
        this.uiLog.log(
          `A Meticulous profile was choosen, execute it - ${this.data.preparationDeviceBrew.params.chosenProfileId}`,
        );
        const read = this.beginMachineRead();
        await prepDeviceCall.loadProfileByID(
          this.data.preparationDeviceBrew.params.chosenProfileId,
        );
        if (read.aborted) {
          return;
        }
        await prepDeviceCall.startExecute();
        if (read.aborted) {
          return;
        }
      } else {
        this.uiLog.log(
          'No Meticulous profile was selected, just listen for the start',
        );
      }

      this.startFetchingDataFromMeticulous();
    } else if (this.machineOfBrew()) {
      this.startMachine();
    } else if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.MOVE2
    ) {
      const prepDeviceCall: Move2Device = this.brewComponent
        .brewBrewingPreparationDeviceEl.preparationDevice as Move2Device;

      prepDeviceCall
        .startShot(this.data.preparationDeviceBrew.params as Move2Params)
        .catch((_msg) => {
          this.uiLog.log('We could not start shot on move2: ' + _msg);
          this.uiToast.showInfoToast('PREPARATION_DEVICE.SHOT_START_FAILED');
        });

      this.startFetchingDataFromMove2();
    }
  }

  public getAvgFlow(): number {
    return this.recorder.averageFlow();
  }

  public async startListeningToScaleChange($event) {
    const scale: BluetoothScale = this.bleManager.getScale();

    if (scale) {
      this.deattachToScaleListening();
      await this.uiAlert.showLoadingSpinner();

      const pressureDevice: PressureDevice =
        this.bleManager.getPressureDevice();
      if (pressureDevice) {
        // Just update to zero if there is no threshold active
        pressureDevice.updateZero();
      }

      // Times taken over from the last brew stay until this one takes its own;
      // those of an edited brew belong to the run this one replaces.
      if (this.isEdit) {
        this.clearBloomingTime();
        this.clearFirstDrip();
      }
      const reset = this.resetRecording();
      // Not after it: a sensor can start the brew before the scale is set back.
      this.brewComponent.timer?.resetWithoutEmit(false);
      await reset;

      const open = await this.scaleLink.untilTareShows();

      this.changeDetectorRef.markForCheck();

      await this.uiAlert.hideLoadingSpinner();
      // One that connected meanwhile was not tared; the bar offers the wait anew.
      const sameScale = this.bleManager.getScale() === scale;
      if (!open || !sameScale || this.brewRuns()) {
        return;
      }

      this.uiToast.showInfoToast('SMART_SCALE_LISTENING_STARTED');
      this.endScaleWait = this.scaleLink.waitFor(
        // With a machine that was chosen or connected since, a cup must not start it.
        () =>
          this.whoStartsShot() === 'unseen'
            ? this.settings.bluetooth_scale_listening_threshold_start
            : 0,
        () => void this.autoStart('AUTO_LISTEN_SCALE'),
      );
    }
  }

  public deattachToScaleListening() {
    this.endScaleWait?.();
  }

  /** The brew ends, and the timer of the scale with it unless it never ran along. */
  public stopScaleTimer(): void {
    if (!this.showsStoredRun) {
      void this.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    }
  }

  /**
   * The brew keeps the scale it has now. Where one of the two cups of an espresso
   * stands on it, that counts twice until the brew stops, also once the scale has
   * come back.
   */
  private holdScale(): void {
    this.scaleLink.holdForRecording();
    this.scaleLink.doubleWeight(
      this.espressoJustOneCup &&
        this.data.getPreparation().style_type ===
          PREPARATION_STYLE_TYPE.ESPRESSO,
    );
  }

  /**
   * The shot of the form is stopped at the weight that is set now, whatever is
   * typed while it runs. One of the barista mode gets its weight in nameShot().
   */
  private holdTarget(): void {
    if (!this.baristamode) {
      this.shotTarget = this.targetAsSet();
    }
  }

  /** The weight the form is set to stop its shot at now; undefined while it has no machine. */
  private targetAsSet(): ShotTarget | null | undefined {
    const section = this.brewComponent?.brewBrewingPreparationDeviceEl;
    if (!section?.preparationDeviceConnected()) {
      return undefined;
    }
    const machine = section.getPreparationDeviceType();
    const { params } = this.data.preparationDeviceBrew;
    const at = (weight: unknown, ahead: boolean): ShotTarget | null => {
      // As long as its field has the focus, the weight is still text.
      const grams = positiveDecimal(weight);
      const driver = section.preparationDevice as XeniaDevice | Move2Device;
      return grams > 0
        ? { machine, grams, lag: driver.getResidualLagTime(), ahead }
        : null;
    };
    switch (machine) {
      case PreparationDeviceType.XENIA: {
        const target = at(
          params?.scriptAtWeightReachedNumber,
          params?.brew_by_weight_active === true,
        );
        return target && this.isFirstXeniaScriptSet() ? target : null;
      }
      case PreparationDeviceType.MOVE2:
        return at(params?.stopAtWeight, true);
      default:
        return targetOf(this.machineOfBrew());
    }
  }

  public deattachToWeightChange() {
    this.endScaleRecording?.();
  }

  public deattachToFlowChange() {
    this.endScaleView?.();
    this.endSilenceWatch('scale');
  }

  public deattachToTextToSpeedChange() {
    if (this.textToSpeechWeightInterval) {
      clearInterval(this.textToSpeechWeightInterval);
      this.textToSpeechWeightInterval = undefined;
    }
  }

  /** The brew end stops what is still said; the time is said by the timer. */
  private speakBrewEnd() {
    if (spokenBrewValues(this.settings).startAndEnd) {
      this.textToSpeech.speak(
        this.translate.instant('TEXT_TO_SPEECH.BREW_ENDED'),
        true,
      );
    } else if (this.settings.text_to_speech_active) {
      this.textToSpeech.end();
    }
  }

  public deattachToPressureChange() {
    if (this.pressureDeviceSubscription) {
      this.pressureDeviceSubscription.unsubscribe();
      this.pressureDeviceSubscription = undefined;
    }
    this.endSilenceWatch('pressure');
  }

  public deattachToTemperatureChange() {
    if (this.temperatureDeviceSubscription) {
      this.temperatureDeviceSubscription.unsubscribe();
      this.temperatureDeviceSubscription = undefined;
    }
  }

  public attachToFlowChange() {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale) {
      this.deattachToFlowChange();

      const isEspressoBrew: boolean =
        this.data.getPreparation().style_type ===
        PREPARATION_STYLE_TYPE.ESPRESSO;
      this.endScaleView = this.scaleLink.read({
        weight: () => {
          this.setActualSmartInformation();
          this.endSilenceWatch('scale');
        },
        secondWeight: isEspressoBrew
          ? undefined
          : ({ actual }) => this.setActualSmartSecondInformation(actual),
        silent: () =>
          this.noteSilence(
            'scale',
            scale.device_name,
            scale.getScaleType() === ScaleType.FUTULA,
          ),
      });
    }
  }

  /**
   * Shows a hint when the device sends nothing within DEVICE_SILENCE_MS. The
   * first value, a disconnect, a new attach and leaving the page end the watch.
   */
  private startSilenceWatch(
    _device: SilentDevice,
    _deviceName: string,
    _sendsOnlyOnChange: boolean,
  ) {
    this.endSilenceWatch(_device);
    this.silenceTimers[_device] = setTimeout(() => {
      this.silenceTimers[_device] = undefined;
      this.noteSilence(_device, _deviceName, _sendsOnlyOnChange);
    }, DEVICE_SILENCE_MS);
  }

  private noteSilence(
    _device: SilentDevice,
    _deviceName: string,
    _sendsOnlyOnChange: boolean,
  ): void {
    const hint = deviceSilenceHint({
      device: _device,
      sendsOnlyOnChange: _sendsOnlyOnChange,
      timerRunning: this.brewRuns(),
    });
    if (hint === null) {
      return;
    }
    this.uiLog.warn(
      `Device silence - ${_device} "${_deviceName}" sent no value within ${DEVICE_SILENCE_MS} ms on ${this.platform.platforms().join(',')}`,
    );
    this.silenceHints[_device].set(hint);
    // Said once; the first value removes the hint without a word.
    this.announcer.announce(
      this.translate.instant(hint),
      'polite',
      `device-silence-${_device}`,
    );
  }

  private endSilenceWatch(_device: SilentDevice) {
    clearTimeout(this.silenceTimers[_device]);
    this.silenceTimers[_device] = undefined;
    if (this.silenceHints[_device]() !== null) {
      this.silenceHints[_device].set(null);
    }
  }

  /**
   * Says the weight the scale shows, before and during the brew. The graph value
   * is filtered and can freeze, and a start from the scale button skips timerStarted.
   */
  public attachToTextToSpeechChange() {
    this.deattachToTextToSpeedChange();
    if (
      !this.scaleLink.connected() ||
      !spokenBrewValues(this.settings).weight
    ) {
      return;
    }
    this.textToSpeechWeightInterval = setInterval(() => {
      const timer = this.brewComponent.timer;
      // A paused brew is silent.
      if (
        !this.scaleLink.connected() ||
        (timer?.timer?.hasStarted === true && timer.isTimerRunning() !== true)
      ) {
        return;
      }
      this.textToSpeech.speak(
        spokenWeight(
          this.scaleLink.weight(),
          spokenWeightDecimals(this.settings.text_to_speech_whole_grams),
          this.settings.language,
        ),
      );
    }, this.settings.text_to_speech_interval_rate);
  }

  public attachToPressureChange() {
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    if (pressureDevice) {
      this.pressureThresholdWasHit = false;
      this.deattachToPressureChange();

      const isEspressoBrew: boolean =
        this.data.getPreparation().style_type ===
        PREPARATION_STYLE_TYPE.ESPRESSO;
      if (!isEspressoBrew) {
        return;
      }

      this.pressureDeviceSubscription = pressureDevice.pressureChange.subscribe(
        (_val) => {
          this.endSilenceWatch('pressure');
          const actual: number = _val.actual;
          //Reset to 0, as a temporary fix to exclude the "451" bar
          if (actual > 15) {
            _val.actual = 0;
          }
          if (this.brewComponent.timer?.isTimerRunning()) {
            this.__setPressureFlow(_val);
          } else {
            if (
              this.pressureThresholdWasHit === false &&
              this.settings.pressure_threshold_active &&
              _val.actual >= this.settings.pressure_threshold_bar
            ) {
              this.pressureThresholdWasHit = true;
              void this.tareAtStart();
              void this.autoStart('AUTO_START_PRESSURE');

              //User can press both, so deattach to scale listening, because pressure will hit before then first drops normaly.
              this.deattachToScaleListening();
            }
          }
        },
      );
      this.startSilenceWatch('pressure', pressureDevice.device_name, false);
    }
  }

  public attachToTemperatureChange() {
    const temperatureDevice: TemperatureDevice =
      this.bleManager.getTemperatureDevice();
    if (temperatureDevice) {
      this.temperatureThresholdWasHit = false;
      this.deattachToTemperatureChange();

      this.temperatureDeviceSubscription =
        temperatureDevice.temperatureChange.subscribe((_val) => {
          if (this.brewComponent.timer?.isTimerRunning()) {
            this.__setTemperatureFlow(_val);
          } else {
            if (
              this.temperatureThresholdWasHit === false &&
              this.settings.temperature_threshold_active &&
              _val.actual >= this.settings.temperature_threshold_temp
            ) {
              this.temperatureThresholdWasHit = true;
              void this.startOnTemperature();
            }
          }
        });
    }
  }

  private async startOnTemperature(): Promise<void> {
    if (await this.tareAtStart()) {
      await this.autoStart('AUTO_START_TEMPERATURE');
    }
  }

  /**
   * "Tare when the timer starts" for a start that no tap gives time for; a tap
   * waits for the scale (timerStartPressed). Resolves whether the brew is still
   * there once the scale has had its time for the command.
   */
  private tareAtStart(): Promise<boolean> {
    return this.canTareAtStart() && this.scaleLink.weight() !== 0
      ? this.scaleLink.tare()
      : Promise.resolve(true);
  }

  /** The setting is on, and there is a scale that can. */
  private canTareAtStart(): boolean {
    return (
      this.settings.bluetooth_scale_tare_on_start_timer === true &&
      this.scaleLink.canTare()
    );
  }

  /**
   * Starts the brew from a reading of a device. The reading arrives in a
   * device callback, so the form is marked to be checked once the start is done.
   */
  private async autoStart(
    _event:
      'AUTO_LISTEN_SCALE' | 'AUTO_START_PRESSURE' | 'AUTO_START_TEMPERATURE',
  ): Promise<void> {
    try {
      await this.brewComponent.timerStartPressed(_event);
    } catch (error) {
      this.uiLog.error('Brew - Automatic start failed', error);
    } finally {
      this.changeDetectorRef.markForCheck();
    }
  }

  /** What the brew takes over of a reading; an empty scale then smooths anew. */
  private mutateWeightAndSeeAnomalys(
    _scaleChange: ScaleReading,
    _styleType: PREPARATION_STYLE_TYPE,
  ): ScaleReading {
    const { reading, effect } = filterWeight(
      _scaleChange,
      this.recorder.accepted,
      {
        style: _styleType,
        scaleType: this.scaleLink.type(),
        maxRise: this.baristamode ? MAX_RISE_BARISTA : MAX_RISE,
        settled: this.scaleHasSettled(),
      },
    );
    this.scaleLink.apply(effect);
    return reading;
  }

  private scaleHasSettled(): boolean {
    return scaleHasSettled(this.baristamode, this.brewComponent.getTime());
  }

  /** Whether the shot has to end at this weight; what that follows from is kept with the brew. */
  private calculateBrewByWeight(
    _currentWeightValue: number,
    _residualLagTime: number,
    _targetWeight: number,
    _brewByWeightActive: boolean,
  ): boolean {
    const { accepted, now, readingsPerSecond } = this.recorder;
    if (!this.scaleHasSettled() || accepted.length === 0) {
      return false;
    }
    const grams: number = this.ignoreScaleWeight
      ? accepted[accepted.length - 1].weight
      : _currentWeightValue;
    const { hit, sample } = predictStop(
      { weight: this.uiHelper.toFixedIfNecessary(grams, 1), unixTime: now },
      accepted,
      readingsPerSecond,
      {
        grams: _targetWeight,
        lag: _residualLagTime,
        ahead: _brewByWeightActive,
      },
    );
    this.recorder.prediction(sample, this.scaleLink.type());
    return hit;
  }

  private triggerStopShotOnXenia(_actualScaleWeight) {
    const prepDeviceCall: XeniaDevice = this.brewComponent
      .brewBrewingPreparationDeviceEl.preparationDevice as XeniaDevice;
    if (
      this.data.preparationDeviceBrew.params.scriptAtWeightReachedId > 0 &&
      // A script would start a machine that stands since its stop.
      !this.toldToStopBefore
    ) {
      this.uiLog.log(
        `Xenia Script - Weight Reached: ${_actualScaleWeight} - Trigger custom script`,
      );
      prepDeviceCall
        .startScript(
          this.data.preparationDeviceBrew.params.scriptAtWeightReachedId,
        )
        .catch((_msg) => {
          this.stoppedAt = 0;
          this.uiToast.showInfoToast(
            'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
          );
          this.uiLog.log('We could not start script at weight: ' + _msg);
        });
      this.writeExecutionTimeToNotes(
        'Weight reached script',
        this.data.preparationDeviceBrew.params.scriptAtWeightReachedId,
        this.getScriptName(
          this.data.preparationDeviceBrew.params.scriptAtWeightReachedId,
        ),
      );
    } else {
      this.uiLog.log(`Xenia Script - Weight Reached - Trigger stop script`);
      prepDeviceCall.stopScript().catch((_msg) => {
        this.stoppedAt = 0;
        this.uiToast.showInfoToast(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_STOP_FAILED',
        );
        this.uiLog.log('We could not stop script at weight: ' + _msg);
      });
      this.writeExecutionTimeToNotes(
        'Stop script (Weight reached)',
        0,
        this.translate.instant(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_STOP',
        ),
      );
    }

    // This will be just called once, we stopped the shot and now we check if we directly shall stop or not
    if (
      this.settings.bluetooth_scale_espresso_stop_on_no_weight_change === false
    ) {
      this.stopFetchingAndSettingDataFromXenia();
      this.brewComponent.timer?.pauseTimer('xenia');
    } else {
      // We weight for the normal "setFlow" to stop the detection of the graph, there then aswell is the stop fetch of the xenia triggered.
    }
  }

  /**
   * A barista shot is the first program its machine names, and with that it has
   * the weight and the lag that stop it. Another one that somebody begins in the
   * same recording changes nothing of it.
   */
  private nameShot(machine: BrewMachine): void {
    const program = machine.runningShot?.()?.program;
    if (this.shotProgram || !program) {
      return;
    }
    this.shotProgram = program;
    this.shotTarget = targetOf(machine);
    const { number } = sanremoProgramNamed(program);
    document.getElementById('statusPhase' + number)?.classList.add('active');
  }

  /** Works out with a weight whether the shot has to end, and stops the machine once. */
  private followWeight(grams: number): void {
    const target = this.shotTarget;
    if (!target || !this.stillStops(target)) {
      return;
    }
    const thresholdHit = this.calculateBrewByWeight(
      grams,
      target.lag,
      target.grams,
      target.ahead,
    );
    if (thresholdHit && this.stopIsDue(target)) {
      this.machineStopScriptWasTriggered = true;
      this.stoppedAt = target.grams;
      if (target.machine === PreparationDeviceType.XENIA) {
        this.triggerStopShotOnXenia(grams);
      } else if (target.machine === PreparationDeviceType.MOVE2) {
        this.triggerStopShotOnMove2(grams);
      } else {
        this.stopAtWeight(grams);
      }
    }
  }

  /**
   * In the form the stop can be taken back while the shot runs, or a method with
   * another machine chosen. Another weight, which may be typed only in part by
   * now, counts for the next shot.
   */
  private stillStops({ machine }: ShotTarget): boolean {
    return this.baristamode
      ? this.machineOfBrew() !== undefined
      : this.targetAsSet()?.machine === machine;
  }

  /**
   * The weight stops a shot once. "Resume" starts no machine, so one that was told
   * to stop stands after it. A machine that reports its shots is stopped again only
   * while it shows one: the same, as it has not taken the stop, or one that
   * somebody has started since. Of the others nobody knows. After "Done" the
   * weight stops them all the same, but none of them twice at the same one.
   */
  private stopIsDue({ grams }: ShotTarget): boolean {
    if (this.machineStopScriptWasTriggered) {
      return false;
    }
    if (!this.toldToStopBefore) {
      return true;
    }
    const machine = this.machineOfBrew();
    return machine?.runningShot
      ? !this.stopUnderWay && machine.runningShot() !== undefined
      : grams > this.stoppedAt;
  }

  /** No machine was told to stop in the brew that begins. */
  private forgetStops(): void {
    this.machineStopScriptWasTriggered = false;
    this.toldToStopBefore = false;
    this.stoppedAt = 0;
  }

  private stopAtWeight(grams: number): void {
    this.uiLog.log(`Stop of the machine at ${grams} g`);
    this.stopMachine('weightReached');
    // Else the brew goes on until the coffee is dry.
    if (
      this.settings.bluetooth_scale_espresso_stop_on_no_weight_change === false
    ) {
      this.leaveMachine();
      this.brewComponent.timer?.pauseTimer('sanremo_you');
    }
  }

  /** The webhook has nothing to stop then. */
  private machineEndsShot(): boolean {
    return !!this.brewComponent?.brewBrewingPreparationDeviceEl?.machineEndsShot();
  }

  /** The bar takes its main button from the same machine and rule. */
  private whoStartsShot(): ShotStart {
    return shotStart(
      this.brewComponent?.brewBrewingPreparationDeviceEl?.brewMachine(),
    );
  }

  /** A tap leaves the start to the machine; a device that starts the timer does not. */
  private isLeftToMachine(_event: unknown): boolean {
    return (
      _event === undefined &&
      !this.baristamode &&
      this.whoStartsShot() === 'machine'
    );
  }

  /** The brew runs: from the start on, or once the wait for the machine is over. */
  private brewBegins(): void {
    this.rearmFirstDrip();
    if (spokenBrewValues(this.settings).startAndEnd) {
      this.textToSpeech.speakInFull(
        this.translate.instant('TEXT_TO_SPEECH.BREW_STARTED'),
      );
    }
  }

  private triggerStopShotOnMove2(_actualScaleWeight) {
    const prepDeviceCall: Move2Device = this.brewComponent
      .brewBrewingPreparationDeviceEl.preparationDevice as Move2Device;

    this.uiLog.log(`MOVE2 Stop: ${_actualScaleWeight}`);
    prepDeviceCall.stopShot().then(
      () =>
        this.uiToast.showInfoToast('PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED'),
      () => this.reportMove2StopFailed(),
    );

    if (
      this.settings.bluetooth_scale_espresso_stop_on_no_weight_change === false
    ) {
      this.stopFetchingDataFromMove2();
      this.brewComponent.timer?.pauseTimer('shot_ended');
    } else {
      // We wait for the normal "hasEspressoShotEnded" to stop the graph and fetching
    }
  }

  private reportMove2StopFailed() {
    this.stoppedAt = 0;
    this.uiLog.error('MOVE2 - stop command could not be written');
    this.uiToast.showInfoToast('PREPARATION_DEVICE.SHOT_STOP_FAILED');
  }

  public attachToScaleWeightChange() {
    const scale: BluetoothScale = this.bleManager.getScale();
    const preparationStyleType = this.data.getPreparation().style_type;
    if (scale) {
      this.deattachToWeightChange();

      if (this.shotTarget === undefined) {
        // A machine that was not there yet when the brew began.
        this.holdTarget();
      }

      const isEspressoBrew: boolean =
        this.data.getPreparation().style_type ===
        PREPARATION_STYLE_TYPE.ESPRESSO;

      const takeWeight = (_valChange: ScaleReading) => {
        let _val;
        if (this.ignoreScaleWeight === false) {
          _val = this.mutateWeightAndSeeAnomalys(
            _valChange,
            preparationStyleType,
          );
        } else {
          _val = _valChange;
        }
        if (this.brewRuns()) {
          this.followWeight(_val.actual);
        }

        // Generic brew-by-weight webhook, armed at the start of a new brew
        // (webhookTarget). webhookFired is separate from
        // machineStopScriptWasTriggered so scale reconnect cannot re-arm it.
        // Predictive mode: uses calculateBrewByWeight with learnedLagTime,
        // pushing brewbyweight frames for post-brew lag learning.
        // Direct mode: simple actual >= target.
        // A machine that ends the shot may connect after the start, so it is
        // asked for with every weight.
        if (
          this.webhookTargetWeight > 0 &&
          this.webhookFired === false &&
          this.brewComponent.timer?.isTimerRunning() &&
          !this.machineEndsShot()
        ) {
          const cfg = this.settings.brew_by_weight_webhook;
          let webhookThresholdHit: boolean;

          if (cfg.predictiveMode) {
            webhookThresholdHit = this.calculateBrewByWeight(
              _val.actual,
              webhookLag(cfg),
              this.webhookTargetWeight,
              true,
            );
          } else {
            webhookThresholdHit = _val.actual >= this.webhookTargetWeight;
          }

          if (webhookThresholdHit) {
            this.webhookFired = true;
            triggerBrewByWeightWebhook(cfg, this.uiLog);
          }
        }

        if (this.ignoreScaleWeight === false) {
          this.__setFlowProfile(_val);
        } else {
          const held = this.recorder.heldWeight(_val);
          if (held) {
            this.__setFlowProfile(held);
          }
        }
      };

      this.endScaleRecording = this.scaleLink.read({
        weight: takeWeight,
        secondWeight: isEspressoBrew
          ? undefined
          : (reading) => this.takeSecondWeight(reading),
      });
    }
  }

  private takeSecondWeight(_reading: ScaleReading): void {
    if (this.ignoreScaleWeight === false) {
      this.__setFlowSecondProfile(_reading);
    } else {
      const held = this.recorder.heldSecondWeight(_reading);
      if (held) {
        this.__setFlowSecondProfile(held);
      }
    }
  }

  public destroy() {
    this.left = true;
    this.scaleSubscription?.unsubscribe();
    if (this.bluetoothSubscription) {
      this.bluetoothSubscription.unsubscribe();
      this.bluetoothSubscription = undefined;
    }

    this.deattachToWeightChange();
    this.deattachToFlowChange();
    this.deattachToTextToSpeedChange();
    this.deattachToPressureChange();
    this.deattachToTemperatureChange();
    this.scaleLink.dispose();
    this.stopReadingMachine();

    if (this.settings?.text_to_speech_active) {
      this.textToSpeech.end();
    }

    // Without a brew the sensor saves its battery (PRS and Bookoo).
    void this.stopPressureSensor(this.bleManager.getPressureDevice());

    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.MOVE2
    ) {
      try {
        const prepDeviceCall: Move2Device = this.brewComponent
          .brewBrewingPreparationDeviceEl.preparationDevice as Move2Device;
        prepDeviceCall.destroy();
      } catch (ex) {}
    }
  }

  public ngOnDestroy() {
    // We don't deattach the timer subscription in the deattach toscale events, else we couldn't start anymore.
    this.destroy();
    this.graphSizes?.disconnect();
    this.renderer?.destroy();
    this.renderer = null;
    this.closeMaximized();
  }

  /**
   * Loads the stored graph of the brew being edited. A file that cannot be
   * read is reported; it stays as it is, because an empty profile is not saved.
   */
  public async readFlowProfile(): Promise<void> {
    const flow = await this.flowReader.read(
      'brews/' + this.data.config.uuid + '_flow_profile.json',
    );
    if (flow) {
      this.loadGraph(flow);
    } else {
      void this.uiToast.showInfoToast('BREW_GRAPH_NOT_READ');
    }
  }

  private __setPressureFlow(
    _pressure: SensorReading,
    leads = !this.smartScaleConnected(),
  ) {
    const pressure = this.recorder.pressure(_pressure, leads);
    this.notePressure(pressure);
    // The end by pressure counts only without a scale, which is the master otherwise.
    if (
      !this.smartScaleConnected() &&
      this.hasEspressoShotEndedWithPressure()
    ) {
      this.endShot();
    }
    this.setActualPressureInformation(pressure);
  }

  /** From now on the pressure has to rise before its fall ends the brew. */
  private awaitPressureRise(afterPause: boolean): void {
    this.pressureHasRisen = false;
    this.pressurePaused = afterPause;
  }

  private notePressure(bar: number): void {
    this.pressureHasRisen ||= pressureRises(bar, {
      afterPause: this.pressurePaused,
      thresholdBar: this.settings?.pressure_threshold_stop_shot_bar,
    });
  }

  private __setTemperatureFlow(_temperature: SensorReading) {
    this.setActualTemperatureInformation(
      this.recorder.temperature(_temperature, !this.smartScaleConnected()),
    );
  }

  private __setFlowProfile(_scaleChange: Partial<ScaleReading>) {
    const prep = this.brewComponent.choosenPreparation;
    const { weight, isAmount } = this.recorder.weight(_scaleChange, {
      style: prep.style_type,
      scaleType: this.scaleLink.type(),
    });
    if (isAmount) {
      this.__setScaleWeight(weight);
    }

    if (
      !this.awaitsShot() &&
      firstDripReached({
        style: prep.style_type,
        weight,
        threshold: this.settings.bluetooth_scale_first_drip_threshold,
        seconds: this.brewComponent.getTime(),
        firstDripSec: this.data.coffee_first_drip_time,
        fieldShown: () =>
          this.uiBrewHelper.fieldVisible(
            this.settings.manage_parameters.coffee_first_drip_time,
            prep.manage_parameters.coffee_first_drip_time,
            prep.use_custom_parameters,
          ),
        baristamode: this.baristamode,
      })
    ) {
      this.brewComponent.firstDripDetected();
      this.changeDetectorRef.markForCheck();
    }

    if (this.hasEspressoShotEnded()) {
      let isMeticulous = false;

      if (
        this.brewComponent.brewBrewingPreparationDeviceEl.preparationDeviceConnected() &&
        this.brewComponent.brewBrewingPreparationDeviceEl.getPreparationDeviceType() ===
          PreparationDeviceType.METICULOUS
      ) {
        isMeticulous = true;
      }

      // Meticulous is stopped by status, not by Beanconqueror logic
      if (!isMeticulous) {
        this.endShot();
      }
    }

    if (!this.recording) {
      // The brew stopped with this weight, before it was recorded.
      this.takeLastAmount();
    }
  }

  private __setFlowSecondProfile(_scaleChange: Partial<ScaleReading>) {
    this.__setScaleSecondWeight(this.recorder.secondWeight(_scaleChange));
  }

  private __setScaleWeight(_weight: number) {
    this.takeAmount(
      weighedAmount(this.data.getPreparation().style_type),
      _weight,
    );
    this.brewComponent.checkChanges();
  }

  /** The scale is gone or the brew stopped, so the running second will not end. */
  private takeLastAmount(): void {
    const amount = this.recorder.lastAmount();
    if (amount !== undefined) {
      this.__setScaleWeight(amount);
    }
  }

  private __setScaleSecondWeight(_weight: number) {
    const amount = amountOnSecondCell(this.data.getPreparation().style_type);
    if (amount) {
      this.takeAmount(amount, _weight);
    }
  }

  /**
   * An empty scale leaves the amount as it was, and so does the cup in the wait
   * for the machine: until then the brew still has the amounts of the last one.
   */
  private takeAmount(_amount: WeighedAmount, _weight: number): void {
    if (_weight > 0 && !this.awaitsShot()) {
      this.brewComponent.takeWeighed(
        _amount,
        this.uiHelper.toFixedIfNecessary(_weight, 1),
      );
    }
  }

  public async preparationChanged() {
    if (
      this.data.getPreparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO
    ) {
      await this.__connectPressureDevice(false);
    } else {
      // A filter brew neither starts from nor records the pressure.
      this.deattachToPressureChange();
      void this.stopPressureSensor(this.bleManager.getPressureDevice());
    }
    // The pressure series is drawn for espresso only.
    if (this.brewComponent?.timer?.isTimerRunning() !== true) {
      this.redrawGraph();
    }
    this.setUIParams();
  }

  /**
   * The weight or the pressure says that the shot is over. The machine is read
   * no more, as its reports would go on into the finished brew.
   */
  private endShot(): void {
    this.stopReadingMachine();
    this.brewComponent.timer?.pauseTimer('shot_ended');
    this.changeDetectorRef.markForCheck();
  }

  private hasEspressoShotEnded(): boolean {
    // Minimum 50 scale values which means atleast 5 seconds
    // Ignored, the weight stands still although the coffee flows on.
    if (
      this.awaitsShot() ||
      this.ignoreScaleWeight ||
      this.data.getPreparation().style_type !== PREPARATION_STYLE_TYPE.ESPRESSO
    ) {
      return false;
    }

    // Do not end the shot if the machine is still actively extracting in Barista Mode
    const machine = this.baristamode ? this.machineOfBrew() : undefined;
    if (machine?.runningShot?.()) {
      return false;
    }

    return hasShotEndedByWeight(
      this.flow_profile_raw.weight,
      this.flow_profile_raw.realtimeFlow,
      {
        stopOnSteadyWeight:
          this.settings.bluetooth_scale_espresso_stop_on_no_weight_change,
        minFlow:
          this.settings
            .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
        brewTime: this.data.brew_time,
        minimumWeight: shotEndMinimumWeight(
          this.data.grind_weight,
          this.baristamode,
          this.baristaModeTargetWeight,
        ),
        // A machine that stopped ends the shot below the minimum weight.
        endsBelowMinimumWeight: () => machine !== undefined,
      },
    );
  }

  private hasEspressoShotEndedWithPressure(): boolean {
    // Minimum 50 scale values which means atleast 5 seconds
    if (
      this.awaitsShot() ||
      this.data.getPreparation().style_type !== PREPARATION_STYLE_TYPE.ESPRESSO
    ) {
      return false;
    }

    return hasShotEndedByPressure(this.flow_profile_raw.pressureFlow, {
      active: this.settings.pressure_threshold_stop_shot_active,
      thresholdBar: this.settings.pressure_threshold_stop_shot_bar,
      brewTime: this.data.brew_time,
      hasRisen: this.pressureHasRisen,
    });
  }

  /** Back in its own container the graph has the form's width and height. */
  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  public onOrientationChange() {
    if (this.baristamode === false) {
      this.resize(this.canvaContainer.nativeElement.offsetWidth, GRAPH_HEIGHT);
    }
  }

  public ignoreWeightClicked() {
    this.ignoreScaleWeight = true;
  }

  public unignoreWeightClicked() {
    this.ignoreScaleWeight = false;
  }

  private getScriptName(_index: number) {
    try {
      if (_index <= 2) {
        return this.translate.instant(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_' + _index,
        );
      } else {
        const prepDeviceCall: XeniaDevice = this.brewComponent
          .brewBrewingPreparationDeviceEl.preparationDevice as XeniaDevice;
        for (const script of prepDeviceCall?.scriptList) {
          if (script.INDEX === _index) {
            return script.TITLE;
          }
        }
      }
    } catch (ex) {
      return 'Script not found';
    }
  }

  private writeExecutionTimeToNotes(
    _message: string,
    _scriptId: number,
    _scriptName: string,
  ) {
    let timestamp: string = this.data.brew_time + '';
    if (this.settings.brew_milliseconds) {
      timestamp = timestamp + '.' + this.data.brew_time_milliseconds;
    }
    const scriptInformation =
      timestamp +
      ': ' +
      _message +
      ' - ' +
      _scriptName +
      ' (' +
      _scriptId +
      ')';

    if (this.data.note !== '') {
      this.data.note = this.data.note + '\r\n' + scriptInformation;
    } else {
      this.data.note = scriptInformation;
    }
  }

  public async chooseGraphToSetAsReference() {
    const modal = await this.modalController.create({
      component: BrewChooseGraphReferenceComponent,
      id: BrewChooseGraphReferenceComponent.COMPONENT_ID,
      componentProps: {
        brew: this.data,
      },
    });

    await modal.present();
    const rData = await modal.onWillDismiss();
    if (rData?.data?.brew || rData?.data?.graph) {
      let flowProfileRtr: string;
      // Set the new reference flow profile
      const refGraph: ReferenceGraph = new ReferenceGraph();

      if (rData?.data?.brew) {
        refGraph.type = REFERENCE_GRAPH_TYPE.BREW;
        refGraph.uuid = rData?.data?.brew.config.uuid;
        flowProfileRtr = rData?.data?.brew.flow_profile;
      } else {
        refGraph.uuid = rData?.data?.graph.config.uuid;
        refGraph.type = REFERENCE_GRAPH_TYPE.GRAPH;
        flowProfileRtr = rData?.data?.graph.flow_profile;
      }
      if (!(await this.loadReference(flowProfileRtr))) {
        return;
      }
      this.data.reference_flow_profile = refGraph;
      this.redrawGraph();
    } else if (rData?.data?.reset) {
      // Reset the reference flow profile
      this.data.reference_flow_profile = new ReferenceGraph();
      this.reference_profile_raw = new BrewFlow();
      this.redrawGraph();
    }
  }

  public setFirstDripFromMachine() {
    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.XENIA &&
      this.data.preparationDeviceBrew.params.scriptAtFirstDripId > 0
    ) {
      if (
        this.isFirstXeniaScriptSet() &&
        // Once it was told to stop, a script would start it again.
        !this.machineStopScriptWasTriggered &&
        !this.toldToStopBefore
      ) {
        this.uiLog.log(
          `Xenia Script - Script at first drip -  Trigger custom script`,
        );
        const prepDeviceCall: XeniaDevice = this.brewComponent
          .brewBrewingPreparationDeviceEl.preparationDevice as XeniaDevice;
        prepDeviceCall
          .startScript(
            this.data.preparationDeviceBrew.params.scriptAtFirstDripId,
          )
          .catch((_msg) => {
            this.uiToast.showInfoToast(
              'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
            );
            this.uiLog.log('We could not start script at first drip: ' + _msg);
          });
        this.writeExecutionTimeToNotes(
          'First drip script',
          this.data.preparationDeviceBrew.params.scriptAtFirstDripId,
          this.getScriptName(
            this.data.preparationDeviceBrew.params.scriptAtFirstDripId,
          ),
        );
      }
    }
  }

  public isFirstXeniaScriptSet() {
    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.XENIA
    ) {
      if (this.data.preparationDeviceBrew.params.scriptStartId > 0) {
        return true;
      }
    }
    return false;
  }

  /** The page of the barista mode shows the shot as it is stored. */
  public setLastShotInformation(shot: LastShot): void {
    const { program, grams, gramsPerSecond, seconds, millilitres } = shot;
    this.uiLog.log(
      `Setting last shot information: shotWeight=${grams}, avgFlow=${gramsPerSecond}, brewtime=${seconds}`,
    );
    try {
      this.smartScaleWeightPerSecondBaristaEl.nativeElement.innerText =
        grams + 'g';
      this.smartScaleAvgFlowPerSecondBaristaEl.nativeElement.innerText =
        gramsPerSecond + ' g/s';
      this.timerBaristaEl.nativeElement.innerText = seconds + 's';
      this.lastShotEl.nativeElement.innerText = this.translate.instant(
        sanremoShotKey(program),
      );
      this.shotVolumeEl.nativeElement.innerText = millilitres + 'ml';

      for (let i = 1; i < 5; i++) {
        document.getElementById('statusPhase' + i).classList.remove('active');
      }
    } catch (ex) {}
  }

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
}
