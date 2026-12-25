/**
 * uPlot implementation of BrewChartPort.
 *
 * The series come at different rates (weight and flow 10 Hz, pressure 14 Hz,
 * temperature 2 Hz, imported metrics at their own), and a reference brew has
 * its own times. uPlot's mode 2 gives every series its own x: the data are
 * zero-copy Float64Array subarrays of the FlowSeriesBuffer, cut per frame to
 * the visible window by binary search. Appending costs the buffer's O(1);
 * a frame costs the visible samples. A gap in the samples is bridged; only with
 * showsGaps the line is left open where a device was away.
 *
 * Pixel ratio: uPlot reads devicePixelRatio once into a module-level value.
 * loadUplot() caps it at 2 while the module evaluates, which bounds the
 * canvas memory of the live graph (and of every other uPlot chart); an
 * exported image is drawn at its own scale.
 */
import type uPlot from 'uplot';

import {
  ANDROID_TEXT_ZOOM_EVENT,
  measureTextScale,
} from '../../../classes/angular/text-scale';
import { readableLine } from '../../../services/graphHelper/line-contrast';
import { numberText } from '../../../stores/core/number-text';
import {
  extentOf,
  fittedRange,
  growScale,
  growthRule,
  initialLiveRange,
  mergeExtents,
  rangeHolding,
  type Extent,
  type Range,
} from './axis-scale';
import type {
  Box,
  BrewChartPort,
  ChartAnnotation,
  ExportImageOptions,
  MarkId,
  MountOptions,
  Viewport,
} from './brew-chart-port';
import { markExtent, marksOnAxis } from './brew-marks';
import { lowerBound, type FlowSeriesBuffer } from './flow-series-buffer';
import { graphFontPx, graphShortLabels } from './graph-text';
import { groundOf, insetAxesPlugin, insetSide } from './inset-axes';
import { inParts } from './line-parts';
import {
  LIVE_COLOURS,
  liveAxesPlugin,
  liveMargin,
  liveTimeHeight,
  type LiveAxes,
  type LiveAxesSpec,
} from './live-axes';
import { OutsideLabels } from './outside-labels';
import { BrewMarksPlugin, markTapBox } from './overlays/brew-marks-plugin';
import type {
  UplotOverlayPlugin,
  UplotOverlayState,
} from './overlays/uplot-plugin';
import {
  seriesColour,
  type AxisId,
  type SeriesDef,
  type SeriesId,
  type SeriesKind,
} from './series-def';

type UPlotCtor = typeof uPlot;
type Facet = [Float64Array, Float64Array];

export interface UplotRendererOptions {
  /** Injected for tests; defaults to window.requestAnimationFrame. */
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
  /**
   * Only the lines that are shown make the axes of a live graph longer; a
   * hidden one does so once it is shown again, with all that came meanwhile.
   * By default every line does, hidden or not.
   */
  growsWithShown?: boolean;
  /**
   * Leaves a line open where its device was away, see FlowSeriesBuffer.gap().
   * By default it goes on across the gap.
   */
  showsGaps?: boolean;
  /**
   * The axes of a live graph begin so long that a reference which is shown lies on them in
   * whole. By default a higher one is cut off above.
   */
  holdsReference?: boolean;
  /**
   * The labels of a live graph stand around its plot, see OutsideLabels. By default the
   * names of the marks lie in it, on the lines where it is full.
   */
  labelsOutside?: boolean;
  /** The language of the numbers at the axes; by default that of the browser. */
  language?: () => string;
}

/** Those that go by the settings alone at first; initialLiveRange() fits the others to a reference. */
const AXES_OF_SETTINGS: readonly AxisId[] = ['weight', 'flow', 'pressure'];

export const MAX_PIXEL_RATIO = 2;
const FONT = '-apple-system, Roboto, sans-serif';

/**
 * Axis text and base lines of the two themes; the ground is the card colour of
 * the app ($card in bq-tokens.scss), which the default line colours are tested on.
 */
export const CHART_PALETTE = {
  light: { text: '#444444', axis: '#767676', background: '#ffffff' },
  dark: { text: '#e0e0e0', axis: '#8e8e8e', background: '#2a211a' },
} as const;

/** WCAG contrast of the axis values on their ground. */
const VALUE_CONTRAST = 4.5;

/** Subset of uPlot.min.css the renderer needs (no legend, no title). */
const UPLOT_CSS =
  '.uplot,.uplot *{box-sizing:border-box}.uplot{width:min-content;line-height:1.5}' +
  '.u-wrap{position:relative;user-select:none}.u-over,.u-under{position:absolute}' +
  '.u-under{overflow:hidden}.uplot canvas{display:block;position:relative;width:100%;height:100%}' +
  '.u-axis{position:absolute}.u-axis.u-off{display:none}';
