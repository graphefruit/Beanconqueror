import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';

import { IonButton, IonIcon, IonRange } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, closeOutline, removeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { appTextScale } from '../../../../classes/angular/text-scale';
import type { BrewFlow } from '../../../../classes/brew/brewFlow';
import { RangeNameDirective } from '../../../../directive/range-name.directive';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { pluralKey } from '../../../../stores/core/plural-key';
import type { LiveCurve } from '../../brew-brewing-graph/live-series-state';
import type { ChartAnnotation } from '../brew-chart-port';
import { FlowSeriesBuffer } from '../flow-series-buffer';
import {
  cursorClock,
  cursorStep,
  lineEndNames,
  namesBeside,
  readoutAt,
  steppedCursor,
  valueTable,
  wholeRowsHeight,
  type ValueTable,
} from '../graph-readout';
import { graphFontPx } from '../graph-text';
import { describeCursor, describeFlowGraph } from '../graph-text-alternative';
import { CursorLinePlugin } from '../overlays/cursor-line';
import {
  initiallyVisible,
  isCustomId,
  seriesColour,
  seriesDefsFor,
  type SeriesDef,
  type SeriesId,
  type Translate,
} from '../series-def';
import { UplotRenderer } from '../uplot-renderer';

/** Bitmap pixels per CSS pixel of a shared graph, sharp on any screen. */
const EXPORT_SCALE = 3;
/** Height of a name at a line end, in multiples of the graph's text size. */
const NAME_LINE = 1.35;

/** The series of a saved brew, or null when it has nothing to draw. */
function bufferOf(flow: BrewFlow | null): FlowSeriesBuffer | null {
  const buffer = new FlowSeriesBuffer();
  return flow && buffer.load(flow).hasGraph ? buffer : null;
}

function tenths(sec: number): number {
  return Math.round(sec * 10) / 10;
}

/**
 * The graph of a saved brew: every series with data on fitted axes, a
 * reference brew underneath. Interactive, as the large graph, it names its
 * lines at their ends; with its values shown (a drag on the graph shows them
 * too) a cursor and a bar below with the time, the value of each line and
 * its reference there, and a time slider with a step back and forward, which
 * says the values to a screen reader. Which lines show is chosen through
 * `curves` and `toggleCurve`, e.g. in the sheet "View".
 */
/** The caption of the table of values by the seconds between its rows. */
const TABLE_CAPTIONS: Record<ValueTable['step'], string> = {
  1: 'GRAPH_VALUE_TABLE_SECOND',
  10: 'GRAPH_VALUE_TABLE_TEN',
};

