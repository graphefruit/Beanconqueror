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

import { BrewEnd } from '../../../brew-session/brew-end';
import { BrewSources } from '../../../brew-session/brew-sources';
import { FlowRecorder } from '../../../brew-session/flow-recorder';
import type {
  BrewMachine,
  MachineFrame,
  MachineListener,
} from '../../../brew-session/machines/brew-machine';
import { MeticulousBrewMachine } from '../../../brew-session/machines/meticulous';
import { Move2BrewMachine } from '../../../brew-session/machines/move2';
import { SanremoBrewMachine } from '../../../brew-session/machines/sanremo';
import { mayBrewOn } from '../../../brew-session/machines/shot-stop';
import {
  XeniaBrewMachine,
  type XeniaChoice,
} from '../../../brew-session/machines/xenia';
import {
  DEVICE_SILENCE_MS,
  deviceSilenceHint,
  SilentDevice,
} from '../../../brew-session/rules/deviceSilenceHint';
import { firstDripReached } from '../../../brew-session/rules/first-drip';
import {
  ChosenMachine,
  endsItself,
  MACHINE_CAPABILITIES,
} from '../../../brew-session/rules/machine-capabilities';
import {
  machineStopFor,
  type MachineStopCause,
  type StopCause,
} from '../../../brew-session/rules/machine-stop-rules';
import {
  somethingDelivers,
  suppliersInReach,
  type ConnectedForBrew,
  type Suppliers,
} from '../../../brew-session/rules/measure-sources';
import {
  AMOUNT_ON_SECOND_CELL,
  weighedAmount,
  type WeighedAmount,
} from '../../../brew-session/rules/measured-weight';
import type { ScaleReading } from '../../../brew-session/rules/scale-reading';
import type { SensorReading } from '../../../brew-session/rules/sensor-reading';
import {
  countsFromTap,
  isTap,
  scaleButtonStarts,
  ShotStart,
  shotStart,
  startAtMachine,
  startTriggers,
  type StartCause,
  type StartTriggers,
} from '../../../brew-session/rules/start-rules';
import {
  filterWeight,
  MAX_RISE,
  MAX_RISE_BARISTA,
  scaleHasSettled,
} from '../../../brew-session/rules/weight-filter';
import {
  predictStop,
  staysBelow,
  type WeightStopTarget,
} from '../../../brew-session/rules/weight-stop';
import { ScaleLink } from '../../../brew-session/scale-link';
import { SensorLinks, type Sensor } from '../../../brew-session/sensor-links';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import {
  BluetoothScale,
  SCALE_TIMER_COMMAND,
  ScaleType,
  sleep,
} from '../../../classes/devices';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { MeticulousDevice } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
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
import type { IMeticulousParams } from '../../../interfaces/preparationDevices/meticulous/iMeticulousParams';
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
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { beanUuidsOfBrew } from '../../../stores/brews/brew-bean-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { firstDripDetected } from '../../../stores/brews/brew-visibility-rules';
import {
  LiveReading,
  liveViewOnStart,
} from '../../../stores/brews/live-view-rules';
import { sanremoShotKey } from '../../../stores/brews/sanremo-brew-rules';
import {
  followPressure,
  hasShotEndedByPressure,
  hasShotEndedByWeight,
  isOverWithMachine,
  isPressed,
  shotEndMinimumWeight,
  type PressureCourse,
} from '../../../stores/brews/shot-end-rules';
import { wholeSecondPauseStart } from '../../../stores/brews/timer-pause-rules';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  referenceKey,
  referenceOf,
} from '../../../stores/graphs/reference-choice-rules';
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
import { SettingsStore } from '../../../stores/settings/settings.store';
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
import {
  NO_REFERENCE,
  ReferenceChoiceSheetComponent,
} from '../reference-choice/reference-choice-sheet.component';
import { CoveredText } from './covered-text';
import {
  awaitedLiveSeries,
  liveCurves,
  liveSeriesId,
  liveSeriesState,
  liveTileColumns,
  liveViewport,
  seriesToHide,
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
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly storedSettings = inject(SettingsStore).settings;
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
    isSource: () => this.sources().weight === 'scale',
  });
  /** Each ends what it is named after, as far as it listens to the scale. */
  private endScaleRecording: (() => void) | undefined;
  private endScaleView: (() => void) | undefined;
  private endScaleWait: (() => void) | undefined;
  /** Reads the pressure sensor and the thermometer; nothing else in a brew does. */
  private readonly sensorLinks = this.linkSensors();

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

  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;

  private bluetoothSubscription: Subscription | undefined;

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
  /** One array for each recording: a line that comes after its reset is in no other. */
  private machineLines: string[] = [];
  /**
   * What the machine was told in this recording, a line each. The note gets them
   * with the save; until then the brew stays as it was entered.
   */
  public get machineNotes(): readonly string[] {
    return this.machineLines;
  }
  /** Belongs to the recording as well, but is stored nowhere. */
  private readonly brewEnd = new BrewEnd();
  public readonly stoppedBy = this.brewEnd.stoppedBy;
  public reference_profile_raw: BrewFlow = new BrewFlow();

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
  /** What the user has switched on or off in this form, which each new drawing leaves so. */
  private readonly switchedSeries = new Map<SeriesId, boolean>();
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
  /** What machineOfBrew() made last, and for which driver. */
  private usedMachine:
    | { readonly driver: object; readonly machine: BrewMachine | undefined }
    | undefined;
  /** Ends the listening to that machine. */
  private endListening: (() => void) | undefined;
  /** The listening in which that machine was asked whether it brews on, until it answers. */
  private askedIn: (() => void) | undefined;
  /** The message that the shot starts soon, as long as it covers the app. */
  private cover: Promise<void> | undefined;
  /** The user knows that the machine is away; a brew says it once, until its reset. */
  private toldMachineAway = false;
  /** The app has started the shot of the brew at its machine. */
  private startSent = false;
  /** The brew has the name of the profile of its shot. */
  private namedByShot = false;
  /** So that the fall of the pressure ends the brew, and nothing else does. */
  private pressureCourse: PressureCourse = 'toRise';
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
  /** The app waits for the shot, or the cup that was put on the scale by then is not tared yet. */
  private cupWeighsIn = false;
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

  private readonly scaleSilenceHint = signal<string | null>(null);
  public readonly deviceSilenceHints = computed(() =>
    [this.scaleSilenceHint(), this.sensorLinks.silenceHint()].filter(
      (_key) => _key !== null,
    ),
  );

  public textToSpeechWeightInterval: any = undefined;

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
    effect(() => {
      // The one place that tells them: another device or method can change what a
      // device measures, and another choice at the machine whether it starts the brew.
      this.sources();
      this.startTriggers();
      const isMachineKnown = !this.looksForMachine();
      untracked(() => {
        void this.sensorLinks.sourcesChanged();
        if (isMachineKnown) {
          void this.scaleLink.sourcesChanged();
        }
      });
    });
    let drawnMachine: PreparationDeviceType | undefined;
    let wasUnheard = false;
    effect(() => {
      // A machine connects after the graph was drawn, e.g. once another
      // method was chosen or a brew is edited; its tiles, chips and series
      // come with a new drawing, which a running brew must not lose. So do
      // those of a scale that came back silent, with its first weight.
      const machine = this.connectedMachine();
      const unheard = this.scaleLink.unheard();
      if (machine === drawnMachine && unheard === wasUnheard) {
        return;
      }
      drawnMachine = machine;
      wasUnheard = unheard;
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
    this.takeStyle();

    const machine = this.data?.getPreparation()?.connectedPreparationDevice;
    // What is chosen at one that the app follows shows only later, see instance().
    if (MACHINE_CAPABILITIES[machine?.type]?.importOnly !== false) {
      this.prefillWebhookTarget();
    }

    this.graphSizes = new ResizeObserver(([entry]) => {
      this.renderer?.resize(entry.contentRect.width, this.graphHeight);
    });
    this.graphSizes.observe(this.canvaContainer.nativeElement);

    this.listenToDevices();
  }

  /**
   * An empty weight of a new brew shows the default target weight of the
   * webhook before the start; a weight it already has (typed, repeated,
   * last parameters) wins, whichever loads first, and an edited brew keeps
   * its measured one. The webhook stops at the weight held at the start.
   */
  private prefillWebhookTarget(): void {
    const grams = this.webhookTargetAsSet();
    if (!this.isEdit && this.data && grams > 0) {
      this.data.brew_beverage_quantity = grams;
    }
  }

  /** Grams at which the webhook stops the brew as it is set now, 0 where it does not. */
  private webhookTargetAsSet(): number {
    return webhookTarget({
      webhook: this.settings?.brew_by_weight_webhook,
      baristaMode: this.baristamode,
      machineEnds: this.machineEndsShot(),
      quantity: this.data?.brew_beverage_quantity ?? 0,
    });
  }

  /**
   * From the start on, as a device can also come or go while the form waits for
   * its machine or sets the scale back.
   */
  private listenToDevices(): void {
    // For good: also of a scale that comes later, or after another one.
    this.scaleLink.read({
      button: (command) => this.scaleButtonPressed(command),
      tared: () => this.scaleTared(),
    });
    this.bluetoothSubscription = this.bleManager
      .attachOnEvent()
      .subscribe((event) => this.deviceCameOrWent(event));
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
    this.prefillWebhookTarget();
    this.toggleGraphElementsOnBaristaMode();
    this.takeStyle();
    if (this.allDevicesShown || this.scaleLink.connected()) {
      // A stored brew is only recorded anew after a reset, which sets it back.
      if (!this.isEdit && !(await this.setScaleBack())) {
        return;
      }
      this.showScale();
    }
    if (!this.isEdit) {
      this.sensorLinks.open();
    }
    if (somethingDelivers(this.sources())) {
      this.redrawGraph();
    }
  }

  private deviceCameOrWent(event: CoffeeBluetoothServiceEvent): void {
    this.brewSources.follow();
    switch (event) {
      case CoffeeBluetoothServiceEvent.CONNECTED_SCALE:
        this.scaleCame();
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE:
        this.scaleWent();
        break;
      case CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE:
        void this.sensorLinks.connected('pressure');
        this.showDevices(true);
        break;
      case CoffeeBluetoothServiceEvent.CONNECTED_TEMPERATURE:
        void this.sensorLinks.connected('temperature');
        this.showDevices(true);
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE:
        this.sensorLinks.disconnected('pressure');
        this.showDevices(false);
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE:
        this.sensorLinks.disconnected('temperature');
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
    setTimeout(() => this.setUIParams(), 200);
    this.brewComponent?.checkChanges();
  }

  // Known from the first render: the form swaps its header buttons once a
  // device counts as connected, and a swapped button loses the focus.
  // Devices connect in Bluetooth callbacks, so the form and the tiles read
  // signals.
  // The web build has no Bluetooth and shows every device.
  private readonly allDevicesShown = !this.platform.is('capacitor');
  /** One that came back silent into a brew is there again with its first weight. */
  private readonly scaleConnected = computed(
    () =>
      this.allDevicesShown ||
      (this.deviceState.scaleConnected() && !this.scaleLink.unheard()),
  );
  private readonly pressureShown = computed(
    () => this.allDevicesShown || this.deviceState.pressureConnected(),
  );
  private readonly temperatureShown = computed(
    () => this.allDevicesShown || this.deviceState.temperatureConnected(),
  );
  /** Type of the machine, also while it is out of reach of a running brew; undefined without one. */
  private readonly connectedMachine = computed(() => {
    const section = this.machineSection;
    const machine = section?.machine();
    const held = this.brewRunning() && section?.preparationDevice !== undefined;
    return machine?.connected || held ? machine?.type : undefined;
  });
  /** That of the method was not found yet, so nobody knows whether it weighs. */
  private readonly looksForMachine = computed(() => {
    const machine = this.machineSection?.machine();
    return machine?.deviceSet === true && machine.connected === undefined;
  });
  /** The brew's preparation is a plain field; takeStyle() publishes its style. */
  private readonly preparationStyle = signal<
    PREPARATION_STYLE_TYPE | undefined
  >(undefined);
  private readonly brewSources = new BrewSources(() => this.devicesOfBrew());
  /** Which device each value of the brew comes from, from its start to its reset the same. */
  public readonly sources = this.brewSources.current;
  /** Without those that send nothing at the moment. */
  public readonly sourcesInReach = computed(() =>
    suppliersInReach(this.sources()),
  );
  /**
   * What the form and the live view show. A device of the running brew keeps
   * its place while it is away: its values go on once it is back.
   */
  public readonly shownSources = computed<Suppliers>(() =>
    this.brewRunning() ? this.sources() : this.sourcesInReach(),
  );
  /** The brew has its weight from the scale, so it can be ignored and is said. */
  public readonly weighedByScale = computed(
    () => this.sourcesInReach().weight === 'scale',
  );
  /** A scale or the machine delivers the weight; else nothing but a tap takes the first drip. */
  public readonly weightDelivered = computed(
    () => this.sources().clock === 'weight',
  );
  /**
   * What starts the brew now besides a tap. The bar offers the wait for the scale
   * by it, and a sensor starts by it.
   */
  public readonly startTriggers = computed(() =>
    startTriggers({
      machine: this.chosenMachine(),
      barista: this.baristamode,
      espresso: this.preparationStyle() === PREPARATION_STYLE_TYPE.ESPRESSO,
      devices: {
        scale: this.weighedByScale(),
        pressureSensor: this.pressureShown(),
        thermometer: this.temperatureShown(),
      },
      settings: this.storedSettings(),
    }),
  );
  /** The curves of a shot that was imported, which no device delivers. */
  private readonly importedSeries = signal<readonly SeriesId[]>([]);
  /** The series that the graph shows, for its axes and its chips. */
  private readonly shownSeries = computed(
    () =>
      new Set([
        ...awaitedLiveSeries(this.shownSources()),
        ...this.importedSeries(),
      ]),
  );
  /** The width of each value tile, in twelfths. */
  protected readonly tileColumns = computed(() =>
    liveTileColumns(this.shownSources()),
  );
  /** The chips above the graph: its series, the lines of its reference and the recorded custom metrics. */
  public readonly liveChips = computed(() => {
    const compared = this.seriesDefs()
      .filter(({ kind }) => kind === 'reference')
      .map(({ id }) => id);
    return liveCurves(this.seriesState(), {
      ids: new Set([...this.shownSeries(), ...compared]),
      text: this.text,
    });
  });
  public get uiSmartScaleConnected(): boolean {
    return this.scaleConnected();
  }
  public get uiSmartScaleSupportsTaring(): boolean {
    return this.scaleLink.canTare();
  }
  /** The part of the form that connects the machine; what it says of that are signals. */
  private get machineSection() {
    return this.brewComponent?.preparationDeviceSection?.();
  }
  private devicesOfBrew(): ConnectedForBrew {
    const section = this.machineSection;
    return {
      machine: section?.brewMachine()?.type,
      machineAway: section?.machine().connected === false,
      scale: this.allDevicesShown || this.scaleLink.readsConnected(),
      scaleSilent: !this.allDevicesShown && this.scaleLink.unheard(),
      twoWeights: this.scaleLink.twoWeights(),
      pressureSensor: this.pressureShown(),
      thermometer: this.temperatureShown(),
      espresso: this.preparationStyle() === PREPARATION_STYLE_TYPE.ESPRESSO,
      barista: this.baristamode,
    };
  }

  private takeStyle(): void {
    this.preparationStyle.set(this.data?.getPreparation()?.style_type);
  }

  private setUIParams(): void {
    this.takeStyle();
    const shown = this.shownSeries();
    this.renderers().forEach((renderer) => renderer.setAwaited(shown));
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

  public shallFlowProfileBeHidden(): boolean {
    try {
      // Also of one that is away: the buttons above would change under a finger.
      if (somethingDelivers(this.sources())) {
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

  /** A tap on the pressure, where a sensor measures it. */
  public resetPressure() {
    if (this.sources().pressure === 'pressureSensor') {
      this.sensorLinks.zeroPressure();
    }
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
    // A chip can be there before the series are set up, and stands there as switched off.
    const visible = hidden.has(id) || this.seriesDefs().length === 0;
    if (visible) {
      hidden.delete(id);
    } else {
      hidden.add(id);
    }
    this.switchedSeries.set(id, visible);
    this.hiddenSeries.set(hidden);
    // Hides or shows the reference line of the series too.
    this.renderers().forEach((renderer) => renderer.setVisible(id, visible));
  }

  /** Shows a shot imported from a machine in place of what was recorded. */
  public showShot(flow: BrewFlow): void {
    this.loadGraph(flow);
    this.recorder.redraw();
    this.importedSeries.set(this.liveBuffer.seriesIds());
    this.redrawGraph();
  }

  private clearRecording(): void {
    this.recorder.clear();
    this.importedSeries.set([]);
    this.pressureCourse = 'toRise';
  }

  /** In place of what was recorded; a brew that begins in it counts its pressure as well. */
  private loadGraph(flow: BrewFlow): void {
    this.recorder.load(flow);
    this.machineLines = [];
    this.brewEnd.forget();
    this.pressureCourse = 'toRise';
    this.recordedPressures.forEach(({ actual_pressure }) =>
      this.notePressure(actual_pressure),
    );
  }

  /**
   * Draws flow_profile_raw and reference_profile_raw anew, e.g. after a brew
   * was loaded or imported, a reference chosen or a device connected.
   */
  public redrawGraph(): void {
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
    const references = shownReferenceDefs(
      seriesDefsFor(this.referenceBuffer, 'reference', colors, translate),
      live,
    );
    const defs = [...live, ...references];
    const hidden = seriesToHide(
      live,
      graphSettingsFor(this.settings.graph, this.getPreparation().style_type),
      this.switchedSeries,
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
    renderer.setAwaited(this.shownSeries());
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
      machineEnds: this.showsStoredRun
        ? undefined
        : !!this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
          (this.baristamode || this.machineEndsShot()),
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
        this.weightDelivered(),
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

  /** The start button of the scale starts or resumes the brew as the app's does. */
  private startFromScale(): void {
    const timer = this.brewComponent?.timer;
    if (
      !scaleButtonStarts(this.sources()) ||
      timer?.isTimerRunning() !== false
    ) {
      return;
    }
    const start = timer.timer.hasStarted
      ? this.brewComponent.timerResumedPressed('scaleButton')
      : this.brewComponent.timerStartPressed('scaleButton');
    start.catch((error) =>
      this.uiLog.error('Brew - Start from the scale failed', error),
    );
  }

  private brewRuns(): boolean {
    return this.brewComponent.timer?.isTimerRunning() === true;
  }

  /** A button of the scale does what the one of the app does; null where one button starts and stops. */
  private scaleButtonPressed(command: SCALE_TIMER_COMMAND | null): void {
    if (this.sources().weight !== 'scale') {
      return;
    }
    if (command === SCALE_TIMER_COMMAND.RESET) {
      void this.askForReset();
    } else if (this.brewRuns() && command !== SCALE_TIMER_COMMAND.START) {
      this.brewComponent.timer.pauseTimer('scaleButton');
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
    // Neither a stored brew nor one that waits for its machine has weighed
    // anything, and beside a machine that weighs it was not the coffee.
    if (
      this.showsStoredRun ||
      this.awaitsShot() ||
      this.sources().weight !== 'scale'
    ) {
      return;
    }
    this.data[weighedAmount(this.sources().kind)] = 0;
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
    // A machine that weighs the brew itself is still heard.
    this.attachToTextToSpeechChange();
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

  /** The tiles and the live view as before the first weight: what they show is none of now. */
  private forgetShownWeight(): void {
    this.readings.next({ weight: undefined, flow: undefined });
    for (const [tile, text] of [
      [this.smartScaleWeightEl, '? g'],
      [this.smartScaleSecondWeightEl, '? g'],
      [this.smartScaleWeightPerSecondEl, '? g/s'],
      [this.smartScaleWeightSecondPerSecondEl, '? g/s'],
      [this.smartScaleBrewRatio, '(1 / ?)'],
    ] as const) {
      this.formText.write(tile?.nativeElement, text);
    }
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

  /** Once per second; with milliseconds shown the timer ticks every 10 ms. */
  public timerTicked(): void {
    // Also when nobody reads the machine any more and its scale says nothing.
    this.endWithMachine();
    this.moveTimeAxis();
  }

  /** Carries the time axis with the timer while no sample moves it, once per second. */
  private moveTimeAxis(): void {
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
    const hasWeighed = this.sources().weight === 'scale';
    this.scaleLink.releaseRecording();
    this.brewSources.release();
    this.timerTouched = true;
    // At once: the next brew can begin while the devices are still set back.
    const hadData = this.recorder.hasData();
    this.clearRecording();
    this.machineLines = [];
    this.brewEnd.forget();

    this.leaveMachine();

    const devices =
      !!this.bleManager.getScale() ||
      this.deviceState.pressureConnected() ||
      this.deviceState.temperatureConnected();
    if (!devices && !hadData) {
      this.sensorLinks.reset();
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
      await (hasWeighed
        ? this.scaleLink.setBackAfterBrew()
        : this.scaleLink.setBack());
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
   * The barista mode looks for the next shot only once the scale is set back. That gives
   * one the time to end which the app has not told to stop, or not with success: it would
   * count as the next. Of any other the part of the machine knows that it is over.
   */
  private lookForNextShot(): void {
    if (this.baristamode && !this.left) {
      this.listenToMachine();
    }
  }

  /** The scale is shown all the time; a sensor only where it can start the next brew. */
  private async showDevicesAnew(): Promise<void> {
    // 551 - Always attach to flow change, even when reset is triggerd
    this.attachToFlowChange();
    this.attachToTextToSpeechChange();

    this.sensorLinks.reset();

    //Check if we have an reference flow, and when reset, preset it again
    if (this.isEdit && this.data.reference_flow_profile) {
      await this.readReferenceFlowProfile(this.data);
    }

    this.redrawGraph();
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

  public async timerPaused(cause: StopCause) {
    this.brewEnd.stopped(cause);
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
    if (this.bleManager.getScale()) {
      this.stopScaleTimer();
      this.deattachToWeightChange();
      this.deattachToFlowChange();
      // The spoken weight stays attached: it is silent while paused, and a resume
      // from the scale button does not call timerResumed.
    }
    this.sensorLinks.pause();
    // A stopped brew is shown whole.
    this.updateChart();

    this.pauseMachine(cause);
    // Told to stop or not, the machine goes on reporting, and would report its
    // next shot: neither belongs to a brew that is over. The barista mode reads
    // it anew with its reset.
    this.leaveMachine();

    if (!this.platform.is('capacitor')) {
      window.clearInterval(this.graphTimerTest);
    }
  }

  public async timerResumed(cause: StartCause) {
    this.brewEnd.forget();
    this.recorder.closePause();
    this.pressureCourse = 'toRise';
    this.toldToStopBefore ||= this.machineStopScriptWasTriggered;
    this.machineStopScriptWasTriggered = false;
    this.recording = true;
    this.holdTarget();
    // The scale of the recording stays, also when it dropped during the pause.
    this.holdScale();
    if (this.scaleLink.readsConnected()) {
      if (cause !== 'scaleButton') {
        void this.scaleLink.timer(SCALE_TIMER_COMMAND.START);
      }
      this.attachToScaleWeightChange();
      this.attachToFlowChange();
      this.attachToTextToSpeechChange();
    }
    this.sensorLinks.resume();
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
   * Undefined without one, and for one whose shots are only imported.
   */
  private machineOfBrew(): BrewMachine | undefined {
    const section = this.brewComponent?.brewBrewingPreparationDeviceEl;
    if (!section?.preparationDeviceConnected()) {
      return undefined;
    }
    const driver = section.preparationDevice;
    if (this.usedMachine?.driver !== driver) {
      this.usedMachine = { driver, machine: this.machineWith(section) };
    }
    return this.usedMachine.machine;
  }

  /** The only place that knows which part goes with which driver. */
  private machineWith(
    section: BrewBrewingComponent['brewBrewingPreparationDeviceEl'],
  ): BrewMachine | undefined {
    const driver: object = section.preparationDevice;
    switch (section.getPreparationDeviceType()) {
      case PreparationDeviceType.SANREMO_YOU:
        return new SanremoBrewMachine(driver as SanremoYOUDevice, {
          choice: () =>
            this.data.preparationDeviceBrew?.params as ISanremoYOUParams,
          lag: (program) =>
            this.sanremoLag(driver as SanremoYOUDevice, program),
          scaleConnected: () => this.scaleLink.hasWeighed(),
          paddleCounts: !this.baristamode,
          weightPerProgram: this.baristamode,
          notice: (key) => this.machineNotice(key),
        });
      case PreparationDeviceType.METICULOUS:
        return new MeticulousBrewMachine(driver as MeticulousDevice, {
          choice: () =>
            this.data.preparationDeviceBrew?.params as IMeticulousParams,
        });
      case PreparationDeviceType.XENIA:
        return new XeniaBrewMachine(driver as XeniaDevice, {
          choice: () => this.data.preparationDeviceBrew?.params as XeniaChoice,
          nameOfGeneral: (script) =>
            this.translate.instant(
              'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_' + script,
            ) as string,
        });
      case PreparationDeviceType.MOVE2:
        return new Move2BrewMachine(driver as Move2Device, {
          choice: () => this.data.preparationDeviceBrew?.params as Move2Params,
          inReach: () => section.machine().connected === true,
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
    this.uncover();
  }

  /** The shot shows, or nobody waits for it any more. */
  private uncover(): void {
    // A message that is taken away before it has come would stay for ever.
    void this.cover?.then(() => this.uiAlert.hideLoadingSpinner());
    this.cover = undefined;
  }

  /** Hands what the machine reports to the recorder, the clock and the end of the brew. */
  private machineListener(
    machine: BrewMachine,
    resumed: boolean,
  ): MachineListener {
    // With a shot, or from the tap on.
    let begun = resumed;
    let shotToCome = false;
    // The end that a stop from before "Resume" brings about is no news.
    let endIsKnown = resumed && this.stopUnderWay;
    const lines = this.machineLines;
    const lost = () => {
      this.uncover();
      this.tellMachineAway();
      begun ||= countsFromTap({
        barista: this.baristamode,
        waits: this.awaitsShot(),
        toCome: shotToCome,
      });
    };
    return {
      awaitsShot: (key) => {
        shotToCome = true;
        // In a wait for the machine the bar says so.
        if (key && !this.awaitsShot()) {
          this.cover = this.uiAlert.showLoadingSpinner(key);
        }
      },
      startsLate: () => this.beginLate(),
      shotStarted: ({ profile }, key) => {
        endIsKnown = false;
        this.brewEnd.forget();
        // Another one in the same brew goes into its graph without a word.
        if (!begun) {
          begun = true;
          this.shotReported(key, shotToCome);
        }
        this.takeProfile(profile);
      },
      shotEnded: () => {
        if (!endIsKnown || !this.stopUnderWay) {
          this.takeShotEnd();
        }
      },
      frame: (frame) => {
        if (this.baristamode) {
          this.nameShot(machine);
        }
        this.takeMachineFrame(machine, frame);
      },
      unreachable: () => {
        // One that goes on had its machine: no dialog lies over it.
        if (!resumed) {
          this.goOnWithoutMachine(machine.type);
        }
        lost();
      },
      reachable: () => this.leaveToMachine(),
      lost,
      notice: (key) => this.machineNotice(key),
      note: (line, taken) => this.noteOrder(lines, line, taken),
    };
  }

  /** Its first shot names the brew. */
  private takeProfile(profile: string | undefined): void {
    if (profile !== undefined && !this.namedByShot) {
      this.namedByShot = true;
      this.data.pressure_profile = profile;
    }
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

  private shotReported(key: string, wasToCome: boolean): void {
    if (this.baristamode && this.scaleLink.weight() !== 0) {
      //Just tare if the scale is not zero yet.
      void this.scaleLink.tare();
    }
    this.uncover();
    this.machineNotice(key);
    this.takeShotReport(wasToCome);
    this.changeDetectorRef.markForCheck();
  }

  private takeShotEnd(): void {
    if (this.sources().endBy.machine) {
      this.brewEnd.machineEnded();
      this.endWithMachine();
    }
  }

  /** With no more g/s than that the settings call a coffee dry. */
  private get leastFlow(): number {
    return this.settings
      .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow;
  }

  /** The machine has told so, or it was told to stop and nobody hears of its end. */
  private machineIsDone(): boolean {
    return (
      this.brewEnd.machineIsDone ||
      this.machineOfBrew()?.endsUnseen?.() === true
    );
  }

  /**
   * Ends the brew once its machine is done and nothing drips any more. Asked with the
   * end that the machine reports, and from then on with each weight and each tick.
   */
  private endWithMachine(): void {
    const { flow, quietMs } = this.recorder;
    const weighed = this.weighsForBrew();
    const isOver = isOverWithMachine(flow.weight, flow.realtimeFlow, {
      machineIsDone: this.machineIsDone(),
      running: this.brewRuns(),
      weighed,
      quietMs,
      minFlow: this.leastFlow,
      brewTime: this.data.brew_time,
    });
    if (!isOver) {
      return;
    }
    this.endShot(this.brewEnd.machineIsDone ? 'machineEnded' : 'flowEnded');
    if (this.baristamode && !weighed) {
      void this.uiToast.showInfoToast(
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
      );
    }
  }

  /** The scale of the brew is there, and what it says goes into the brew. */
  private weighsForBrew(): boolean {
    const { weight, away } = this.sources();
    return (
      weight === 'scale' && !away.includes('scale') && !this.ignoreScaleWeight
    );
  }

  /** One that came to the brew after its start delivers nothing to it. */
  private takeMachineFrame({ type }: BrewMachine, frame: MachineFrame): void {
    this.brewSources.machineAnswered();
    if (frame.targetTemperature !== undefined) {
      this.data.brew_temperature = frame.targetTemperature;
    }
    const sources = this.sources();
    if (type !== sources.machine) {
      return;
    }
    const { pressure, temperature, water, weight, flow } = frame;
    if (pressure !== undefined && sources.pressure === 'machine') {
      this.__setPressureFlow({ actual: pressure, old: pressure });
    }
    if (temperature !== undefined && sources.temperature === 'machine') {
      this.__setTemperatureFlow({ actual: temperature, old: temperature });
    }
    if (water && sources.water === 'machine') {
      this.recorder.water(water.volume, water.flow);
    }
    if (weight && sources.weight === 'machine') {
      this.takeMachineWeight(weight, flow);
    }
  }

  /** The machine weighs in place of a scale. */
  private takeMachineWeight(
    weight: ScaleReading,
    flow: number | undefined,
  ): void {
    this.__setFlowProfile(weight);
    if (flow !== undefined) {
      this.recorder.overrideFlow(flow);
    }
    this.setActualSmartInformation(weight.actual);
    this.__setScaleWeight(weight.actual);
  }

  /** What the user has to know of the machine, also once the brew is over. */
  private machineNotice(key: string): void {
    void this.uiToast.showInfoToast(key);
  }

  private beginAtMachine(): void {
    this.uiLog.log(`Brew begun, start sent to its machine: ${this.startSent}`);
    // First the listening: YOUmod has to hear before the shot that the app stops it.
    if (!this.baristamode) {
      this.listenToMachine();
    }
    if (this.startSent) {
      this.machineOfBrew()
        .start()
        .catch((error) => this.uiLog.log(`The shot did not start: ${error}`));
    }
  }

  private stopMachine(cause: MachineStopCause): void {
    this.stopUnderWay = true;
    void this.machineOfBrew()
      .stop(cause)
      .then((result) => {
        this.stopUnderWay = false;
        if (mayBrewOn(result)) {
          this.stoppedAt = 0;
        }
        if (mayBrewOn(result) || result === 'notRunning') {
          this.brewEnd.weightStoppedNothing();
        }
        this.uiLog.log(`Stop of the machine, ${cause}: ${result}`);
      });
  }

  /** The brew stopped: so does the machine, unless its shot is over. */
  private pauseMachine(cause: StopCause): void {
    const machine = this.machineOfBrew();
    if (!machine) {
      return;
    }
    const stop = machineStopFor(cause, this.chosenMachine(), {
      weights: this.recorder.accepted,
      heardFor: this.scaleLink.heardFor(),
      minFlow: this.leastFlow,
      hasTarget: this.isStoppedAtWeight(),
      bar: this.recordedPressures.at(-1)?.actual_pressure ?? 0,
    });
    if (stop) {
      this.machineStopScriptWasTriggered = true;
      this.stopMachine(stop);
    }
    if (this.machineStopScriptWasTriggered && this.scaleLink.hasWeighed()) {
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
   * The machine reports its shot, and the brew begins with it. What was timed and
   * weighed in one that somebody has begun by hand stays, and the values of the
   * machine join it.
   */
  private takeShotReport(wasToCome: boolean): void {
    if (!this.isBegunByHand()) {
      this.beginShot(wasToCome);
    }
  }

  /**
   * The brew runs although the app has not started its shot: somebody has started
   * the timer in the wait or at the scale, or a sensor has.
   */
  private isBegunByHand(): boolean {
    return !this.baristamode && !this.awaitsShot() && !this.startSent;
  }

  /**
   * The times of the brew begin, with the report of the machine or by hand in the
   * wait for it. So does its graph after a wait, or where the shot `wasToCome`: one
   * that the app has started may show only once the machine has heated up.
   */
  public beginShot(wasToCome = false): void {
    const { timer, measured } = this.brewComponent;
    const hasWaited = wasToCome || this.awaitsShot();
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
      this.timerStarted('machine');
    }
    timer?.startTimer();
    if (hasWaited) {
      this.dropReadingsOfWait();
    }
    this.updateChart();
  }

  /**
   * The machine gets its start only now, so the brew begins as after a tap at this moment.
   * The graph is cleared only once the scale shows 0 g: the first weights of a new one
   * count whatever they are, and those of a cup would stop the shot.
   */
  private async beginLate(): Promise<void> {
    const listening = this.endListening;
    await this.timerStartPressed('button');
    if (this.endListening === listening) {
      this.clearRecording();
      this.brewComponent.forgetWeighed();
      this.beginShot();
    }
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

  /** Without a connection no report comes, so the brew goes on from the tap. */
  private goOnWithoutMachine(machine: string): void {
    this.toldMachineAway = true;
    this.uiLog.error(
      `Brew-Brewing-Graph - ${machine} - We could not connect to websocket`,
    );
    this.endWait();
    if (this.recording) {
      this.brewSources.machineUnreachable();
      this.tareLateCup();
    }
    void this.uiAlert.showMessage(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT',
      undefined,
      undefined,
      true,
    );
  }

  /**
   * The cup is often put on the scale only after the tap. An espresso takes no weight
   * that jumps up like that, nor any that comes after it: as long as it has taken
   * none, the scale can still be tared.
   */
  private tareLateCup(): void {
    const taken = this.recorder.accepted.at(-1)?.weight ?? 0;
    if (taken <= 0 && this.scaleLink.weight() > 0) {
      void this.tareAtStart();
    }
  }

  /**
   * The machine is out of reach at the tap. That it does not answer then can show only
   * with the coffee in the cup, so what stands beside it measures from the start on.
   */
  private async beginWithoutMachine(): Promise<void> {
    this.brewSources.machineUnreachable();
    if (this.scaleLink.needsSetBack()) {
      // Begun before the message comes: until then it is due for the effect, too.
      const isSetBack = this.scaleLink.sourcesChanged();
      await this.uiAlert.withLoadingSpinner(() => isSetBack);
    }
  }

  /**
   * It was away at the start, but answers. What has measured in its place until now is
   * out of the brew again, unless somebody has begun that by hand.
   */
  private leaveToMachine(): void {
    if (this.isBegunByHand()) {
      return;
    }
    void this.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    this.deattachToWeightChange();
    this.brewSources.machineReachable();
    this.clearRecording();
  }

  /**
   * "Tare when the timer starts": after a tap the brew waits until the scale
   * shows 0 g. Resolves to false when the brew was left meanwhile.
   */
  public async timerStartPressed(cause: StartCause): Promise<boolean> {
    if (this.machineOfBrew()?.isAway?.()) {
      await this.beginWithoutMachine();
    }
    if (!isTap(cause) || !this.canTareAtStart()) {
      return !this.left;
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

  /**
   * To call when the settings put a delay before the start, once that is over. The
   * machine can have gone in it although it was there at the tap. Resolves to false
   * when the brew was left meanwhile.
   */
  public startDelayOver(): Promise<boolean> {
    const hasGone =
      this.sources().weight === 'machine' && this.machineOfBrew()?.isAway?.();
    return hasGone
      ? this.timerStartPressed('button')
      : Promise.resolve(!this.left);
  }

  public async timerStarted(cause: StartCause) {
    if (this.left || this.brewComponent.timer?.isTimerRunning()) {
      //Maybe we got temperature threshold, bar threshold, and weight threshold, it could be three triggers. so we ignore that one
      return;
    }
    this.forgetStops();
    this.recording = true;
    this.holdTarget();
    this.scaleLink.releaseRecording();
    this.holdScale();
    this.holdSources();
    this.timerTouched = true;
    this.namedByShot = false;

    // Reset webhook flag here (not in attachToScaleWeightChange) so a
    // scale reconnect mid-shot cannot re-arm the webhook.
    this.webhookFired = false;
    // Capture target weight now, before brew_beverage_quantity gets
    // overwritten with the live scale reading during the shot.
    this.webhookTargetWeight = this.webhookTargetAsSet();
    const start = startAtMachine(cause, this.whoStartsShot());
    this.startSent = start === 'sent';
    this.awaitsShot.set(start === 'awaited');
    this.cupWeighsIn = this.awaitsShot();
    if (this.awaitsShot()) {
      void this.uiToast.showInfoToast('BREW_BAR.WAITING');
    } else {
      this.brewBegins();
    }
    const scale: BluetoothScale = this.bleManager.getScale();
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

        const sources = this.sources();
        if (sources.pressure === 'pressureSensor') {
          this.__setPressureFlow({ actual: pressure, old: pressure });
        }
        if (sources.temperature === 'thermometer') {
          this.__setTemperatureFlow({ actual: temperature, old: temperature });
        }
        if (sources.weight === 'scale') {
          this.__setFlowProfile({
            actual: weight,
            old: 1,
            smoothed: 1,
            oldSmoothed: 1,
          });
          this.setActualSmartInformation();
        }
      }, 100);
    }

    if (somethingDelivers(this.sources())) {
      // First the live view, then the timer, else it lags hard.
      if (
        liveViewOnStart(this.sources(), {
          maximize: this.settings.bluetooth_scale_maximize_on_start_timer,
          barista: this.baristamode,
          shown: this.brewComponent.maximizeFlowGraphIsShown,
        })
      ) {
        void this.brewComponent.maximizeFlowGraph();
      }

      if (scale) {
        /** We don't need any delay here anymore, because all taring action was already done before, so just trigger the start
         * This will also reduce the issue that the DiFluid reports the Start and we don't attach anymore to changes.
         * **/
        if (cause !== 'scaleButton') {
          void this.scaleLink.timer(SCALE_TIMER_COMMAND.START);
        }
      }

      this.updateChart();

      if (scale) {
        this.attachToScaleWeightChange();
        this.attachToFlowChange();
      }
      this.attachToTextToSpeechChange();
    }
    this.sensorLinks.start(cause);
    if (this.machineOfBrew()) {
      this.beginAtMachine();
    }
  }

  public getAvgFlow(): number {
    return this.recorder.averageFlow();
  }

  public async startListeningToScaleChange($event) {
    const scale: BluetoothScale = this.bleManager.getScale();

    if (scale) {
      this.deattachToScaleListening();
      // It can be stopped before the scale is ready for it.
      let wanted = true;
      this.endScaleWait = () => (wanted = false);
      await this.uiAlert.showLoadingSpinner();

      this.sensorLinks.zeroPressure();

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
      if (!open || !wanted || !sameScale || this.brewRuns()) {
        return;
      }

      this.uiToast.showInfoToast('SMART_SCALE_LISTENING_STARTED');
      this.endScaleWait = this.scaleLink.waitFor(
        // With a machine that was chosen or connected since, a cup must not start it.
        () =>
          this.startTriggers().scaleWeight
            ? this.settings.bluetooth_scale_listening_threshold_start
            : 0,
        () => void this.autoStart('scaleWeight'),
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

  /** A machine that was away at the tap can be back by the start, and measures all of it then. */
  private holdSources(): void {
    if (!this.machineOfBrew()?.isAway?.()) {
      this.brewSources.machineAnswered();
    }
    this.brewSources.hold();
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
    return targetOf(this.machineOfBrew());
  }

  public deattachToWeightChange() {
    this.endScaleRecording?.();
  }

  public deattachToFlowChange() {
    this.endScaleView?.();
    this.scaleSilenceHint.set(null);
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

  public attachToFlowChange() {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale) {
      this.deattachToFlowChange();

      // Before the start another device can take over what it shows.
      this.endScaleView = this.scaleLink.read({
        weight: () => {
          this.scaleSilenceHint.set(null);
          if (this.sources().weight === 'scale') {
            this.setActualSmartInformation();
          }
        },
        secondWeight: ({ actual }) => {
          if (this.sources().secondWeight === 'scale') {
            this.setActualSmartSecondInformation(actual);
          }
        },
        silent: () => this.scaleIsSilent(scale),
      });
    }
  }

  /** The first value, a disconnect, a new attach and leaving the page take the hint back. */
  private scaleIsSilent(scale: BluetoothScale): void {
    // Beside a machine that weighs the brew itself it leaves no gap in it.
    const cameBack =
      this.scaleLink.unheard() && this.sources().weight === 'scale';
    const hint = deviceSilenceHint({
      device: 'scale',
      sendsOnlyOnChange: scale.getScaleType() === ScaleType.FUTULA,
      timerRunning: this.brewRuns(),
      cameBack,
    });
    if (hint !== null) {
      this.scaleSilenceHint.set(hint);
      this.tellSilence('scale', scale.device_name, hint);
    }
    if (cameBack) {
      this.forgetShownWeight();
    }
  }

  /** Said once; the first value removes the hint without a word. */
  private tellSilence(device: SilentDevice, name: string, hint: string): void {
    this.uiLog.warn(
      `Device silence - ${device} "${name}" sent no value within ${DEVICE_SILENCE_MS} ms on ${this.platform.platforms().join(',')}`,
    );
    this.announcer.announce(
      this.translate.instant(hint),
      'polite',
      `device-silence-${device}`,
    );
  }

  /** Says the weight again and again, before the brew and in it, see weightToSay(). */
  public attachToTextToSpeechChange() {
    this.deattachToTextToSpeedChange();
    const somethingWeighs =
      this.scaleLink.connected() || this.sources().weight === 'machine';
    if (!somethingWeighs || !spokenBrewValues(this.settings).weight) {
      return;
    }
    this.textToSpeechWeightInterval = setInterval(() => {
      const grams = this.weightToSay();
      if (grams === undefined) {
        return;
      }
      this.textToSpeech.speak(
        spokenWeight(
          grams,
          spokenWeightDecimals(this.settings.text_to_speech_whole_grams),
          this.settings.language,
        ),
      );
    }, this.settings.text_to_speech_interval_rate);
  }

  /**
   * Before the brew the weight on the scale, as beans are weighed there, also beside a
   * machine that weighs the brew itself; then the one that counts for the brew. Undefined
   * in a pause and while nothing that weighs is in reach.
   */
  private weightToSay(): number | undefined {
    const timer = this.brewComponent.timer;
    if (timer?.timer?.hasStarted !== true) {
      return this.scaleLink.weighs() ? this.scaleLink.weight() : undefined;
    }
    const isWeighed = this.sourcesInReach().weight !== null;
    return isWeighed && timer.isTimerRunning()
      ? this.weightOfBrew()
      : undefined;
  }

  /**
   * Grams that the brew has taken over last, from the scale or from its machine. What the
   * scale shows beside that is refused or ignored. Undefined before the first ones.
   */
  public weightOfBrew(): number | undefined {
    return this.recorder.accepted.at(-1)?.weight;
  }

  /** What the sensors ask of the brew, and what becomes of what they tell. */
  private linkSensors(): SensorLinks {
    return new SensorLinks(
      {
        pressureSensor: this.deviceState.pressureDevice,
        thermometer: this.deviceState.temperatureDevice,
        isSource: (sensor) => this.isSource(sensor),
        running: () => this.brewRuns(),
        waitsForWeight: () => this.scaleLink.waits(),
        startsAt: () => this.sensorsStartAt(),
      },
      {
        pressure: (reading) => this.__setPressureFlow(reading),
        temperature: (reading) => this.__setTemperatureFlow(reading),
        reached: (sensor) =>
          sensor === 'pressure'
            ? this.startOnPressure()
            : void this.startOnTemperature(),
        silent: (hint, name) => this.tellSilence('pressure', name, hint),
        failed: (message, error) => this.uiLog.error(message, error),
      },
    );
  }

  private isSource(sensor: Sensor): boolean {
    const { pressure, temperature } = this.sources();
    return sensor === 'pressure'
      ? pressure === 'pressureSensor'
      : temperature === 'thermometer';
  }

  /**
   * The values from which on a sensor starts the brew: none beside a machine
   * whose shot the app starts, or that reports it.
   */
  private sensorsStartAt(): Partial<Record<Sensor, number>> {
    const { pressure, temperature } = this.startTriggers();
    const { pressure_threshold_bar, temperature_threshold_temp } =
      this.storedSettings();
    return {
      pressure: pressure ? pressure_threshold_bar : undefined,
      temperature: temperature ? temperature_threshold_temp : undefined,
    };
  }

  private startOnPressure(): void {
    void this.tareAtStart();
    void this.autoStart('pressure');
    // The pressure is there before the first drips are.
    this.deattachToScaleListening();
  }

  private async startOnTemperature(): Promise<void> {
    if (await this.tareAtStart()) {
      await this.autoStart('temperature');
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
   * Starts the brew from a reading of a device, if that still may: a machine can
   * have been chosen while the scale was tared. The reading arrives in a device
   * callback, so the form is marked to be checked once the start is done.
   */
  private async autoStart(cause: keyof StartTriggers): Promise<void> {
    if (!this.startTriggers()[cause]) {
      return;
    }
    try {
      await this.brewComponent.timerStartPressed(cause);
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

  /**
   * The clock runs, but the shot does not: the app waits for the report of the machine, or
   * the start still waits for the stop of the shot before.
   */
  private shotIsToCome(): boolean {
    return this.awaitsShot() || this.machineOfBrew()?.startWaits?.() === true;
  }

  /** Works out with a weight whether the shot has to end, and stops the machine once. */
  private followWeight(grams: number): void {
    const target = this.shotTarget;
    if (!target || this.shotIsToCome() || !this.stillStops(target)) {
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
      this.stopAtWeight(grams);
    }
  }

  /**
   * The app stops the shot that runs, or has just run, at a weight. The script that a
   * Xenia can run there instead counts as well.
   */
  private isStoppedAtWeight(): boolean {
    return !!this.shotTarget && this.stillStops(this.shotTarget);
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
    this.brewEnd.weightReached();
    this.stopMachine('weightReached');
    // Else the last drips are recorded, as always in the barista mode: that looks for
    // the next shot after this one, and would take the machine that still runs for it.
    if (
      !this.baristamode &&
      this.settings.bluetooth_scale_espresso_stop_on_no_weight_change === false
    ) {
      this.leaveMachine();
      this.brewComponent.timer?.pauseTimer('weightReached');
    }
  }

  /**
   * The webhook has nothing to stop then, with what is chosen now. While the brew runs,
   * only the weight counts that the app holds for its shot: one that is set meanwhile
   * stops the next one.
   */
  private machineEndsShot(): boolean {
    const endsAsChosen =
      this.brewComponent?.brewBrewingPreparationDeviceEl?.machineEndsShot();
    return (
      !!endsAsChosen &&
      (!this.recording ||
        this.isStoppedAtWeight() ||
        endsItself(this.chosenMachine()))
    );
  }

  public get webhookWasCalled(): boolean {
    return this.webhookFired;
  }

  /** The app holds a weight for the machine of the shot, for its stop or for a script. */
  public get machineHasWeight(): boolean {
    return !!this.shotTarget;
  }

  private chosenMachine(): ChosenMachine | undefined {
    return this.machineSection?.brewMachine();
  }

  /** The bar takes its main button from the same machine and rule. */
  private whoStartsShot(): ShotStart {
    return shotStart(this.chosenMachine());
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

  public attachToScaleWeightChange() {
    const scale: BluetoothScale = this.bleManager.getScale();
    const preparationStyleType = this.data.getPreparation().style_type;
    const { weight, secondWeight } = this.sources();
    if (scale && weight === 'scale') {
      this.deattachToWeightChange();

      if (this.shotTarget === undefined) {
        // A machine that was not there yet when the brew began.
        this.holdTarget();
      }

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

        this.cupWeighsIn =
          this.shotIsToCome() ||
          (this.cupWeighsIn &&
            !staysBelow(this.webhookTargetWeight, this.recorder.accepted));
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
          !this.cupWeighsIn &&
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
          this.__setFlowProfile(_val, _valChange.actual);
        } else {
          const held = this.recorder.heldWeight(_val);
          if (held) {
            this.__setFlowProfile(held, _valChange.actual);
          }
        }
      };

      this.endScaleRecording = this.scaleLink.read({
        weight: takeWeight,
        secondWeight:
          secondWeight === 'scale'
            ? (reading) => this.takeSecondWeight(reading)
            : undefined,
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
    this.bluetoothSubscription?.unsubscribe();

    this.deattachToWeightChange();
    this.deattachToFlowChange();
    this.deattachToTextToSpeedChange();
    this.scaleLink.dispose();
    this.leaveMachine();

    if (this.settings?.text_to_speech_active) {
      this.textToSpeech.end();
    }

    this.sensorLinks.dispose();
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

  private __setPressureFlow(_pressure: SensorReading) {
    const { clock } = this.sources();
    const pressure = this.recorder.pressure(_pressure, clock !== 'weight');
    this.notePressure(pressure);
    if (this.hasEspressoShotEndedWithPressure()) {
      void this.endWithPressure(pressure);
    }
    this.setActualPressureInformation(pressure);
  }

  /**
   * At a high threshold the machine still presses with its last value. Without any
   * pressure the brew ends only once a machine that can tell does not brew on.
   */
  private async endWithPressure(bar: number): Promise<void> {
    if (isPressed(bar)) {
      this.endShot('pressureEnded');
      return;
    }
    const listening = this.endListening;
    const machine = listening && this.machineOfBrew();
    if (machine?.brewsOn) {
      if (this.askedIn === listening) {
        return;
      }
      this.askedIn = listening;
      const brewsOn = await machine.brewsOn();
      // That can take seconds: the brew may be over by then, or the pressure back.
      if (this.endListening !== listening) {
        return;
      }
      this.askedIn = undefined;
      if (brewsOn || !this.hasEspressoShotEndedWithPressure()) {
        return;
      }
    }
    this.endShot('pressureEnded');
  }

  private notePressure(bar: number): void {
    this.pressureCourse = followPressure(
      this.pressureCourse,
      bar,
      this.settings?.pressure_threshold_stop_shot_bar,
    );
  }

  private __setTemperatureFlow(_temperature: SensorReading) {
    this.setActualTemperatureInformation(
      this.recorder.temperature(
        _temperature,
        this.sources().clock !== 'weight',
      ),
    );
  }

  /** @param reported what the scale said, where the brew takes over another weight */
  private __setFlowProfile(
    _scaleChange: Partial<ScaleReading>,
    reported = _scaleChange.actual,
  ) {
    const prep = this.brewComponent.choosenPreparation;
    const { weight: from, endBy } = this.sources();
    const { weight, isAmount } = this.recorder.weight(
      _scaleChange,
      {
        style: prep.style_type,
        scaleType: from === 'scale' ? this.scaleLink.type() : undefined,
      },
      reported,
    );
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

    if (this.machineIsDone()) {
      this.endWithMachine();
    } else if (endBy.weight && this.hasShotEnded()) {
      this.endShot('flowEnded');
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
    this.takeAmount(weighedAmount(this.sources().kind), _weight);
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
    this.takeAmount(AMOUNT_ON_SECOND_CELL, _weight);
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

  /** Another style of method was chosen. The devices follow the sources by themselves. */
  public preparationChanged(): void {
    // The pressure series is drawn for espresso only.
    if (this.brewComponent?.timer?.isTimerRunning() !== true) {
      this.redrawGraph();
    }
    this.setUIParams();
  }

  /**
   * The weight, the pressure or the machine itself says that the shot is over.
   * The machine is read no more, as its reports would go on into the finished
   * brew.
   */
  private endShot(cause: StopCause): void {
    this.leaveMachine();
    this.brewComponent.timer?.pauseTimer(cause);
    this.changeDetectorRef.markForCheck();
  }

  /** Whether nothing flows onto the scale any more, so that an espresso is over. */
  private hasShotEnded(): boolean {
    // Ignored, the weight stands still although the coffee flows on.
    if (this.awaitsShot() || this.ignoreScaleWeight) {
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
        minFlow: this.leastFlow,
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
    if (this.awaitsShot() || !this.sources().endBy.pressure) {
      return false;
    }
    return hasShotEndedByPressure(this.flow_profile_raw.pressureFlow, {
      active: this.settings.pressure_threshold_stop_shot_active,
      thresholdBar: this.settings.pressure_threshold_stop_shot_bar,
      brewTime: this.data.brew_time,
      course: this.pressureCourse,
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

  /** The line stands there at once, and says later that the machine did not take the order. */
  private noteOrder(
    lines: string[],
    line: string,
    taken: Promise<unknown>,
  ): void {
    const at = lines.push(this.timedLine(line)) - 1;
    taken.catch(() => {
      const failed = this.translate.instant(
        'PREPARATION_DEVICE.NOTED_AS_FAILED',
      ) as string;
      lines[at] += ` - ${failed}`;
    });
  }

  /** What the machine is told, with the time of the brew it belongs to. */
  private timedLine(line: string): string {
    this.uiLog.log(`The machine is told: ${line}`);
    const { brew_time, brew_time_milliseconds } = this.data;
    const time = this.settings.brew_milliseconds
      ? `${brew_time}.${brew_time_milliseconds}`
      : `${brew_time}`;
    return `${time}: ${line}`;
  }

  /**
   * "Choose reference curve": a tap takes it at once and draws it behind
   * the live curve; "None" takes it away. A curve that cannot be read is
   * reported and leaves the reference as it was. After adding a curve the
   * choice opens again with it.
   */
  public async chooseGraphToSetAsReference(): Promise<void> {
    const brew = this.data;
    const chosen = await ReferenceChoiceSheetComponent.open(
      this.modalController,
      this.platform.is('tablet'),
      {
        for: {
          uuid: brew.config.uuid,
          beans: beanUuidsOfBrew(brew),
          methodId: brew.method_of_preparation,
        },
        current: referenceKey(brew.reference_flow_profile),
      },
    );
    if (chosen?.role === 'add') {
      await this.uiGraphHelper.addGraph();
      await this.chooseGraphToSetAsReference();
      return;
    }
    if (chosen?.role !== 'chosen') {
      return;
    }
    if (chosen.key === NO_REFERENCE) {
      this.data.reference_flow_profile = new ReferenceGraph();
      this.reference_profile_raw = new BrewFlow();
      this.redrawGraph();
      return;
    }
    const reference = Object.assign(
      new ReferenceGraph(),
      referenceOf(chosen.key),
    );
    if (
      !(await this.loadReference(
        this.flowReader.referencePath(reference) ?? '',
      ))
    ) {
      return;
    }
    this.data.reference_flow_profile = reference;
    this.redrawGraph();
  }

  /** The first drip fell, for which a machine can have a script. */
  public setFirstDripFromMachine(): void {
    this.machineOfBrew()
      ?.firstDrip?.(this.data.coffee_first_drip_time)
      .catch((error) =>
        this.uiLog.log(`The machine did not take the first drip: ${error}`),
      );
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