const CSS_ID = 'bq-uplot-css';

let uplotModule: Promise<UPlotCtor> | undefined;

/** Loads uPlot once, with devicePixelRatio capped while its module evaluates. */
export function loadUplot(): Promise<UPlotCtor> {
  uplotModule ??= importCapped().catch((error: unknown) => {
    // A failed chunk load may succeed on the next try.
    uplotModule = undefined;
    throw error;
  });
  return uplotModule;
}

async function importCapped(): Promise<UPlotCtor> {
  const own = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  let capped = false;
  if (window.devicePixelRatio > MAX_PIXEL_RATIO) {
    try {
      Object.defineProperty(window, 'devicePixelRatio', {
        configurable: true,
        get: () => MAX_PIXEL_RATIO,
      });
      capped = true;
    } catch {
      // Not configurable here: draw at the full ratio.
    }
  }
  try {
    return (await import('uplot')).default;
  } finally {
    if (capped) {
      if (own) {
        Object.defineProperty(window, 'devicePixelRatio', own);
      } else {
        delete (window as { devicePixelRatio?: number }).devicePixelRatio;
      }
    }
  }
}

function injectCss(): void {
  if (document.getElementById(CSS_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = CSS_ID;
  style.textContent = UPLOT_CSS;
  document.head.appendChild(style);
}

/** The picture on `canvas` as a PNG data URL, on `ground` where it is to have one. */
function pngOf(canvas: HTMLCanvasElement, ground: string | null): string {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('UplotRenderer: no 2d context');
  }
  if (ground) {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.drawImage(canvas, 0, 0);
  return out.toDataURL('image/png');
}

/** m:ss as the brew graph labels its time axis. */
export function formatSeconds(sec: number): string {
  const whole = Math.max(0, Math.round(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Visible time range. `end` is the last live sample (in live mode) or the
 * last sample of live and reference (otherwise).
 */
export function viewportRange(viewport: Viewport, end: number): Range {
  switch (viewport.mode) {
    case 'range':
      return [viewport.from, Math.max(viewport.to, viewport.from + 0.001)];
    case 'fitAll':
      return [0, Math.max(end, 1)];
    case 'grow':
      return liveTimeRange(
        Math.max(end, viewport.nowSec ?? 0),
        viewport.startSec,
      );
  }
}

/** The live line stops at 1 / LIVE_HEADROOM of the width; beyond, the time axis compresses. */
const LIVE_HEADROOM = 1.25;

/**
 * The window of the live brew graph: it starts with `startSec` and, once the
 * brew comes near the right edge, grows with it from 0, so the start never
 * scrolls away and the newest sample stays at 80 % of the width.
 */
export function liveTimeRange(end: number, startSec: number): Range {
  const start = startSec > 0 ? startSec : 20;
  return [0, Math.max(start, end > 0 ? end * LIVE_HEADROOM : 0)];
}

/** Steps of the time axis, so it counts in whole m:ss steps (no 0:25 or 0:50). */
const TIME_INCRS = [
  1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 21600,
];

/**
 * Whether an axis shows its values: a picture in one ink colour keeps
 * temperature and water bare, since its columns could not be told apart.
 */
export function axisShown(axisId: AxisId, ink: boolean): boolean {
  return !(ink && (axisId === 'temperature' || axisId === 'water'));
}

interface Layout {
  /** Drawn series; uPlot series index = position + 1. References first, so they lie underneath. */
  drawn: SeriesDef[];
  axes: AxisId[];
}

/** References first, then the live series; axes in order of first use by a live series. */
export function layoutSeries(defs: readonly SeriesDef[]): Layout {
  const drawn = [
    ...defs.filter((d) => d.kind === 'reference'),
    ...defs.filter((d) => d.kind === 'live'),
  ];
  const axes = [
    ...new Set([
      ...defs.filter((d) => d.kind === 'live').map((d) => d.axisId),
      ...drawn.map((d) => d.axisId),
    ]),
  ];
  return { drawn, axes };
}

interface Look {
  dark: boolean;
  /** Axis text colour instead of the series colour. */
  ink?: string;
  /** Size factor for fonts and lines, for an export at another scale. */
  k: number;
  /** The user's text size, which the texts follow; a picture for others keeps 1. */
  textScale?: number;
  /** Ground the axis values stand on; null on a picture without ground. */
  ground: string | null;
  /**
   * The running brew on screen: two value axes, highest values above the
   * plot at this page gutter (CSS px).
   */
  liveAxes?: number;
}

export class UplotRenderer implements BrewChartPort {
  private readonly requestFrame: (callback: FrameRequestCallback) => number;
  private readonly cancelFrame: (handle: number) => void;

  private lib: UPlotCtor | null = null;
  private el: HTMLElement | null = null;
  private opts: MountOptions | null = null;
  private u: uPlot | null = null;
  private frameHandle: number | null = null;
  private destroyed = false;
  private paused = false;

  private dark = false;
  /** The user's text size when the chart was built. */
  private textScale = 1;
  private layout: Layout = { drawn: [], axes: [] };
  private signature = '';
  private live: FlowSeriesBuffer | null = null;
  private ref: FlowSeriesBuffer | null = null;
  private stopWatching: Array<() => void> = [];
  private viewport: Viewport = { mode: 'fitAll' };
  private readonly hidden = new Set<SeriesId>();
  private awaited: ReadonlySet<SeriesId> = new Set();
  private cursor: number | null = null;
  private cut: readonly [number, number] | null = null;
  private annotations: readonly ChartAnnotation[] = [];
  /** What stands at the stop weight, as the room beside the plot was taken for it. */
  private roomedStop: string | undefined;
  private size: { width: number; height: number } = { width: 0, height: 0 };
  private sizeDirty = false;

  private structureDirty = false;
  private stateDirty = false;
  private lastLiveVersion = -1;
  private lastRefVersion = -1;

  private liveGeneration = -1;
  private readonly consumed = new Map<SeriesId, number>();
  private readonly liveRanges = new Map<AxisId, Range>();
  /** The lines of the reference that the live ranges hold by now. */
  private readonly heldReferences = new Set<SeriesId>();
  private xRange: Range = [0, 1];
  private yRanges = new Map<AxisId, Range>();

  /** The marks of the brew, under the other overlays (cursor, cut). */
  private readonly marks = new BrewMarksPlugin();
  private readonly plugins: readonly UplotOverlayPlugin[];

  constructor(
    plugins: readonly UplotOverlayPlugin[] = [],
    private readonly options: Readonly<UplotRendererOptions> = {},
  ) {
    this.plugins = [this.marks, ...plugins];
    this.requestFrame =
      options.requestFrame ?? ((cb) => window.requestAnimationFrame(cb));
    this.cancelFrame =
      options.cancelFrame ?? ((h) => window.cancelAnimationFrame(h));
  }

  public async mount(el: HTMLElement, opts: MountOptions): Promise<void> {
    // Taken before the library loads, so a resize() meanwhile wins: the
    // container may only get its size while uPlot is still loading.
    this.size = {
      width: Math.floor(opts.width),
      height: Math.floor(opts.height),
    };
    const lib = await loadUplot();
    if (this.destroyed) {
      return;
    }
    injectCss();
    this.lib = lib;
    this.el = el;
    this.opts = opts;
    this.dark = opts.dark;
    document.addEventListener('resume', this.onResume);
    window.addEventListener(ANDROID_TEXT_ZOOM_EVENT, this.onResume);
    this.structureDirty = true;
    this.scheduleFrame();
  }

  public setSeries(defs: readonly SeriesDef[]): void {
    const signature = defs
      .map(
        (d) =>
          `${d.kind}|${d.id}|${d.axisId}|${d.colour.light}|${d.colour.dark}|${d.dash?.join(' ') ?? ''}|${d.label}`,
      )
      .join(';');
    if (signature !== this.signature) {
      this.signature = signature;
      this.layout = layoutSeries(defs);
      this.resetData();
      this.markStructure();
    }
  }

  public attach(buffer: FlowSeriesBuffer): void {
    this.live = buffer;
    this.watchBuffers();
    this.resetData();
    this.markState();
  }

  public setReferences(buffer: FlowSeriesBuffer | null): void {
    if (buffer !== this.ref) {
      this.ref = buffer;
      this.watchBuffers();
      this.resetData();
      this.markState();
    }
  }

  /** Draws only when the visible time range changes, not on every timer tick. */
  public setViewport(viewport: Viewport): void {
    const end = this.viewEnd();
    const [from, to] = viewportRange(this.viewport, end);
    const [nextFrom, nextTo] = viewportRange(viewport, end);
    const moved =
      viewport.mode !== this.viewport.mode ||
      from !== nextFrom ||
      to !== nextTo;
    this.viewport = viewport;
    if (moved) {
      this.markState();
    }
  }

  public setVisible(seriesId: SeriesId, visible: boolean): void {
    if (visible) {
      this.hidden.delete(seriesId);
    } else {
      this.hidden.add(seriesId);
    }
    this.markState();
  }

  /** Live series a connected device delivers; their axes show before the first sample. */
  public setAwaited(seriesIds: ReadonlySet<SeriesId>): void {
    this.awaited = seriesIds;
    this.markState();
  }

  public setDark(dark: boolean): void {
    if (dark !== this.dark) {
      this.dark = dark;
      this.markStructure();
    }
  }

  public setCursor(tSec: number | null): void {
    this.cursor = tSec;
    this.markState();
  }

  public setCutMarkers(range: readonly [number, number] | null): void {
    this.cut = range;
    this.markState();
  }

  public setAnnotations(list: readonly ChartAnnotation[]): void {
    this.annotations = list;
    this.markState();
  }

  /**
   * The tap target of a tappable mark's label in CSS pixels of the host,
   * at least 44 by 44, or null while it is not drawn.
   */
  public markBox(id: MarkId): Box | null {
    return this.u ? markTapBox(this.marks, this.u, id) : null;
  }

  public resize(width: number, height: number): void {
    const next = { width: Math.floor(width), height: Math.floor(height) };
    if (next.width === this.size.width && next.height === this.size.height) {
      return;
    }
    this.size = next;
    this.sizeDirty = true;
    if (this.textScaleChanged()) {
      this.markStructure();
    } else {
      this.markState();
    }
  }

  /**
   * A graph of fixed size gets no resize when the user changes the text size
   * outside the app, so it looks again when the app comes back or Android
   * passes on the new size.
   */
  private readonly onResume = (): void => {
    if (this.textScaleChanged()) {
      this.markStructure();
    }
  };

  private textScaleChanged(): boolean {
    return !!this.el && measureTextScale(document) !== this.textScale;
  }

  /**
   * A paused graph draws nothing, e.g. the brew form's graph while the
   * maximized view covers it; on resuming, one frame draws what came meanwhile.
   */
  public setPaused(paused: boolean): void {
    if (paused === this.paused) {
      return;
    }
    this.paused = paused;
    if (!paused) {
      this.scheduleFrame();
    }
  }

  public async exportImage(options: ExportImageOptions): Promise<string> {
    const lib = this.lib;
    if (!lib || this.layout.drawn.length === 0) {
      throw new Error('UplotRenderer: nothing to export');
    }
    this.prepare();
    const ground = options.transparent
      ? null
      : CHART_PALETTE[options.theme].background;
    // The overlays are drawn in the picture's theme, the app's graph stays in its own.
    const k = options.scale / (lib.pxRatio || window.devicePixelRatio || 1);
    this.applyOverlays({
      ...this.overlayState(),
      dark: options.theme === 'dark',
      labelsOutside: false,
      k,
      textScale: 1,
    });
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-100000px;top:0;';
    document.body.appendChild(host);
    let chart: uPlot | null = null;
    try {
      const drawn = new Promise<void>((resolve) => {
        const opts = this.buildOptions(
          lib,
          {
            dark: options.theme === 'dark',
            ink: options.ink,
            k,
            ground,
          },
          Math.round(options.width * k),
          Math.round(options.height * k),
        );
        opts.plugins = [
          ...(opts.plugins ?? []),
          { hooks: { draw: [() => resolve()] } },
        ];
        chart = new lib(opts, this.buildData(), host);
        // Values in one ink colour cannot be told apart: keep the columns few.
        this.applyVisibility(chart, options.ink !== undefined);
      });
      await drawn;
      return pngOf(chart.ctx.canvas, ground);
    } finally {
      chart?.destroy();
      host.remove();
      this.applyOverlays(this.overlayState());
    }
  }

  public destroy(): void {
    this.destroyed = true;
    document.removeEventListener('resume', this.onResume);
    window.removeEventListener(ANDROID_TEXT_ZOOM_EVENT, this.onResume);
    this.unwatchBuffers();
    if (this.frameHandle !== null) {
      this.cancelFrame(this.frameHandle);
      this.frameHandle = null;
    }
    this.u?.destroy();
    this.u = null;
    this.el = null;
  }

  // ---- frame loop --------------------------------------------------------

  private markStructure(): void {
    this.structureDirty = true;
    this.scheduleFrame();
  }

  private markState(): void {
    this.stateDirty = true;
    this.scheduleFrame();
  }

  /**
   * In live mode a change of a buffer requests a frame, so an idle or hidden
   * live graph does no work per frame. A saved brew does not grow, so the
   * other modes only draw after a setter (attach again after reloading a
   * buffer).
   */
  private watchBuffers(): void {
    this.unwatchBuffers();
    const wake = (): void => {
      if (this.opts?.mode === 'live') {
        this.scheduleFrame();
      }
    };
    this.stopWatching = [this.live, this.ref]
      .filter((buffer): buffer is FlowSeriesBuffer => buffer !== null)
      .map((buffer) => buffer.onChange(wake));
  }

  private unwatchBuffers(): void {
    this.stopWatching.forEach((stop) => stop());
    this.stopWatching = [];
  }

  /** Requests a frame for the next change; collects several into one. */
  private scheduleFrame(): void {
    if (
      this.destroyed ||
      this.paused ||
      this.frameHandle !== null ||
      !this.lib
    ) {
      return;
    }
    this.frameHandle = this.requestFrame(() => {
      this.frameHandle = null;
      // A frame requested before the pause draws nothing.
      if (!this.paused) {
        this.tick();
      }
    });
  }

  /** One frame: draws only when a buffer or the renderer's state changed. */
  private tick(): void {
    if (!this.lib || !this.el) {
      return;
    }
    const liveVersion = this.live?.version ?? -1;
    const refVersion = this.ref?.version ?? -1;
    const dataChanged =
      liveVersion !== this.lastLiveVersion ||
      refVersion !== this.lastRefVersion;
    const stateChanged = this.stateDirty || this.structureDirty;
    const drawable = this.size.width > 0 && this.size.height > 0;
    if (!drawable || (!dataChanged && !stateChanged)) {
      return;
    }
    this.lastLiveVersion = liveVersion;
    this.lastRefVersion = refVersion;
    if (this.structureDirty || !this.u) {
      this.rebuild();
    } else {
      this.render();
    }
  }

  private rebuild(): void {
    const lib = this.lib;
    const el = this.el;
    if (!lib || !el) {
      return;
    }
    this.structureDirty = false;
    this.sizeDirty = false;
    this.u?.destroy();
    this.u = null;
    if (this.layout.drawn.length === 0) {
      this.stateDirty = false;
      return;
    }
    this.prepare();
    this.textScale = measureTextScale(document);
    this.u = new lib(
      this.buildOptions(
        lib,
        {
          dark: this.dark,
          k: 1,
          textScale: this.textScale,
          ground:
            groundOf(el) ??
            CHART_PALETTE[this.dark ? 'dark' : 'light'].background,
          liveAxes: this.opts?.mode === 'live' ? liveMargin(el) : undefined,
        },
        this.size.width,
        this.size.height,
      ),
      this.buildData(),
      el,
    );
    // The host names the graph (role=img); canvas and axis labels are noise.
    this.u.root.setAttribute('aria-hidden', 'true');
    this.render();
  }

  // ---- data --------------------------------------------------------------

  private resetData(): void {
    this.consumed.clear();
    this.resetLiveRanges();
    this.lastLiveVersion = -1;
    this.lastRefVersion = -1;
  }

  private resetLiveRanges(): void {
    this.liveRanges.clear();
    this.heldReferences.clear();
  }

  private bufferOf(kind: SeriesKind): FlowSeriesBuffer | null {
    return kind === 'live' ? this.live : this.ref;
  }

  /** Whether what comes for a series makes its live axis longer now. */
  private stretchesAxis({ kind, id }: SeriesDef): boolean {
    return (
      kind === 'live' && !(this.options.growsWithShown && this.hidden.has(id))
    );
  }

  /**
   * Extent of the data and the dashed lines on an axis. A fitted axis leaves hidden series out; a
   * live axis does so only with growsWithShown, and a series shown again later is not clipped.
   * `from` gives the first sample index to look at per series.
   */
  private extentOn(
    axisId: AxisId,
    withHidden: boolean,
    from?: (def: SeriesDef) => number,
  ): Extent | null {
    let extent: Extent | null = null;
    for (const def of this.layout.drawn) {
      const buffer = this.bufferOf(def.kind);
      if (
        def.axisId !== axisId ||
        !buffer ||
        (!withHidden && this.hidden.has(def.id))
      ) {
        continue;
      }
      const { y } = buffer.view(def.id);
      extent = mergeExtents(extent, extentOf(from ? y.subarray(from(def)) : y));
    }
    // The stop weight stays in view, from the start of a live brew on.
    return mergeExtents(extent, markExtent(this.annotations, axisId));
  }

  /** Extent of the lines of the reference that a live axis does not hold yet, but should. */
  private newReferenceOn(axisId: AxisId): Extent | null {
    if (!this.options.holdsReference || !AXES_OF_SETTINGS.includes(axisId)) {
      return null;
    }
    return this.layout.drawn
      .filter(
        (def) =>
          def.kind === 'reference' &&
          def.axisId === axisId &&
          !this.hidden.has(def.id) &&
          !this.heldReferences.has(def.id),
      )
      .map(({ id }) => extentOf(this.ref?.view(id).y ?? []))
      .reduce(mergeExtents, null);
  }

  /** Computes x and y ranges; a live axis grows with the new live samples only. */
  private prepare(): void {
    const opts = this.opts;
    if (!opts) {
      return;
    }
    const live = opts.mode === 'live';
    const generation = this.live?.generation ?? -1;
    if (generation !== this.liveGeneration) {
      // A cleared or reloaded brew starts from the settings again.
      this.resetData();
      this.liveGeneration = generation;
    }
    if (live) {
      this.growLiveRanges(opts);
    }
    this.yRanges = new Map(
      this.layout.axes.map((axisId) => {
        const def = this.layout.drawn.find((d) => d.axisId === axisId);
        const range = live
          ? this.liveRanges.get(axisId)
          : fittedRange(
              axisId,
              opts.axisSettings,
              this.extentOn(axisId, false),
              def,
            );
        return [axisId, range];
      }),
    );
    this.xRange = viewportRange(this.viewport, this.viewEnd());
  }

  /** A live axis goes on from where it was, and grows with what has come or was shown since. */
  private growLiveRanges({ axisSettings, style }: MountOptions): void {
    if (this.options.holdsReference && !this.live?.seriesIds().length) {
      // Before the start the axes go by what is shown now, so the start itself moves none.
      this.resetLiveRanges();
    }
    for (const axisId of this.layout.axes) {
      const before =
        this.liveRanges.get(axisId) ??
        initialLiveRange(
          axisId,
          axisSettings,
          style,
          this.extentOn(axisId, true),
          this.layout.drawn.find((d) => d.axisId === axisId),
        );
      const fresh = this.extentOn(axisId, true, (d) =>
        this.stretchesAxis(d)
          ? (this.consumed.get(d.id) ?? 0)
          : Number.MAX_SAFE_INTEGER,
      );
      const rule = growthRule(axisId, style);
      const held = rangeHolding(before, this.newReferenceOn(axisId), rule);
      this.liveRanges.set(axisId, growScale(held, fresh, rule));
    }
    for (const def of this.layout.drawn) {
      if (this.stretchesAxis(def)) {
        this.consumed.set(def.id, this.live?.length(def.id) ?? 0);
      } else if (def.kind === 'reference' && !this.hidden.has(def.id)) {
        this.heldReferences.add(def.id);
      }
    }
  }

  private viewEnd(): number {
    const end = this.live?.endTime() ?? 0;
    return this.opts?.mode === 'live'
      ? end
      : Math.max(end, this.ref?.endTime() ?? 0);
  }

  private buildData(): uPlot.AlignedData {
    const windowed = this.viewport.mode === 'range';
    const [from, to] = this.xRange;
    const facets: Facet[] = this.layout.drawn.map((def) => {
      const { t, y } = this.bufferOf(def.kind)?.view(def.id) ?? {
        t: new Float64Array(0),
        y: new Float64Array(0),
      };
      if (!windowed) {
        return [t, y];
      }
      const lo = Math.max(0, lowerBound(t, from) - 1);
      const hi = Math.min(t.length, lowerBound(t, to) + 1);
      return [t.subarray(lo, hi), y.subarray(lo, hi)];
    });
    // Mode 2 data: no shared x, one [x, y] facet per series.
    return [null, ...facets] as unknown as uPlot.AlignedData;
  }

  private hasData(def: SeriesDef): boolean {
    return (this.bufferOf(def.kind)?.length(def.id) ?? 0) > 0;
  }

  // ---- uPlot -------------------------------------------------------------

  private buildOptions(
    lib: UPlotCtor,
    look: Look,
    width: number,
    height: number,
  ): uPlot.Options {
    const { k } = look;
    const palette = look.dark ? CHART_PALETTE.dark : CHART_PALETTE.light;
    const fontPx = graphFontPx(look.textScale);
    const font = `${Math.round(fontPx * k)}px ${FONT}`;
    const outside = graphShortLabels(look.textScale);
    // Half of "0:00" is about 1.1 times the text size.
    const timeRoom: uPlot.PaddingSide = (_u, side, withAxes) =>
      (outside ? (withAxes[side] ? 0 : 1.25) : 1) * fontPx * k;
    const identity: uPlot.Scale.Range = (_u, min, max) => [min, max];
    const scales: uPlot.Scales = {
      x: { time: false, auto: false, range: identity },
    };
    for (const axisId of this.layout.axes) {
      scales[axisId] = { auto: false, range: identity };
    }
    const owners = (axisId: AxisId): SeriesDef[] => {
      const onAxis = this.layout.drawn.filter((d) => d.axisId === axisId);
      return [
        ...onAxis.filter((d) => d.kind === 'live'),
        ...onAxis.filter((d) => d.kind === 'reference'),
      ];
    };
    // Water dispensed flow is a guest on the scale's flow axis: while the
    // scale delivers flow, even hidden, the axis keeps the flow colour.
    const host = (d: SeriesDef): boolean =>
      d.id !== 'waterDispensedFlowSecond' && this.drawnOrAwaited(d);
    /** The first series drawn on the axis, whose colour and unit it takes. */
    const ownerOf = (axisId: AxisId): SeriesDef | undefined => {
      const all = owners(axisId);
      const shown = all.filter((d) => !this.hidden.has(d.id));
      return (
        shown.find(host) ??
        all.find(host) ??
        shown.find((d) => this.drawnOrAwaited(d)) ??
        shown[0] ??
        all[0]
      );
    };
    const colourOf = (axisId: AxisId) => (): string => {
      if (look.ink) {
        return look.ink;
      }
      const owner = ownerOf(axisId);
      const colour = owner ? seriesColour(owner, look.dark) : palette.text;
      return look.ground
        ? readableLine(colour, look.ground, VALUE_CONTRAST)
        : colour;
    };
    const live =
      look.liveAxes === undefined
        ? null
        : this.liveAxes(lib, look, (axisId) => ownerOf(axisId)?.unit ?? '');
    const axisPlugin =
      live ??
      insetAxesPlugin({
        axes: this.layout.axes.map((axisId, i) => ({
          index: i + 1,
          axisId,
          colour: colourOf(axisId),
        })),
        halo: look.ground,
        baseline: look.ink ?? palette.axis,
        font: FONT,
        fontPx,
        format: (value) => this.axisText(lib, value),
        k,
        outside,
        live: this.opts?.mode === 'live',
      });
    const linear = lib.paths.linear?.();
    const series: uPlot.Series[] = [
      {},
      ...this.layout.drawn.map((def): uPlot.Series => ({
        label: def.label,
        stroke: seriesColour(def, look.dark),
        width: (def.kind === 'reference' ? 1.5 : 2) * k,
        dash:
          def.dash?.map((length) => length * lib.pxRatio * k) ??
          (def.kind === 'reference' ? [6 * k, 4 * k] : undefined),
        points: { show: false },
        paths: this.options.showsGaps
          ? inParts(
              linear,
              () => this.bufferOf(def.kind)?.resumedAt(def.id) ?? [],
            )
          : linear,
        facets: [
          { scale: 'x', auto: false, sorted: 1 },
          { scale: def.axisId, auto: false },
        ],
      })),
    ];
    const axes: uPlot.Axis[] = [
      {
        scale: 'x',
        stroke: look.ink ?? palette.text,
        font,
        // Ticks, gap and text; as far apart as three digits and a colon need.
        size: live ? liveTimeHeight(fontPx) : (17 + fontPx) * k,
        space: Math.max(40, 3 * fontPx) * k,
        incrs: TIME_INCRS,
        grid: { show: false },
        ticks: {
          show: !live,
          stroke: look.ink ?? palette.axis,
          width: k,
          size: 5 * k,
        },
        // The live axes write start and end themselves, inside the plot width.
        values: live ? live.values : (_u, splits) => splits.map(formatSeconds),
      },
      ...this.layout.axes.map((axisId): uPlot.Axis => ({
        scale: axisId,
        side: insetSide(axisId) === 'left' ? 3 : 1,
        // Match the x-axis font so uPlot's setFontStyle does not switch
        // ctx.font between two different font descriptors on every frame.
        font,
        size: axisPlugin.size,
        space: Math.max(24, 1.7 * fontPx) * k,
        splits: live?.splits,
        grid: { show: false },
        ticks: { show: false },
        values: axisPlugin.values,
        // uPlot only initialises axes created visible; render() hides them.
        show: true,
      })),
    ];
    return {
      mode: 2,
      width,
      height,
      // Room for the half time label at either end and the top value; values
      // beside the plot give that room already.
      padding: live?.padding ?? [8 * k, timeRoom, 0, timeRoom],
      legend: { show: false },
      cursor: { show: false, drag: { x: false, y: false, setScale: false } },
      scales,
      series,
      axes,
      // Overlays draw last, so the cursor labels lie above the axis values.
      plugins: [axisPlugin.plugin, ...this.plugins.map((p) => p.hooks())],
    };
  }

  /** The axes of the running brew on screen, with the labels that it is to have. */
  private liveAxes(
    lib: UPlotCtor,
    { dark, textScale, liveAxes: margin }: Look,
    unitOf: (axisId: AxisId) => string,
  ): LiveAxes {
    const spec: LiveAxesSpec = {
      axes: this.layout.axes.map((axisId, i) => ({
        index: i + 1,
        axisId,
        unit: () => unitOf(axisId),
      })),
      ...LIVE_COLOURS[dark ? 'dark' : 'light'],
      font: FONT,
      fontPx: graphFontPx(textScale),
      margin,
      format: (value) => this.axisText(lib, value),
      formatTime: formatSeconds,
      short: graphShortLabels(textScale),
      target: () => this.stopMark() !== undefined,
    };
    const { pxRatio: ratio } = lib;
    return liveAxesPlugin(
      spec,
      this.options.labelsOutside
        ? new OutsideLabels({ ...spec, ratio, marks: () => this.axisMarks() })
        : undefined,
    );
  }

  private axisText(lib: UPlotCtor, value: number): string {
    return this.options.language
      ? numberText(value, this.options.language(), { max: 3 })
      : lib.fmtNum(value);
  }

  private stopMark(): ChartAnnotation | undefined {
    return this.annotations.find(({ id }) => id === 'target');
  }

  private axisMarks(): readonly ChartAnnotation[] {
    return marksOnAxis(this.annotations, this.live?.pauses ?? []);
  }

  /** Notes what the room beside the plot is for; true if that is another than in the frame before. */
  private updateRoom(): boolean {
    if (!this.options.labelsOutside) {
      return false;
    }
    const { figure, label } = this.stopMark() ?? {};
    const stop = [figure, label].join();
    const isOther = stop !== this.roomedStop;
    this.roomedStop = stop;
    return isOther;
  }

  /**
   * An axis shows when a shown series on it has data. The live graph shows
   * the axes of the series a device delivers before the first sample too,
   * and its first axis with a shown series in any case, so values and range
   * stand from the start, as the brew form always showed them.
   */
  private axisVisible(axisId: AxisId, ink: boolean): boolean {
    const live = this.opts?.mode === 'live';
    const shownOn = (id: AxisId): SeriesDef[] =>
      axisShown(id, ink)
        ? this.layout.drawn.filter(
            (d) => d.axisId === id && !this.hidden.has(d.id),
          )
        : [];
    const first =
      live && this.layout.axes.find((id) => shownOn(id).length > 0) === axisId;
    return shownOn(axisId).some((d) => first || this.drawnOrAwaited(d));
  }

  /** Whether a series has data, or is live and delivered by a connected device. */
  private drawnOrAwaited(def: SeriesDef): boolean {
    return (
      this.hasData(def) ||
      (this.opts?.mode === 'live' &&
        def.kind === 'live' &&
        this.awaited.has(def.id))
    );
  }

  /** Shows the series and axes that have something to show; true when an axis changed. */
  private applyVisibility(u: uPlot, ink = false): boolean {
    let axesChanged = false;
    this.layout.axes.forEach((axisId, i) => {
      const axis = u.axes[i + 1];
      const show = this.axisVisible(axisId, ink);
      if (axis.show !== show) {
        axis.show = show;
        axesChanged = true;
      }
    });
    this.layout.drawn.forEach((def, i) => {
      u.series[i + 1].show = !this.hidden.has(def.id) && this.hasData(def);
    });
    u.setScale('x', { min: this.xRange[0], max: this.xRange[1] });
    for (const [axisId, [min, max]] of this.yRanges) {
      u.setScale(axisId, { min, max });
    }
    return axesChanged;
  }

  private render(): void {
    const u = this.u;
    if (!u) {
      return;
    }
    this.prepare();
    this.applyOverlays(this.overlayState());
    const data = this.buildData();
    u.batch(() => {
      if (this.sizeDirty) {
        u.setSize(this.size);
        this.sizeDirty = false;
      }
      u.setData(data, false);
      const hasOtherAxes = this.applyVisibility(u);
      if (this.updateRoom() || hasOtherAxes) {
        u.redraw(false, true);
      }
    });
    this.stateDirty = false;
  }

  private applyOverlays(state: UplotOverlayState): void {
    for (const plugin of this.plugins) {
      plugin.apply(state);
    }
  }

  private overlayState(): UplotOverlayState {
    const drawn = this.layout.drawn;
    return {
      cursor: this.cursor,
      cut: this.cut,
      annotations: this.axisMarks(),
      labelsOutside: this.options.labelsOutside && this.opts?.mode === 'live',
      dark: this.dark,
      mode: this.opts?.mode ?? 'static',
      textScale: this.textScale,
      scaleOf: (axisId) =>
        this.layout.axes.includes(axisId) ? axisId : undefined,
      seriesIndexOf: (seriesId, kind = 'live') => {
        const i = drawn.findIndex((d) => d.id === seriesId && d.kind === kind);
        return i < 0 ? undefined : i + 1;
      },
      defAt: (index) => drawn[index - 1],
      lastSample: (seriesId) => {
        const n = this.live?.length(seriesId) ?? 0;
        if (!this.live || n === 0) {
          return null;
        }
        const { t, y } = this.live.view(seriesId);
        return { t: t[n - 1], y: y[n - 1] };
      },
    };
  }
}