@Component({
  selector: 'app-brew-graph-view',
  templateUrl: './brew-graph-view.component.html',
  styleUrls: ['./brew-graph-view.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonButton, IonIcon, IonRange, RangeNameDirective],
})
export class BrewGraphViewComponent {
  private readonly translate = inject(TranslateService);
  private readonly theme = inject(ThemeService);
  private readonly uiLog = inject(UILog);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly textScale = appTextScale();

  public readonly flow = input<BrewFlow | null>(null);
  public readonly reference = input<BrewFlow | null>(null);
  /** The large graph: names at the line ends, a drag sets the cursor. */
  public readonly interactive = input(false);
  /** The cursor with the values bar and time slider, in the large graph. */
  public readonly values = model(false);
  /** Blooming, first drip and stop weight of the brew (brewMarks). */
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  /** The values were hidden with the × of their bar. */
  public readonly valuesHidden = output<void>();

  private readonly chart = viewChild.required<ElementRef<HTMLElement>>('chart');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly live = computed(() => bufferOf(this.flow()));
  private readonly ref = computed(() => bufferOf(this.reference()));
  private readonly defs = computed<SeriesDef[]>(() => {
    const live = this.live();
    if (!live) {
      return [];
    }
    const colors = this.uiSettingsStorage.getSettings().graph_colors;
    const translate: Translate = (key) => String(this.translate.instant(key));
    const ref = this.ref();
    return [
      ...seriesDefsFor(live, 'live', colors, translate),
      ...(ref ? seriesDefsFor(ref, 'reference', colors, translate) : []),
    ];
  });
  private readonly hidden = linkedSignal<SeriesDef[], ReadonlySet<SeriesId>>({
    source: this.defs,
    computation: (defs) =>
      new Set(defs.filter((d) => !initiallyVisible(d, null)).map((d) => d.id)),
  });
  private readonly shownLive = computed(() => {
    const hidden = this.hidden();
    return this.defs().filter((d) => d.kind === 'live' && !hidden.has(d.id));
  });

  /** Each line of the brew in its colour and whether it shows. */
  public readonly curves = computed<LiveCurve[]>(() => {
    const dark = this.theme.dark();
    const hidden = this.hidden();
    return this.defs()
      .filter((d) => d.kind === 'live')
      .map((d) => ({
        key: d.id,
        name: d.label,
        color: seriesColour(d, dark),
        visible: !hidden.has(d.id),
        custom: isCustomId(d.id),
      }));
  });
  protected readonly end = computed(() =>
    tenths(Math.max(this.live()?.endTime() ?? 0, this.ref()?.endTime() ?? 0)),
  );
  protected readonly step = computed(() => cursorStep(this.end()));
  /** Starts at the end of the brew, where its values are final. */
  protected readonly cursor = linkedSignal({
    source: this.live,
    computation: (live) => tenths(live?.endTime() ?? 0),
  });
  protected readonly shown = computed(
    () => this.interactive() && this.values() && !!this.live(),
  );
  protected readonly clock = computed(() =>
    cursorClock(this.cursor(), this.end(), this.language()),
  );
  protected readonly readout = computed(() => {
    const live = this.live();
    return live && this.shown()
      ? readoutAt(
          this.cursor(),
          live,
          this.ref(),
          this.shownLive(),
          this.theme.dark(),
          this.language(),
        )
      : [];
  });
  /** "1 second back", "5 seconds forward". */
  protected readonly stepLabels = computed(() => {
    const count = this.step();
    const say = (prefix: string): string =>
      String(
        this.translate.instant(pluralKey(prefix, count, this.language()), {
          count,
        }),
      );
    return {
      back: say('GRAPH_CURSOR_BACK'),
      forward: say('GRAPH_CURSOR_FORWARD'),
    };
  });
  private readonly fontPx = computed(() => graphFontPx(this.textScale()));
  /** The names and values follow the size of the texts on the canvas. */
  protected readonly fontSize = computed(() => `${this.fontPx()}px`);
  /** Where the shown lines end, from the drawn chart. */
  private readonly ends = signal<ReadonlyMap<SeriesId, number>>(new Map());
  private readonly nameItems = viewChildren<ElementRef<HTMLElement>>('name');
  /** How high each name is drawn, wrapped onto more lines where it must. */
  private readonly nameHeights = signal<ReadonlyMap<SeriesId, number>>(
    new Map(),
  );
  /** The shown lines of the large graph with their colours, without values. */
  private readonly named = computed(() =>
    this.interactive() && !this.values()
      ? this.curves().filter((curve) => curve.visible)
      : [],
  );
  private readonly nameLine = computed(() =>
    Math.ceil(this.fontPx() * NAME_LINE),
  );
  private readonly beside = computed(() =>
    namesBeside(
      this.textScale(),
      this.named().map(
        (c) => this.nameHeights().get(c.key as SeriesId) ?? this.nameLine(),
      ),
      this.size().height,
    ),
  );
  /** The names at the line ends, beside the plot. */
  protected readonly names = computed(() => {
    const curves = this.named();
    if (curves.length === 0 || !this.beside()) {
      return [];
    }
    const colours = new Map(curves.map((c) => [c.key, c.color]));
    return lineEndNames(
      curves.map((c) => ({ id: c.key as SeriesId, label: c.name })),
      this.ends(),
      this.size().height,
      this.nameLine(),
      this.nameHeights(),
    ).map((name) => ({ ...name, colour: colours.get(name.id) }));
  });
  /** The names as a legend below the plot, where they do not fit beside it. */
  protected readonly legend = computed(() =>
    this.beside() ? [] : this.named(),
  );
  protected readonly description = computed(() => {
    const live = this.live();
    const title = String(this.translate.instant('A11Y.FLOW_PROFILE_GRAPH'));
    const t = (key: string, params?: Record<string, string>): string =>
      String(this.translate.instant(key, params));
    if (!live) {
      return title;
    }
    return describeFlowGraph(
      title,
      live,
      this.shownLive(),
      this.language(),
      t,
      this.marks(),
    );
  });
  /**
   * The values of the shown lines as a table after the picture, for screen
   * readers; only in the large graph, which offers to read them.
   */
  protected readonly table = computed(() => {
    const live = this.live();
    if (!live || !this.interactive()) {
      return undefined;
    }
    const table = valueTable(live, this.shownLive(), this.language());
    return {
      ...table,
      caption: TABLE_CAPTIONS[table.step],
    };
  });
  /** The words of the slider: the time and what the graph shows at it. */
  protected readonly valueText = computed(() => {
    const live = this.live();
    const shown = this.shownLive();
    const language = this.language();
    return (time: number): string =>
      live ? describeCursor(time, live, shown, language) : '';
  });

  private readonly size = signal({ width: 0, height: 0 });
  private readonly ready = signal(false);
  private renderer: UplotRenderer | null = null;

  constructor() {
    addIcons({ addOutline, closeOutline, removeOutline });
    const destroyRef = inject(DestroyRef);
    effect((onCleanup) => {
      const el = this.chart().nativeElement;
      const sizes = new ResizeObserver(([entry]) =>
        this.size.set({
          width: Math.floor(entry.contentRect.width),
          height: Math.floor(entry.contentRect.height),
        }),
      );
      sizes.observe(el);
      onCleanup(() => sizes.disconnect());
    });
    this.measureNames();
    this.fitValues();
    destroyRef.onDestroy(() => {
      this.renderer?.destroy();
      this.renderer = null;
    });

    effect(() => {
      const { width, height } = this.size();
      if (width > 0 && height > 0 && this.live() && !this.renderer) {
        untracked(() => void this.mount());
      }
    });
    effect(() => {
      const defs = this.defs();
      const live = this.live();
      const ref = this.ref();
      if (this.ready() && live) {
        this.renderer.setSeries(defs);
        this.renderer.attach(live);
        this.renderer.setReferences(ref);
      }
    });
    effect(() => {
      const hidden = this.hidden();
      if (this.ready()) {
        for (const def of this.defs()) {
          this.renderer.setVisible(def.id, !hidden.has(def.id));
        }
      }
    });
    this.follow(this.marks, (r, marks) => r.setAnnotations(marks));
    this.follow(
      () => (this.shown() ? this.cursor() : null),
      (r, cursor) => r.setCursor(cursor),
    );
    this.follow(this.theme.dark, (r, dark) => r.setDark(dark));
    this.follow(this.size, (r, { width, height }) => r.resize(width, height));
  }

  /** Keeps `nameHeights` to how high the names are drawn, wrapped or not. */
  private measureNames(): void {
    effect((onCleanup) => {
      const items = this.nameItems().map((item) => item.nativeElement);
      const heights = new ResizeObserver(() => {
        const next = new Map(
          items.map((el) => [el.dataset.id as SeriesId, el.offsetHeight]),
        );
        const now = untracked(this.nameHeights);
        if ([...next].some(([id, h]) => now.get(id) !== h)) {
          this.nameHeights.set(next);
        }
      });
      items.forEach((el) => heights.observe(el));
      onCleanup(() => heights.disconnect());
    });
  }

  /**
   * Ends the list of the values bar at a whole entry, after each render of
   * its values and whenever the large graph changes its size.
   */
  private fitValues(): void {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect((onCleanup) => {
      const list = this.list()?.nativeElement;
      this.readout();
      if (!list) {
        return;
      }
      const fit = (): void => {
        list.classList.remove('scrolls');
        list.style.maxBlockSize = '';
        const top = list.firstElementChild?.getBoundingClientRect().top ?? 0;
        const ends = [...list.children].map(
          (entry) => entry.getBoundingClientRect().bottom - top,
        );
        const height = wholeRowsHeight(ends, list.clientHeight);
        list.style.maxBlockSize = height === undefined ? '' : `${height}px`;
        list.classList.toggle('scrolls', height !== undefined);
      };
      fit();
      const sizes = new ResizeObserver(fit);
      sizes.observe(host);
      onCleanup(() => sizes.disconnect());
    });
  }

  /** Hands a value to the drawn graph, and again whenever it changes. */
  private follow<T>(
    read: () => T,
    apply: (renderer: UplotRenderer, value: T) => void,
  ): void {
    effect(() => {
      const value = read();
      if (this.ready()) {
        apply(this.renderer, value);
      }
    });
  }

  /** Shows the line `key` of `curves` and its reference, or hides them. */
  public toggleCurve(key: string): void {
    this.hidden.update((hidden) => {
      const next = new Set(hidden);
      const id = key as SeriesId;
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  /**
   * The graph as it is shown, as a PNG data URL three times its size. Fails
   * while nothing is drawn.
   */
  public exportImage(): Promise<string> {
    const renderer = this.ready() ? this.renderer : null;
    if (!renderer) {
      return Promise.reject(new Error('The graph is not drawn'));
    }
    const dark = this.theme.dark();
    return renderer.exportImage({
      ...this.size(),
      theme: dark ? 'dark' : 'light',
      transparent: false,
      scale: EXPORT_SCALE,
    });
  }

  protected onSlide(event: CustomEvent<{ value: unknown }>): void {
    const value = Number(event.detail.value);
    if (Number.isFinite(value)) {
      this.cursor.set(value);
    }
  }

  /** The − and + beside the slider. */
  protected stepBy(direction: 1 | -1): void {
    this.cursor.set(
      steppedCursor(this.cursor(), direction, this.step(), this.end()),
    );
  }

  protected hideValues(): void {
    this.values.set(false);
    this.valuesHidden.emit();
  }

  private language(): string {
    return this.translate.getCurrentLang() ?? 'en';
  }

  private async mount(): Promise<void> {
    const renderer = new UplotRenderer(
      this.interactive()
        ? [
            new CursorLinePlugin({
              // A drag on the graph shows the values and moves the slider too.
              onCursorDrag: (t) => {
                this.cursor.set(tenths(t));
                this.values.set(true);
              },
              onLineEnds: (ends) => this.ends.set(ends),
            }),
          ]
        : [],
    );
    this.renderer = renderer;
    try {
      await renderer.mount(this.chart().nativeElement, {
        ...this.size(),
        dark: this.theme.dark(),
        mode: 'detail',
        axisSettings: this.uiSettingsStorage.getSettings(),
      });
      if (this.renderer === renderer) {
        this.ready.set(true);
      }
    } catch (error) {
      // Without the chart library the graph stays empty; the brew is intact.
      this.uiLog.error('Graph could not be drawn', error);
      if (this.renderer === renderer) {
        this.renderer = null;
      }
    }
  }
}
