import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
  type Signal,
} from '@angular/core';

import type { Suppliers } from '../../../../brew-session/rules/measure-sources';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UILog } from '../../../../services/uiLog';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { awaitedLiveSeries } from '../../brew-brewing-graph/live-series-state';
import type {
  ChartAnnotation,
  MountOptions,
  Viewport,
} from '../../graph/brew-chart-port';
import type { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { curvesOf } from '../../graph/graph-curves';
import { describeMarks } from '../../graph/graph-text-alternative';
import { graphSettingsFor, type SeriesId } from '../../graph/series-def';
import { UplotRenderer } from '../../graph/uplot-renderer';
import { bufferContent } from './buffer-content';
import { liveAxisSettings, type ChartMethod } from './live-axis-settings';
import { LIVE_CHART_LOOK } from './live-chart-look';
import {
  availableLines,
  chartSeries,
  choosableLines,
  hiddenLines,
  sameMarks,
  windowBesideSamples,
  type SwitchedLines,
} from './live-chart-rules';

/**
 * The graph of a live view and of the barista mode, from before the start of a brew until
 * after its end. It is the same one all the time: a reading goes from the buffer of the
 * brew to the canvas, past every signal, and only another line, mode or text size builds
 * it anew. It takes the size of its place. Everywhere else a brew that is over has
 * BrewGraphViewComponent, whose axes fit it and which shows its reference to the end.
 */
@Component({
  selector: 'app-live-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './live-chart.component.scss',
  template: `<div
    #place
    class="chart"
    role="img"
    dir="ltr"
    [attr.aria-label]="label()"
  ></div>`,
})
export class LiveChartComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly dark = inject(ThemeService).dark;
  private readonly log = inject(UILog);
  private readonly text = appText();
  private readonly language = appLanguage();
  private readonly look = inject(LIVE_CHART_LOOK);

  /** What the brew is recorded into. */
  public readonly buffer = input.required<FlowSeriesBuffer>();
  /** The curve to compare with; its file is read by whoever lets it be chosen. */
  public readonly reference = input<FlowSeriesBuffer | null>(null);
  /** See liveMarks(). */
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  /** See liveViewport(). */
  public readonly viewport = input.required<Viewport>();
  /** Who fills which lines at the moment, see chartSuppliers(). */
  public readonly suppliers = input.required<Suppliers>();
  /** Says which lines are shown at first and where the axes begin. */
  public readonly method = input<ChartMethod>();
  /** These lines and no others, for a screen that leaves no choice. */
  public readonly only = input<readonly SeriesId[]>();
  /** Belongs to the screen, so that all graphs of a brew show the same lines. */
  public readonly switched = model<SwitchedLines>(new Map());
  /**
   * Draws nothing, as while something lies over it; then one frame has what came
   * meanwhile. Not for a chart that waits for its brew: that one has to be drawn by then,
   * and without samples it costs nothing.
   */
  public readonly paused = input(false);

  private readonly place = viewChild.required<ElementRef<HTMLElement>>('place');
  private readonly size = signal({ width: 0, height: 0 });
  /** Null until its library is there. */
  private readonly renderer = signal<UplotRenderer | null>(null);
  private readonly style = computed(() => this.method()?.style_type);
  private readonly axisSettings = liveAxisSettings(this.method);
  private readonly colors = computed(() => this.settings().graph_colors);
  private readonly graph = computed(() =>
    graphSettingsFor(this.settings().graph, this.style()),
  );

  private readonly content = bufferContent(this.buffer);
  private readonly referenceContent = bufferContent(this.reference);
  private readonly series = computed(() => {
    this.content();
    this.referenceContent();
    return chartSeries({
      live: this.buffer(),
      reference: this.reference(),
      colors: this.colors(),
      text: this.text,
      only: this.only(),
      matchesReference: this.look.matchesReference,
    });
  });
  // Not asked again for a sample: whoever sends one is among the suppliers by then.
  private readonly available = computed(() =>
    availableLines(this.series(), this.suppliers(), this.buffer().seriesIds()),
  );
  private readonly hidden = computed<ReadonlySet<SeriesId>>(() =>
    this.only()
      ? new Set()
      : hiddenLines(this.series(), this.graph(), this.switched()),
  );
  /** Each line, and whether it is seen. */
  private readonly seen = computed(
    () =>
      new Map(
        this.series().map(({ id }) => [
          id,
          this.available().has(id) && !this.hidden().has(id),
        ]),
      ),
  );
  private readonly marked = computed(() => this.marks(), { equal: sameMarks });

  /** The lines that can be chosen, for the sheet "View" and the chips. */
  public readonly curves = computed(() =>
    curvesOf(
      choosableLines(this.series(), this.available()),
      this.hidden(),
      this.dark(),
    ),
  );
  protected readonly label = computed(() =>
    [
      this.text('A11Y.GRAPH_VALUES_AS_TEXT', {
        graph: this.text('A11Y.FLOW_PROFILE_GRAPH'),
      }),
      describeMarks(this.marked(), this.language(), this.text),
    ]
      .filter(Boolean)
      .join(' '),
  );

  constructor() {
    effect((onCleanup) => {
      const sizes = new ResizeObserver(([{ contentRect }]) =>
        this.size.set({
          width: contentRect.width,
          height: contentRect.height,
        }),
      );
      sizes.observe(this.place().nativeElement);
      onCleanup(() => sizes.disconnect());
    });
    effect((onCleanup) => {
      const place = this.place().nativeElement;
      const options = {
        axisSettings: this.axisSettings(),
        style: this.style(),
      };
      onCleanup(untracked(() => this.drawIn(place, options)));
    });
    this.handOver();
  }

  /** Shows the line `key` of `curves` with that of the reference, or hides them. */
  public toggleCurve(key: string): void {
    const id = key as SeriesId;
    this.switched.update(
      (before) =>
        new Map<SeriesId, boolean>([...before, [id, this.hidden().has(id)]]),
    );
  }

  /** The renderer collects what it is given and draws it in one frame. */
  private handOver(): void {
    this.follow(this.series, (chart, defs) => chart.setSeries(defs));
    this.follow(this.buffer, (chart, buffer) => chart.attach(buffer));
    this.follow(this.reference, (chart, buffer) => chart.setReferences(buffer));
    this.follow(this.seen, (chart, lines) =>
      lines.forEach((isSeen, id) => chart.setVisible(id, isSeen)),
    );
    this.follow(this.suppliers, (chart, suppliers) =>
      chart.setAwaited(new Set(awaitedLiveSeries(suppliers))),
    );
    this.follow(this.marked, (chart, marks) => chart.setAnnotations(marks));
    this.follow(this.viewport, (chart, viewport) =>
      chart.setViewport(windowBesideSamples(viewport, this.buffer().endTime())),
    );
    this.follow(this.dark, (chart, dark) => chart.setDark(dark));
    this.follow(this.size, (chart, { width, height }) =>
      chart.resize(width, height),
    );
    this.follow(this.paused, (chart, paused) => chart.setPaused(paused));
  }

  /** Hands a value to the renderer once that is there, and whenever it is another one. */
  private follow<T>(
    value: Signal<T>,
    apply: (chart: UplotRenderer, value: T) => void,
  ): void {
    effect(() => {
      const current = value();
      const chart = this.renderer();
      if (chart) {
        untracked(() => apply(chart, current));
      }
    });
  }

  /** Draws into the element until the returned function is called. */
  private drawIn(
    place: HTMLElement,
    options: Pick<MountOptions, 'axisSettings' | 'style'>,
  ): () => void {
    const chart = new UplotRenderer([], {
      ...this.look,
      // The graph of the old form writes its numbers in the language of the browser.
      language: this.look.labelsOutside ? this.language : undefined,
    });
    const frame = { ...this.size(), dark: this.dark(), mode: 'live' } as const;
    let isOver = false;
    chart
      .mount(place, { ...frame, ...options })
      .then(() => {
        if (!isOver) {
          this.renderer.set(chart);
        }
      })
      // Without its library the graph stays empty; the brew is recorded all the same.
      .catch((error: unknown) =>
        this.log.error('Live graph could not be drawn', error),
      );
    return () => {
      isOver = true;
      this.renderer.set(null);
      chart.destroy();
    };
  }
}
