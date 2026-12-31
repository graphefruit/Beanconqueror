import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DoCheck,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  Input,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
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
import { thermometerOutline, waterOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { defer, map, merge, Observable, Subject } from 'rxjs';

import type {
  BrewEvent,
  BrewReading,
  BrewSession,
} from '../../../brew-session/brew-session';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { BrewFunction } from '../../../pipes/brew/brewFunction';
import { appText } from '../../../services/i18n/app-language';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { beanUuidsOfBrew } from '../../../stores/brews/brew-bean-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { LiveReading } from '../../../stores/brews/live-view-rules';
import {
  referenceKey,
  referenceOf,
} from '../../../stores/graphs/reference-choice-rules';
import {
  StartAxes,
  startAxes,
  withStartAxes,
} from '../../../stores/settings/settings-view-rules';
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
import type { DrawnBrew } from './drawn-brew';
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

@Component({
  selector: 'brew-brewing-graph',
  templateUrl: './brew-brewing-graph.component.html',
  styleUrls: ['./brew-brewing-graph.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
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
    IonChip,
    ChipButtonDirective,
    GraphMarkButtonComponent,
  ],
})
export class BrewBrewingGraphComponent implements OnInit, OnDestroy, DoCheck {
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  private readonly theme = inject(ThemeService);
  private readonly flowReader = inject(FlowProfileReader);
  private readonly uiGraphHelper = inject(UIGraphHelper);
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

  /** Runs the brew, whose curve it draws. */
  public readonly session = input.required<BrewSession>();
  /** What the session records, and all that it is told until then. */
  public readonly chart = input.required<FlowSeriesBuffer>();
  public readonly brew = input.required<DrawnBrew>();

  /** Only read here, but for the reference graph, which is chosen here. */
  @Input() public data: Brew;
  @Input() public baristamode = false;
  /** There is nothing to draw yet, so neither its tiles nor its graph are there. */
  public readonly empty = input(false);
  /** Its tiles and its graph; while they are hidden, only weight and flow are not written into them. */
  public readonly shown = input(true);
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;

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
  private graphSizes: ResizeObserver | null = null;

  public settings: Settings = undefined;

  @ViewChild('canvaContainer', { read: ElementRef, static: true })
  private canvaContainer: ElementRef;
  @ViewChild('profileDiv', { read: ElementRef, static: true })
  private profileDiv: ElementRef;

  public readonly deviceSilenceHints = computed(() =>
    Object.values(this.session().silent()),
  );

  constructor() {
    addIcons({ thermometerOutline, waterOutline });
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
      const machine = this.brew().machine();
      const unheard = this.brew().scaleIsSilent();
      if (machine === drawnMachine && unheard === wasUnheard) {
        return;
      }
      drawnMachine = machine;
      wasUnheard = unheard;
      untracked(() => this.redrawUnlessRuns());
    });
    effect(() => {
      const shown = this.shownSeries();
      this.renderers().forEach((renderer) => renderer.setAwaited(shown));
    });
  }

  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.graphSizes = new ResizeObserver(([entry]) => {
      this.renderer?.resize(entry.contentRect.width, this.graphHeight);
    });
    this.graphSizes.observe(this.canvaContainer.nativeElement);

    this.listenToSession();
  }

  private listenToSession(): void {
    const { events$, readings } = this.session();
    readings.changes$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((reading) => this.showReading(reading));
    events$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.brewTells(event));
  }

  private brewTells(event: BrewEvent): void {
    switch (event.kind) {
      case 'countsAnew':
        this.importedSeries.set([]);
        this.updateChart();
        break;
      case 'reset':
        this.importedSeries.set([]);
        break;
      case 'waiting':
        if (event.for === 'machine') {
          this.updateChart();
        }
        break;
      // A stopped brew is shown whole.
      case 'stopped':
      case 'started':
      case 'resumed':
        this.updateChart();
        break;
    }
  }

  /**
   * For other devices, and for another style, as the pressure is drawn for an espresso only. A
   * brew that runs must not lose its graph.
   */
  public redrawUnlessRuns(): void {
    if (!this.brewRuns()) {
      this.redrawGraph();
    }
  }

  /** The curves of a shot that was imported, which no device delivers. */
  private readonly importedSeries = signal<readonly SeriesId[]>([]);
  /** The series that the graph shows, for its axes and its chips. */
  private readonly shownSeries = computed(
    () =>
      new Set([
        ...awaitedLiveSeries(this.brew().suppliers()),
        ...this.importedSeries(),
      ]),
  );
  /** The width of each value tile, in twelfths. */
  protected readonly tileColumns = computed(() =>
    liveTileColumns(this.brew().suppliers()),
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
  /** Loads the reference the brew was made against; see loadReference. */
  public async readReference(): Promise<void> {
    const reference = this.data.reference_flow_profile;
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

  /** A tap on the pressure, which does nothing where that cannot be set to zero. */
  public resetPressure() {
    this.session().press('zeroPressure');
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

  /**
   * To call once the session shows another shot, as one that is imported from a machine: its curves
   * are there, whatever is connected.
   */
  public shotLoaded(): void {
    this.importedSeries.set(this.chart().seriesIds());
    this.redrawGraph();
  }

  /**
   * Draws the recording and reference_profile_raw anew, e.g. after a brew
   * was loaded or imported, a reference chosen or a device connected.
   */
  public redrawGraph(): void {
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
      ...this.brew().stop(),
      firstDripTappable: this.brew().hasFirstDripField(),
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

  private brewRuns(): boolean {
    return this.session().clock.status().running;
  }

  /** From the start of the brew, or the wait for its machine, to its stop. */
  private records(): boolean {
    const state = this.session().state();
    return (
      state.phase === 'running' ||
      (state.phase === 'waiting' && state.for === 'machine') ||
      this.brewRuns()
    );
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
    if (flow !== undefined && this.shown()) {
      this.setActualSmartInformation(reading);
    }
    if (secondWeight !== undefined) {
      this.setActualSmartSecondInformation(reading);
    }
  }

  private liveReadingOf(reading: BrewReading): LiveReading {
    const { weight, flow, pressure, temperature } = reading;
    return {
      ...(flow !== undefined && this.shown() && { weight, flow }),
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
  public forgetWeight(): void {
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
    const sec = this.brewRuns() ? this.session().clock.now().seconds : 0;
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
        timerRunning: this.records(),
        hasSamples: this.chart().seriesIds().length > 0,
        timerSec: this.axisSec,
      });
    this.renderer?.setViewport(viewport(false));
    this.maximizedRenderer?.setViewport(viewport(true));
  }

  public ngOnDestroy() {
    this.graphSizes?.disconnect();
    this.renderer?.destroy();
    this.renderer = null;
    this.closeMaximized();
  }

  /** Back in its own container the graph has the form's width and height. */
  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  public onOrientationChange() {
    if (this.baristamode === false) {
      this.resize(this.canvaContainer.nativeElement.offsetWidth, GRAPH_HEIGHT);
    }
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

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
}
