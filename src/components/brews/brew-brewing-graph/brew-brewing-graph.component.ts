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
  Signal,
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
import { defer, map, merge, Observable, Subject, Subscription } from 'rxjs';

import { BrewChooseGraphReferenceComponent } from '../../../app/brew/brew-choose-graph-reference/brew-choose-graph-reference.component';
import type { BrewParts } from '../../../brew-session/brew-parts';
import type { BrewProgress } from '../../../brew-session/brew-progress';
import type {
  BrewReading,
  BrewSession,
  MachineAtHand,
  MachineConnection,
} from '../../../brew-session/brew-session';
import type {
  FormerForm,
  FormerFormSession,
} from '../../../brew-session/former-form';
import type { BrewMachine } from '../../../brew-session/machines/brew-machine';
import {
  DEVICE_SILENCE_MS,
  SilentDevice,
} from '../../../brew-session/rules/deviceSilenceHint';
import { MACHINE_CAPABILITIES } from '../../../brew-session/rules/machine-capabilities';
import type { StopCause } from '../../../brew-session/rules/machine-stop-rules';
import {
  somethingDelivers,
  type Suppliers,
} from '../../../brew-session/rules/measure-sources';
import {
  AMOUNT_ON_SECOND_CELL,
  weighedAmount,
  type WeighedAmount,
} from '../../../brew-session/rules/measured-weight';
import {
  isTap,
  scaleButtonStarts,
  type StartCause,
  type StartTriggers,
} from '../../../brew-session/rules/start-rules';
import type { ClockTime } from '../../../brew-session/rules/timer-status';
import type { ScaleLink } from '../../../brew-session/scale-link';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import {
  BluetoothScale,
  SCALE_TIMER_COMMAND,
  sleep,
} from '../../../classes/devices';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { sanremoProgramNamed } from '../../../classes/preparationDevice/sanremo/sanremo-programs';
import { Settings } from '../../../classes/settings/settings';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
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
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  LiveReading,
  liveViewOnStart,
} from '../../../stores/brews/live-view-rules';
import { sanremoShotKey } from '../../../stores/brews/sanremo-brew-rules';
import { wholeSecondPauseStart } from '../../../stores/brews/timer-pause-rules';
import { DeviceState } from '../../../stores/devices/device-state';
import type { StopProgram } from '../../../stores/preparations/stop-weight-rules';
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

  @Input() public brewComponent: BrewBrewingComponent;
  /**
   * Runs the brew. What starts, stops, resumes and resets one is still here, with the parts that
   * the session shares for it.
   */
  public readonly session = input.required<FormerFormSession>();
  /** What the session records, and all that it is told until then. */
  public readonly chart = input.required<FlowSeriesBuffer>();
  /**
   * Reads the scale and tells it what to do; nothing else in a brew does. The page
   * of the barista mode listens here too.
   */
  public get scaleLink(): ScaleLink {
    return this.parts.scaleLink;
  }
  private get parts(): BrewParts {
    return this.session().parts;
  }
  /** What the session cannot do yet of a brew is done here, and said there. */
  private get progress(): BrewProgress {
    return this.session().progress;
  }
  /** Ends the wait for the first weight. */
  private endScaleWait: (() => void) | undefined;

  /** Only read here: the form writes into it what is measured. The reference graph is still chosen here. */
  @Input() public data: Brew;
  /** The barista page opened the graph, so it can be sized to the room left. */
  public readonly baristaGraphShown = output<void>();
  /** The app waits for the machine to report the shot that is started at it. */
  public awaitsShot(): boolean {
    return this.progress.awaitsShot();
  }
  /** The awaited shot began. */
  public readonly shotBegan = output<void>();
  /** Grams at which the webhook is to stop a brew whose weight nobody has entered. */
  public readonly webhookTarget = output<number>();
  /** Somebody has tared the scale with its own button, so this amount counts from 0 g. */
  public readonly taredAtScale = output<WeighedAmount>();

  @Input() public isEdit = false;

  @Input() public baristamode = false;
  /** The brew of the form runs. */
  public readonly brewRunning = input(false);
  /** The machine of the method, from the part of the form that connects it. */
  public readonly machine = input<MachineAtHand>();
  public get shotProgram(): StopProgram | undefined {
    return this.parts.weightStops.program;
  }
  /**
   * This flag will toggle graph and the timer to be displayed.
   */
  public showAdvancedBarista = false;

  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;

  private bluetoothSubscription: Subscription | undefined;

  /** The note gets them with the save; until then the brew stays as it was entered. */
  public get machineNotes(): readonly string[] {
    return this.parts.machineLink.notes;
  }
  public get stoppedBy(): Signal<StopCause | null> {
    return this.parts.brewEnd.stoppedBy;
  }
  public get readings(): BrewSession['readings'] {
    return this.session().readings;
  }
  public get measured(): BrewSession['measured'] {
    return this.session().measured;
  }
  /** Whether there is a weight, pressure or temperature curve. */
  public get hasFlowProfile(): BrewSession['hasData'] {
    return this.session().hasData;
  }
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
  /** The scale has come back and sends nothing, so its last weight is none of now. */
  private readonly weightForgotten = new Subject<LiveReading>();
  /** What the tiles show, as it comes, for the maximized view. What is left out stays as it is there. */
  public readonly readings$: Observable<LiveReading> = defer(() =>
    merge(
      this.session().readings.changes$.pipe(
        map((reading) => this.liveReadingOf(reading)),
      ),
      this.weightForgotten,
    ),
  );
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
  /** The form was left: what was still waited for goes no further. */
  private left = false;
  private graphSizes: ResizeObserver | null = null;

  /** The message that the shot starts soon, as long as it covers the app. */
  private cover: Promise<void> | undefined;

  public settings: Settings = undefined;

  @ViewChild('canvaContainer', { read: ElementRef, static: true })
  private canvaContainer: ElementRef;
  @ViewChild('profileDiv', { read: ElementRef, static: true })
  private profileDiv: ElementRef;

  @ViewChild('graphContainer', { read: ElementRef, static: true })
  public graphContainerEl: ElementRef;

  @ViewChild('tileContainer', { read: ElementRef, static: false })
  public tileContainerEl: ElementRef;

  public readonly deviceSilenceHints = computed(() =>
    Object.values(this.session().silent()),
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
        if (!this.brewRuns()) {
          this.redrawGraph();
        }
      });
    });
  }

  public get baristaModeTargetWeight(): number | undefined {
    return this.parts.weightStops.programWeight;
  }

  /** What is recorded so far, in the format of the graph files. */
  public get flow_profile_raw(): BrewFlow {
    return this.parts.recorder.flow;
  }

  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.session().follow(this.transitions());

    const machine = this.data?.getPreparation()?.connectedPreparationDevice;
    // What is chosen at one that the app follows shows only later, see instance().
    if (MACHINE_CAPABILITIES[machine?.type]?.importOnly !== false) {
      this.tellWebhookTarget();
    }

    this.graphSizes = new ResizeObserver(([entry]) => {
      this.renderer?.resize(entry.contentRect.width, this.graphHeight);
    });
    this.graphSizes.observe(this.canvaContainer.nativeElement);

    this.listenToDevices();
  }

  private tellWebhookTarget(): void {
    const grams = this.parts.weightStops.webhookAsSet();
    if (grams > 0) {
      this.webhookTarget.emit(grams);
    }
  }

  /**
   * From the start on, as a device can also come or go while the form waits for
   * its machine or sets the scale back.
   */
  private listenToDevices(): void {
    const { progress } = this;
    // For good: also of a scale that comes later, or after another one.
    this.scaleLink.read({
      button: (command) =>
        progress.pass(() => this.scaleButtonPressed(command)),
      tared: () => progress.pass(() => this.scaleTared()),
    });
    this.bluetoothSubscription = this.bleManager
      .attachOnEvent()
      .subscribe((event) => progress.pass(() => this.deviceCameOrWent(event)));
    this.session().readings.changes$.subscribe((reading) =>
      this.showReading(reading),
    );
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
    this.tellWebhookTarget();
    this.toggleGraphElementsOnBaristaMode();
    if (!(await this.session().open())) {
      return;
    }
    if (this.allDevicesShown || this.scaleLink.connected()) {
      this.attachToTextToSpeechChange();
      this.changeDetectorRef.markForCheck();
    }
    if (somethingDelivers(this.sources())) {
      this.redrawGraph();
    }
  }

  private deviceCameOrWent(event: CoffeeBluetoothServiceEvent): void {
    this.parts.brewSources.follow();
    this.parts.readingPath.followDevices();
    switch (event) {
      case CoffeeBluetoothServiceEvent.CONNECTED_SCALE:
        this.scaleCame();
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE:
        this.scaleWent();
        break;
      case CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE:
        void this.parts.sensorLinks.connected('pressure');
        this.showDevices(true);
        break;
      case CoffeeBluetoothServiceEvent.CONNECTED_TEMPERATURE:
        void this.parts.sensorLinks.connected('temperature');
        this.showDevices(true);
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE:
        this.parts.sensorLinks.disconnected('pressure');
        this.showDevices(false);
        break;
      case CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE:
        this.parts.sensorLinks.disconnected('temperature');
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
  /** Type of the machine, also while it is out of reach of a running brew; undefined without one. */
  private readonly connectedMachine = computed(() => {
    const { type, connected, driver } = this.machineConnection ?? {};
    const held = this.brewRunning() && driver !== undefined;
    return connected || held ? type : undefined;
  });
  /** Which device each value of the brew comes from, from its start to its reset the same. */
  public get sources(): BrewSession['sources'] {
    return this.session().sources;
  }
  /**
   * What the form and the live view show. A device of the running brew keeps
   * its place while it is away: its values go on once it is back.
   */
  public readonly shownSources = computed<Suppliers>(() =>
    this.brewRunning() ? this.sources() : this.parts.inReach(),
  );
  /** The brew has its weight from the scale, so it can be ignored and is said. */
  public weighedByScale(): boolean {
    return this.parts.inReach().weight === 'scale';
  }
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
  /** The machine of the method, as the form has connected it; read from signals. */
  private get machineConnection(): MachineConnection | undefined {
    return this.machine()?.connection();
  }
  private setUIParams(): void {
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

  public shallFlowProfileBeHidden(): boolean {
    try {
      // Also of one that is away: the buttons above would change under a finger.
      if (somethingDelivers(this.sources())) {
        return false;
      }
      if (this.isEdit === true && this.data.flow_profile !== '') {
        return false;
      }
      return !this.parts.recorder.hasData();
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
      this.parts.sensorLinks.zeroPressure();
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
    this.parts.recorder.redraw();
    this.importedSeries.set(this.chart().seriesIds());
    this.redrawGraph();
  }

  private clearRecording(): void {
    this.parts.recorder.clear();
    this.forgetRecorded();
    this.importedSeries.set([]);
  }

  /** In place of what was recorded; a brew that begins in it counts its pressure as well. */
  private loadGraph(flow: BrewFlow): void {
    this.parts.recorder.load(flow);
    this.forgetRecorded();
    this.parts.machineLink.forgetNotes();
    this.parts.brewEnd.forget();
  }

  /** What devices have told so far goes with the recording that it was told in. */
  private forgetRecorded(): void {
    this.parts.readingPath.forget();
    this.parts.measuredValues.clear();
  }

  /**
   * Draws flow_profile_raw and reference_profile_raw anew, e.g. after a brew
   * was loaded or imported, a reference chosen or a device connected.
   */
  public redrawGraph(): void {
    this.setUIParams();
    this.parts.recorder.redraw();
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
      ...seriesDefsFor(this.chart(), 'live', colors, translate).filter((def) =>
        isCustomId(def.id),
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
    renderer.attach(this.chart());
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
      // The stored run kept the stop of its machine, connected now or not.
      machineEnds: this.session().isAsStored()
        ? undefined
        : !!this.machineOfBrew() &&
          (this.baristamode || this.parts.weightStops.machineEndsShot()),
      programTarget: this.baristaModeTargetWeight,
      webhookTarget: this.parts.weightStops.webhookWeight,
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
    return this.session().clock.status().running;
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
    this.progress.tell({ kind: 'resetAtScale' });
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
      this.session().isAsStored() ||
      this.awaitsShot() ||
      this.sources().weight !== 'scale'
    ) {
      return;
    }
    const amount = weighedAmount(this.sources().kind);
    this.parts.measuredValues.tared(amount);
    this.progress.tell({ kind: 'tared', by: 'scale' });
    this.taredAtScale.emit(amount);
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
    this.parts.readingPath.stopRecording();
    if (this.brewRuns()) {
      this.parts.readingPath.recordScale();
    } else {
      this.parts.readingPath.showScale();
    }
    this.attachToTextToSpeechChange();
    this.changeDetectorRef.markForCheck();
    this.showDevices(true);
  }

  private scaleWent(): void {
    this.scaleLink.followScale();
    this.parts.readingPath.leaveScale();
    // A machine that weighs the brew itself is still heard.
    this.attachToTextToSpeechChange();
    this.parts.readingPath.takeLastAmount();
    this.showDevices(false);
  }

  private time(): ClockTime {
    return this.session().clock.now();
  }

  /** A value that nobody sends now stays in its tile as it came last. */
  private showReading(reading: BrewReading): void {
    const { temperature, pressure, flow, secondWeight } = reading;
    if (temperature !== undefined) {
      this.setActualTemperatureInformation(temperature);
    }
    if (pressure !== undefined) {
      this.setActualPressureInformation(pressure);
    }
    // After a reset the scale has to send a weight first, which then has a flow as well.
    if (flow !== undefined && this.canWePlot()) {
      this.setActualSmartInformation(reading);
    }
    if (secondWeight !== undefined) {
      this.setActualSmartSecondInformation(reading);
    }
  }

  private liveReadingOf(reading: BrewReading): LiveReading {
    const { weight, flow, pressure, temperature } = reading;
    return {
      ...(flow !== undefined && this.canWePlot() && { weight, flow }),
      ...(pressure !== undefined && { pressure }),
      ...(temperature !== undefined && { temperature }),
    };
  }

  private setActualTemperatureInformation(_temperature: number) {
    this.formText.write(
      this.temperatureEl?.nativeElement,
      _temperature + ' °C',
    );
  }

  private setActualPressureInformation(_pressure: number) {
    this.formText.write(this.pressureEl?.nativeElement, _pressure + ' bar');
  }

  private setActualSmartInformation(reading: BrewReading) {
    const { weight, flow, averageFlow } = reading;
    this.formText.write(this.smartScaleWeightEl?.nativeElement, weight + ' g');
    this.formText.write(
      this.smartScaleWeightPerSecondEl?.nativeElement,
      flow + ' g/s',
    );
    this.formText.write(
      this.smartScaleAvgFlowPerSecondEl?.nativeElement,
      'Ø ' + averageFlow + ' g/s',
    );
    const grindWeight = this.data?.grind_weight;
    let ratioText = '1 / ?';
    if (weight > 0 && grindWeight > 0) {
      ratioText = '1 / ' + (weight / grindWeight).toFixed(2);
    }
    this.formText.write(
      this.smartScaleBrewRatio?.nativeElement,
      '(' + ratioText + ')',
    );
  }

  /** The tiles and the live view as before the first weight: what they show is none of now. */
  private forgetShownWeight(): void {
    this.weightForgotten.next({ weight: undefined, flow: undefined });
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

  private setActualSmartSecondInformation(reading: BrewReading) {
    const { secondWeight, secondFlow } = reading;
    this.formText.write(
      this.smartScaleSecondWeightEl?.nativeElement,
      secondWeight + ' g',
    );
    this.formText.write(
      this.smartScaleWeightSecondPerSecondEl?.nativeElement,
      secondFlow + ' g/s',
    );
  }

  /**
   * Carries the time axis with the timer while no sample moves it, once per second. With
   * milliseconds shown the clock ticks every 10 ms.
   */
  public moveTimeAxis(): void {
    const sec = this.brewRuns() ? this.time().seconds : 0;
    if (sec === this.axisSec) {
      return;
    }
    this.axisSec = sec;
    if (sec > this.chart().endTime() + 1) {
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
        timerRunning: this.progress.records() || this.brewRuns(),
        hasSamples: this.chart().seriesIds().length > 0,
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

  public timerReset(): Promise<void> {
    return this.resetRecording();
  }

  private async resetRecording(): Promise<void> {
    const { devices, hadData, setsScaleBack, hasWeighed } = this.progress.pass(
      () => this.throwAway(),
    );
    if (!devices && !hadData) {
      this.parts.sensorLinks.reset();
      this.lookForNextShot();
      return;
    }
    if (devices && this.isEdit) {
      this.brewComponent.dropStoredGraph();
    }
    await this.uiAlert.showLoadingSpinner();
    if (setsScaleBack) {
      await (hasWeighed
        ? this.scaleLink.setBackAfterBrew()
        : this.scaleLink.setBack());
    }
    this.lookForNextShot();
    // A brew that began meanwhile has its devices from its start on.
    if (!this.left && !this.progress.records()) {
      await this.showDevicesAnew();
      // Give the buttons a bit of time, 100ms won't be an issue for user flow
      await sleep(200);
    }
    await this.uiAlert.hideLoadingSpinner();
  }

  /**
   * At once, as the next brew can begin while the devices are still set back. Returns what was
   * there, for what has to be set back.
   */
  private throwAway() {
    this.progress.resets();
    this.parts.weightStops.forget();
    this.parts.madeUpReadings?.stop();
    // From its release on, another scale can be heard, too. That one had no part
    // in the brew, so it is not set back.
    this.parts.readingPath.stopRecording();
    this.scaleLink.doubleWeight(false);
    const setsScaleBack = this.scaleLink.readsConnected();
    const hasWeighed = this.sources().weight === 'scale';
    this.scaleLink.releaseRecording();
    this.parts.brewSources.release();
    const hadData = this.parts.recorder.hasData();
    this.clearRecording();
    this.parts.brewEnd.forget();
    this.parts.machineLink.reset();
    const devices =
      !!this.bleManager.getScale() ||
      this.deviceState.pressureConnected() ||
      this.deviceState.temperatureConnected();
    return { devices, hadData, setsScaleBack, hasWeighed };
  }

  /**
   * The barista mode looks for the next shot only once the scale is set back. That gives
   * one the time to end which the app has not told to stop, or not with success: it would
   * count as the next. Of any other the part of the machine knows that it is over.
   */
  private lookForNextShot(): void {
    this.parts.machineLink.listenBetweenShots();
  }

  /** The scale is shown all the time; a sensor only where it can start the next brew. */
  private async showDevicesAnew(): Promise<void> {
    // 551 - Always attach to flow change, even when reset is triggerd
    this.parts.readingPath.showScale();
    this.attachToTextToSpeechChange();

    this.parts.sensorLinks.reset();

    //Check if we have an reference flow, and when reset, preset it again
    if (this.isEdit && this.data.reference_flow_profile) {
      await this.readReferenceFlowProfile(this.data);
    }

    this.redrawGraph();
  }

  /** The timer pauses at the brew's current time; the graph's clock runs on. */
  private openTimerPause(): void {
    const { seconds, milliseconds } = this.time();
    this.parts.recorder.openPause(
      this.settings?.brew_milliseconds
        ? seconds + milliseconds / 1000
        : wholeSecondPauseStart(seconds, [
            this.data?.coffee_blooming_time,
            this.data?.coffee_first_drip_time,
          ]),
    );
  }

  public async timerPaused(cause: StopCause) {
    this.progress.pass(() => this.stopBrew(cause));
  }

  private stopBrew(cause: StopCause): void {
    const [hasWaited, hasRecorded] = [
      this.awaitsShot(),
      this.progress.records(),
    ];
    this.progress.stops();
    this.parts.brewEnd.stopped(cause);
    if (hasWaited) {
      // No report came: what was weighed since the tap is the brew.
      const { measuredValues, recorder } = this.parts;
      measuredValues.weighed(
        weighedAmount(this.sources().kind),
        recorder.amount,
      );
      this.brewComponent.checkChanges();
      measuredValues.weighed(
        AMOUNT_ON_SECOND_CELL,
        this.flow_profile_raw.weightSecond?.at(-1)?.actual_weight,
      );
    }
    if (hasRecorded) {
      this.openTimerPause();
    }
    this.parts.readingPath.takeLastAmount();
    this.parts.measuredValues.tell();
    this.speakBrewEnd();
    this.scaleLink.doubleWeight(false);
    if (this.bleManager.getScale()) {
      this.stopScaleTimer();
      this.parts.readingPath.leaveScale();
      // The spoken weight stays attached: it is silent while paused, and a resume
      // from the scale button does not call timerResumed.
    }
    this.parts.sensorLinks.pause();
    // A stopped brew is shown whole.
    this.updateChart();

    this.pauseMachine(cause);
    // Told to stop or not, the machine goes on reporting, and would report its
    // next shot: neither belongs to a brew that is over. The barista mode reads
    // it anew with its reset.
    this.leaveMachine();

    this.parts.madeUpReadings?.stop();
  }

  public async timerResumed(cause: StartCause) {
    this.progress.pass(() => this.resumeBrew(cause));
  }

  private resumeBrew(cause: StartCause): void {
    this.parts.brewEnd.forget();
    this.parts.recorder.closePause();
    this.parts.readingPath.resumed();
    this.progress.goesOn();
    this.parts.weightStops.resume();
    // The scale of the recording stays, also when it dropped during the pause.
    this.holdScale();
    if (this.scaleLink.readsConnected()) {
      if (cause !== 'scaleButton') {
        void this.scaleLink.timer(SCALE_TIMER_COMMAND.START);
      }
      this.parts.readingPath.recordScale();
      this.attachToTextToSpeechChange();
    }
    this.parts.sensorLinks.resume();
    this.parts.machineLink.resume();
    this.updateChart();
  }

  /** What the session leaves to the form of what its parts tell. */
  private transitions(): FormerForm {
    return {
      amount: (amount) => {
        // The form shows it at once; that of a second cell with the next one of the first cell.
        if (amount === weighedAmount(this.sources().kind)) {
          this.brewComponent.checkChanges();
        }
      },
      busy: (key) => this.coverWith(key),
      ends: (cause) => this.endShot(cause),
      firstDrip: () => {
        this.brewComponent.firstDripDetected();
        this.changeDetectorRef.markForCheck();
      },
      named: (program) => this.showProgram(program),
      notice: (key, tone) =>
        void (tone === 'dialog'
          ? this.uiAlert.showMessage(key, undefined, undefined, true)
          : this.uiToast.showInfoToast(key)),
      reachable: () => this.leaveToMachine(),
      sensorStarts: (sensor) =>
        sensor === 'pressure'
          ? this.startOnPressure()
          : void this.startOnTemperature(),
      shotBegins: (wasToCome) => this.beginShot('machine', wasToCome),
      shotStarted: (isFirst) => this.shotReported(isFirst),
      silent: (device, hint, name, cameBack) => {
        this.tellSilence(device, name, hint);
        if (cameBack) {
          this.forgetShownWeight();
        }
      },
      startsLate: () => this.beginLate(),
      stopIsDue: (grams, weight) => this.stopAtWeight(grams, weight),
      // What devices measure is written into the brew by the form, to which that belongs.
      taken: (values) => this.brewComponent.takeMeasured(values),
      unreachable: (type) => this.goOnWithoutMachine(type),
      weightMadeUp: (grams) => {
        if (spokenBrewValues(this.settings).weight) {
          this.textToSpeech.speak(grams.toString());
        }
      },
    };
  }

  /** The shots of its machine, one after the other. */
  private isSeries(): boolean {
    return this.session().mode.shots === 'series';
  }

  private machineOfBrew(): BrewMachine | undefined {
    return this.parts.machineLink.part();
  }

  /** The machine is read no more, and no message waits for its shot. */
  private leaveMachine(): void {
    this.parts.machineLink.leave();
  }

  /** The text of `key` covers the app until the shot shows, or nobody waits for it any more. */
  private coverWith(key: string | undefined): void {
    if (key) {
      this.cover = this.uiAlert.showLoadingSpinner(key);
      return;
    }
    // A message that is taken away before it has come would stay for ever.
    void this.cover?.then(() => this.uiAlert.hideLoadingSpinner());
    this.cover = undefined;
  }

  private shotReported(isFirst: boolean): void {
    this.parts.brewEnd.forget();
    if (!isFirst) {
      return;
    }
    if (this.isSeries() && this.scaleLink.weight() !== 0) {
      //Just tare if the scale is not zero yet.
      void this.scaleLink.tare();
    }
    this.changeDetectorRef.markForCheck();
  }

  private pauseMachine(cause: StopCause): void {
    this.parts.machineLink.brewStopped(cause, {
      weights: this.parts.recorder.accepted,
      heardFor: this.scaleLink.heardFor(),
      minFlow:
        this.settings
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
      hasTarget: this.parts.weightStops.isStoppedAtWeight(),
      // The files of the first graphs lack the series.
      bar: this.parts.recorder.flow.pressureFlow?.at(-1)?.actual_pressure ?? 0,
    });
    if (this.isSeries() && this.machineOfBrew()) {
      //Let this timeout stand, we don't want to have an await
      setTimeout(() => {
        this.brewComponent.timer?.reset();
      }, 1000);
    }
  }

  /**
   * The times of the brew begin, with the report of the machine or by hand in the
   * wait for it. So does its graph after a wait, or where the shot `wasToCome`: one
   * that the app has started may show only once the machine has heated up.
   */
  public beginShot(by: StartCause, wasToCome = false): void {
    this.progress.pass(() => this.countFromShot(by, wasToCome));
  }

  private countFromShot(by: StartCause, wasToCome: boolean): void {
    const { timer } = this.brewComponent;
    const hasWaited = wasToCome || this.awaitsShot();
    if (this.progress.phase() === 'running') {
      this.progress.tell({ kind: 'countsAnew' });
    }
    this.endWait(by);
    this.brewComponent.countAnew();
    timer?.initTimer(false);
    if (this.isSeries()) {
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
    const { listening } = this.parts.machineLink;
    await this.timerStartPressed('button');
    if (this.parts.machineLink.listening === listening) {
      this.progress.pass(() => {
        this.clearRecording();
        this.brewComponent.forgetWeighed();
        this.beginShot('button');
      });
    }
  }

  /** The app waits no longer and the brew runs, with the report of the machine or without. */
  private endWait(by?: StartCause): void {
    if (this.awaitsShot()) {
      this.progress.begins(by);
      this.progress.tellNow();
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
    this.uiLog.error(
      `Brew-Brewing-Graph - ${machine} - We could not connect to websocket`,
    );
    this.endWait();
    if (this.progress.records()) {
      this.parts.brewSources.machineUnreachable();
      this.tareLateCup();
    }
  }

  /**
   * The cup is often put on the scale only after the tap. An espresso takes no weight
   * that jumps up like that, nor any that comes after it: as long as it has taken
   * none, the scale can still be tared.
   */
  private tareLateCup(): void {
    const taken = this.parts.recorder.accepted.at(-1)?.weight ?? 0;
    if (taken <= 0 && this.scaleLink.weight() > 0) {
      void this.tareAtStart();
    }
  }

  /**
   * The machine is out of reach at the tap. That it does not answer then can show only
   * with the coffee in the cup, so what stands beside it measures from the start on.
   */
  private async beginWithoutMachine(): Promise<void> {
    this.parts.brewSources.machineUnreachable();
    if (this.scaleLink.needsSetBack()) {
      // Begun before the message comes: until then it is due for the effect, too.
      const isSetBack = this.scaleLink.sourcesChanged();
      await this.uiAlert.withLoadingSpinner(() => isSetBack);
    }
  }

  /**
   * It was away at the start, but answers. What has measured in its place until now is
   * out of the brew again.
   */
  private leaveToMachine(): void {
    void this.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    this.parts.readingPath.stopRecording();
    this.parts.brewSources.machineReachable();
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
    if (this.left || this.brewRuns()) {
      //Maybe we got temperature threshold, bar threshold, and weight threshold, it could be three triggers. so we ignore that one
      return;
    }
    this.progress.pass(() => this.startBrew(cause));
  }

  private startBrew(cause: StartCause): void {
    if (this.parts.machineLink.prepareStart(cause) === 'awaited') {
      this.progress.waits('machine', cause);
    } else {
      this.progress.begins(cause);
    }
    this.parts.weightStops.start();
    this.scaleLink.releaseRecording();
    this.holdScale();
    this.holdSources();
    this.progress.tellNow();
    if (this.awaitsShot()) {
      void this.uiToast.showInfoToast('BREW_BAR.WAITING');
    } else {
      this.brewBegins();
    }
    const scale: BluetoothScale = this.bleManager.getScale();
    this.parts.madeUpReadings?.start();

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

      this.parts.readingPath.recordScale();
      this.attachToTextToSpeechChange();
    }
    this.parts.sensorLinks.start(cause);
    this.parts.machineLink.begin();
  }

  public getAvgFlow(): number {
    return this.parts.recorder.averageFlow();
  }

  public async startListeningToScaleChange($event) {
    const scale: BluetoothScale = this.bleManager.getScale();

    if (scale) {
      this.deattachToScaleListening();
      // It can be stopped before the scale is ready for it.
      let wanted = true;
      this.endScaleWait = () => (wanted = false);
      await this.uiAlert.showLoadingSpinner();

      this.parts.sensorLinks.zeroPressure();

      // Times taken over from the last brew stay until this one takes its own;
      // those of an edited brew belong to the run this one replaces.
      if (this.isEdit) {
        this.brewComponent.clearTakenTimes();
      }
      const reset = this.progress.pass(() => {
        const isSetBack = this.resetRecording();
        // Not after it: a sensor can start the brew before the scale is set back.
        this.brewComponent.timer?.resetWithoutEmit(false);
        this.progress.waits('scale');
        return isSetBack;
      });
      await reset;

      const open = await this.scaleLink.untilTareShows();

      this.changeDetectorRef.markForCheck();

      await this.uiAlert.hideLoadingSpinner();
      // One that connected meanwhile was not tared; the bar offers the wait anew.
      const sameScale = this.bleManager.getScale() === scale;
      if (!open || !wanted || !sameScale || this.brewRuns()) {
        this.progress.givesUpWait();
        return;
      }

      this.uiToast.showInfoToast('SMART_SCALE_LISTENING_STARTED');
      this.endScaleWait = this.scaleLink.waitFor(
        // With a machine that was chosen or connected since, a cup must not start it.
        () =>
          this.parts.triggers().scaleWeight
            ? this.settings.bluetooth_scale_listening_threshold_start
            : 0,
        () => void this.autoStart('scaleWeight'),
      );
    }
  }

  public deattachToScaleListening() {
    this.endScaleWait?.();
  }

  /** Nothing starts with the first weight any more, and the brew has not begun. */
  public giveUpScaleWait(): void {
    this.deattachToScaleListening();
    this.progress.givesUpWait();
  }

  /** The brew ends, and the timer of the scale with it unless it never ran along. */
  public stopScaleTimer(): void {
    this.session().leave();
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
      this.parts.brewSources.machineAnswered();
    }
    this.parts.brewSources.hold();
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
    if (!this.session().clock.status().started) {
      return this.scaleLink.weighs() ? this.scaleLink.weight() : undefined;
    }
    const isWeighed = this.parts.inReach().weight !== null;
    return isWeighed && this.brewRuns() ? this.weightOfBrew() : undefined;
  }

  /**
   * Grams that the brew has taken over last, from the scale or from its machine. What the
   * scale shows beside that is refused or ignored. Undefined before the first ones.
   */
  public weightOfBrew(): number | undefined {
    return this.parts.recorder.accepted.at(-1)?.weight;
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
    if (!this.parts.triggers()[cause]) {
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

  /** On the page of the barista mode. */
  private showProgram(program: StopProgram): void {
    const { number } = sanremoProgramNamed(program);
    document.getElementById('statusPhase' + number)?.classList.add('active');
  }

  private stopAtWeight(grams: number, weight: number): void {
    this.uiLog.log(`Stop of the machine at ${weight} g`);
    this.parts.brewEnd.weightReached();
    this.parts.machineLink.stopAt(grams);
    // Else the last drips are recorded, as always in a series: that looks for the next shot
    // after this one, and would take the machine that still runs for it.
    if (
      this.session().mode.lastDrips === 'asSet' &&
      this.settings.bluetooth_scale_espresso_stop_on_no_weight_change === false
    ) {
      this.leaveMachine();
      this.brewComponent.timer?.pauseTimer('weightReached');
    }
  }

  public get webhookWasCalled(): boolean {
    return this.parts.weightStops.webhookWasCalled;
  }

  public get machineHasWeight(): boolean {
    return this.parts.weightStops.machineHasWeight;
  }

  /** The brew runs: from the start on, or once the wait for the machine is over. */
  private brewBegins(): void {
    this.brewComponent.rearmFirstDrip();
    if (spokenBrewValues(this.settings).startAndEnd) {
      this.textToSpeech.speakInFull(
        this.translate.instant('TEXT_TO_SPEECH.BREW_STARTED'),
      );
    }
  }

  public destroy() {
    this.left = true;
    this.bluetoothSubscription?.unsubscribe();
    this.deattachToTextToSpeedChange();
    if (this.settings?.text_to_speech_active) {
      this.textToSpeech.end();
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

  /** Another style of method was chosen. The devices follow the sources by themselves. */
  public preparationChanged(): void {
    // The pressure series is drawn for espresso only.
    if (!this.brewRuns()) {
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

  /** Back in its own container the graph has the form's width and height. */
  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  public onOrientationChange() {
    if (this.baristamode === false) {
      this.resize(this.canvaContainer.nativeElement.offsetWidth, GRAPH_HEIGHT);
    }
  }

  public ignoreWeightClicked() {
    this.session().ignoreWeight(true);
  }

  public unignoreWeightClicked() {
    this.session().ignoreWeight(false);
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

  /** The first drip fell, for which a machine can have a script. */
  public setFirstDripFromMachine(): void {
    this.parts.machineLink.firstDrip(this.data.coffee_first_drip_time);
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
