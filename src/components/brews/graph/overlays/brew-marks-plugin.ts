import type uPlot from 'uplot';

import type { ChartAnnotation, MarkId } from '../brew-chart-port';
import { graphFontPx, graphShortLabels } from '../graph-text';
import { valueBoxes } from '../inset-axes';
import {
  pixelRatio,
  type UplotOverlayPlugin,
  type UplotOverlayState,
} from './uplot-plugin';

/**
 * CSS pixels at scale 1. The graph's text size sets the scale, so the
 * labels, their padding and gaps grow with it.
 */
const FONT_PX = 11;
const PAD_X = 4;
const LABEL_H = 15;
const GAP = 6;
/** Edge and gap of the weight values (inset-axes.ts). */
const AXIS_GAP = 10;
/** Smallest tap target around a tappable label. */
export const TAP_SIZE = 44;
const FONT = '-apple-system, Roboto, sans-serif';

/**
 * Line, label and range colours: the secondary text and the text accent of
 * the app (_bq-mode-colours.scss) on the graph's ground.
 */
export const MARK_COLOURS = {
  light: {
    line: '#4a382c',
    accent: '#9e2d45',
    range: 'rgba(74,56,44,0.12)',
    ground: 'rgba(255,255,255,0.85)',
  },
  dark: {
    line: '#e1d1bf',
    accent: '#ff7a88',
    range: 'rgba(225,209,191,0.14)',
    ground: 'rgba(42,33,26,0.85)',
  },
} as const;

function font(bold: boolean, scale: number): string {
  return `${bold ? '600 ' : ''}${FONT_PX * scale}px ${FONT}`;
}

/** The water drop of the app's first drip button, 13 by 17 at (4, 1). */
const DROP_PATH =
  'M11.734,1.744a1.616,1.616,0,0,0-2.477,0C7.373,3.989,4,8.445,4,11.587a6.5,6.5,0,1,0,12.992,0C16.992,8.445,13.619,3.989,11.734,1.744Z';
let dropPath: Path2D | null = null;

/** The labels at a large text size: short forms, a symbol's label empty. */
export function shortMarks(
  marks: readonly ChartAnnotation[],
): ChartAnnotation[] {
  return marks.map((mark) => ({
    ...mark,
    label: mark.symbol ? '' : (mark.short ?? mark.label),
  }));
}

/** The plot area in CSS pixels. */
export interface PlotArea {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Width at the left kept free for the values of the weight axis. */
  inset?: number;
}

export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedMark {
  mark: ChartAnnotation;
  /** The line or the start of the range (CSS px). */
  x: number;
  /** End of a range. */
  x2: number;
  /** The line of an hline. */
  y: number;
  /** None where every place would cover a value or another label. */
  label?: LabelBox;
  /** The vertical line: a moment, or the end of a range. */
  line?: number;
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/** What the labels placed so far take, while the next one is placed. */
interface Layout {
  plot: PlotArea;
  right: number;
  k: number;
  /** Labels, a tappable one as its tap target. */
  taken: LabelBox[];
  /** y of the stop weight lines. */
  levels: number[];
  /** x of the vertical lines. */
  lines: number[];
  avoid: readonly LabelBox[];
}

interface Vertical {
  mark: ChartAnnotation;
  from: number;
  /** The line: the moment, or the end of a range. */
  to: number;
}

/** Moments and ranges in the plot, a tappable one first, then from the left. */
function verticals(
  marks: readonly ChartAnnotation[],
  plot: PlotArea,
  toX: (t: number) => number,
): Vertical[] {
  const right = plot.left + plot.width;
  return marks
    .filter((mark) => mark.kind !== 'hline')
    .map((mark) => {
      const from = toX(mark.t ?? 0);
      const to = mark.kind === 'range' ? toX(mark.t2 ?? 0) : from;
      return { mark, from, to };
    })
    .filter(({ mark, from, to }) =>
      mark.kind === 'range'
        ? to > plot.left && from < right
        : from >= plot.left && from <= right,
    )
    .sort(
      (a, b) =>
        Number(!!b.mark.tappable) - Number(!!a.mark.tappable) || a.to - b.to,
    );
}

/**
 * The places of a label at the x positions `xs`, by preference, lower, down
 * the whole plot: in rows, and just below a value, a label or the stop
 * weight line, so a label also fits between values.
 */
function spots(layout: Layout, xs: readonly number[], w: number): LabelBox[] {
  const { plot, right, k, avoid, taken, levels } = layout;
  const h = LABEL_H * k;
  const bottom = plot.top + plot.height;
  const ys = [
    ...[...avoid, ...taken].map((box) => box.y + box.h),
    ...levels,
  ].map((y) => y + 2 * k);
  for (let y = plot.top + 2 * k; y + h <= bottom; y += (LABEL_H + 2) * k) {
    ys.push(y);
  }
  const boxes: LabelBox[] = [];
  for (const y of ys.filter((y) => y + h <= bottom).sort((a, b) => a - b)) {
    for (const x of xs) {
      if (x >= plot.left && x + w <= right) {
        boxes.push({ x, y, w, h });
      }
    }
  }
  return boxes;
}

/**
 * The first place that covers no value, no other label and no line of
 * another mark or of the stop weight; else the first that covers no value
 * and no other label; else none.
 */
function labelAt(
  layout: Layout,
  { mark, from, to }: Vertical,
  w: number,
): LabelBox | undefined {
  const { taken, lines, levels, avoid } = layout;
  const grown = mark.tappable ? tapBox : (box: LabelBox): LabelBox => box;
  const free = (box: LabelBox): boolean =>
    !taken.some((t) => overlaps(t, grown(box))) &&
    !avoid.some((a) => overlaps(a, box));
  const clear = (box: LabelBox): boolean =>
    !lines.some((x) => x !== to && x > box.x && x < box.x + box.w) &&
    !levels.some((y) => y > box.y && y < box.y + box.h);
  const first = (xs: readonly number[]): LabelBox | undefined => {
    const boxes = spots(layout, xs, w);
    return boxes.find((box) => free(box) && clear(box)) ?? boxes.find(free);
  };
  const { k, plot, right } = layout;
  // Beside a line near the edge a wide label may not fit a narrow plot; then
  // it starts where its mark starts, or ends at the right edge.
  const label =
    first([to + GAP * k, to - GAP * k - w]) ??
    first([Math.max(plot.left, from), right - w]);
  if (label) {
    taken.push(grown(label));
  }
  return label;
}

/**
 * Where the marks and their labels go, in CSS pixels. An hline's label stands
 * left above its line, right of the weight values. The label of a moment, or
 * of a range at the line that ends it, stands at the top right of its line,
 * else left of it, else lower: first where it covers no other label, no line
 * of another mark or of the stop weight and no value in `avoid`; else where
 * it covers no other label and no value. Where it fits neither beside its
 * line, it starts at the start of its mark or ends at the right plot edge.
 * A label that finds no such place is left out, its line stays. A tappable label goes first and keeps its whole
 * tap target free of other labels. Marks outside the plot are left out.
 */
export function placeMarks(
  marks: readonly ChartAnnotation[],
  plot: PlotArea,
  toX: (t: number) => number,
  toY: (mark: ChartAnnotation) => number | null,
  textWidth: (text: string, bold: boolean) => number,
  k = 1,
  avoid: readonly LabelBox[] = [],
): PlacedMark[] {
  const right = plot.left + plot.width;
  const h = LABEL_H * k;
  const width = (mark: ChartAnnotation): number =>
    (textWidth(mark.label, !!mark.tappable) + 2 * PAD_X) * k;
  const placed: PlacedMark[] = [];
  const layout: Layout = {
    plot,
    right,
    k,
    taken: [],
    levels: [],
    lines: [],
    avoid,
  };
  for (const mark of marks) {
    const y = mark.kind === 'hline' ? toY(mark) : null;
    if (y === null || y < plot.top || y > plot.top + plot.height) {
      continue;
    }
    // Right of the weight values, so it covers none of them.
    const label = {
      x: plot.left + (plot.inset ?? 0) + GAP * k,
      y: Math.max(plot.top, y - h - 2 * k),
      w: width(mark),
      h,
    };
    const shown = !avoid.some((value) => overlaps(value, label));
    placed.push({ mark, x: plot.left, x2: right, y, ...(shown && { label }) });
    if (shown) {
      layout.taken.push(label);
    }
    layout.levels.push(y);
  }
  const vertical = verticals(marks, plot, toX);
  layout.lines = vertical
    .map(({ to }) => to)
    .filter((x) => x >= plot.left && x <= right);
  for (const v of vertical) {
    const label = labelAt(layout, v, width(v.mark));
    placed.push({
      mark: v.mark,
      x: Math.max(plot.left, v.from),
      x2: Math.min(right, v.to),
      y: plot.top,
      ...(label && { label }),
      ...(layout.lines.includes(v.to) ? { line: v.to } : {}),
    });
  }
  return placed;
}

/** The places of the marks alone, for a graph that has their labels around its plot. */
export function placeLines(
  marks: readonly ChartAnnotation[],
  plot: PlotArea,
  toX: (t: number) => number,
  toY: (mark: ChartAnnotation) => number | null,
): PlacedMark[] {
  const right = plot.left + plot.width;
  const bottom = plot.top + plot.height;
  const levels = marks
    .filter(({ kind }) => kind === 'hline')
    .map((mark) => ({ mark, x: plot.left, x2: right, y: toY(mark) }))
    .filter(({ y }) => y !== null && y >= plot.top && y <= bottom);
  const moments = verticals(marks, plot, toX).map(({ mark, from, to }) => ({
    mark,
    x: Math.max(plot.left, from),
    x2: Math.min(right, to),
    y: plot.top,
    ...(to >= plot.left && to <= right && { line: to }),
  }));
  return [...levels, ...moments];
}

/** A label grown to at least TAP_SIZE around its middle. */
export function tapBox(label: LabelBox): LabelBox {
  const w = Math.max(TAP_SIZE, label.w);
  const h = Math.max(TAP_SIZE, label.h);
  return {
    x: label.x - (w - label.w) / 2,
    y: label.y - (h - label.h) / 2,
    w,
    h,
  };
}

/**
 * The marks of a brew on the chart canvas, drawn in uPlot's draw hook, so
 * they cost no layout and an exported picture holds them: lines as
 * pixel-aligned rectangles, only the stop weight dashed, ranges as one path,
 * labels as text on a ground. A label's width is measured once per text.
 */
export class BrewMarksPlugin implements UplotOverlayPlugin {
  private state: UplotOverlayState | null = null;
  /** CSS pixels at scale 1, by weight and text. */
  private readonly widths = new Map<string, number>();
  private shortFor: readonly ChartAnnotation[] | null = null;
  private short: ChartAnnotation[] = [];

  public apply(state: UplotOverlayState): void {
    this.state = state;
  }

  public hooks(): uPlot.Plugin {
    return { hooks: { draw: [(u) => this.draw(u)] } };
  }

  /** Where the marks lie on `u`, in CSS pixels of its canvas. */
  public place(u: uPlot): PlacedMark[] {
    const state = this.state;
    if (!state || state.annotations.length === 0) {
      return [];
    }
    const ratio = pixelRatio(u);
    const { left, top, width, height } = u.bbox;
    const plot: PlotArea = {
      left: left / ratio,
      top: top / ratio,
      width: width / ratio,
      height: height / ratio,
    };
    const toX = (t: number): number => u.valToPos(t, 'x', true) / ratio;
    const toY = (mark: ChartAnnotation): number | null => {
      const scale = state.scaleOf(mark.axisId ?? 'weight');
      return scale && typeof u.scales[scale]?.min === 'number'
        ? u.valToPos(mark.y ?? 0, scale, true) / ratio
        : null;
    };
    if (state.labelsOutside) {
      return placeLines(state.annotations, plot, toX, toY);
    }
    const k = state.k ?? 1;
    const size = (k * graphFontPx(state.textScale)) / FONT_PX;
    const weight = u.axes.find((axis) => axis.scale === 'weight');
    const max = u.scales.weight?.max;
    // At a large text size the values stand beside the plot (inset axes),
    // in the live graph always.
    const inset =
      weight?.show &&
      typeof max === 'number' &&
      state.mode !== 'live' &&
      !graphShortLabels(state.textScale)
        ? this.textWidth(u.ctx, String(Math.round(max)), false, ratio) * size +
          AXIS_GAP * k
        : 0;
    return placeMarks(
      this.shown(state),
      { ...plot, inset },
      toX,
      toY,
      (text, bold) =>
        text ? this.textWidth(u.ctx, text, bold, ratio) : FONT_PX,
      size,
      valueBoxes(u),
    );
  }

  private shown(state: UplotOverlayState): readonly ChartAnnotation[] {
    if (!graphShortLabels(state.textScale)) {
      return state.annotations;
    }
    if (this.shortFor !== state.annotations) {
      this.shortFor = state.annotations;
      this.short = shortMarks(state.annotations);
    }
    return this.short;
  }

  private textWidth(
    ctx: CanvasRenderingContext2D,
    text: string,
    bold: boolean,
    ratio: number,
  ): number {
    const key = `${bold}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      ctx.save();
      ctx.font = font(bold, ratio);
      w = ctx.measureText(text).width / ratio;
      ctx.restore();
      this.widths.set(key, w);
    }
    return w;
  }

  private draw(u: uPlot): void {
    const placed = this.place(u);
    if (placed.length === 0) {
      return;
    }
    const k = this.state?.k ?? 1;
    const look: Look = {
      k,
      text: (k * graphFontPx(this.state?.textScale)) / FONT_PX,
      r: pixelRatio(u),
      colours: MARK_COLOURS[this.state?.dark ? 'dark' : 'light'],
      grounded: this.state?.mode !== 'live',
    };
    const { ctx, bbox } = u;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height);
    ctx.clip();
    drawLines(u, placed, look);
    drawLabels(ctx, placed, look);
    ctx.restore();
  }
}

interface Look {
  /** Size factor of a picture. */
  k: number;
  /** Size factor of the labels: the picture's and the text size's. */
  text: number;
  /** Canvas pixels per CSS pixel. */
  r: number;
  colours: (typeof MARK_COLOURS)['light' | 'dark'];
  /**
   * Labels on a ground; the live graph's stand free like its other texts,
   * placed clear of lines and values.
   */
  grounded: boolean;
}

/** Width of the line of a moment in canvas px, `k` as the size factor of a picture. */
export function markLineWidth(ratio: number, k = 1): number {
  return Math.max(1, Math.round(1.5 * k * ratio));
}

/**
 * Ranges as one path, moments and range ends as rectangles, the stop weight
 * dashed.
 */
function drawLines(u: uPlot, placed: readonly PlacedMark[], look: Look): void {
  const { k, r, colours } = look;
  const { ctx, bbox } = u;
  const ranges = placed.filter((p) => p.mark.kind === 'range');
  if (ranges.length > 0) {
    ctx.beginPath();
    for (const p of ranges) {
      ctx.rect(p.x * r, bbox.top, (p.x2 - p.x) * r, bbox.height);
    }
    ctx.fillStyle = colours.range;
    ctx.fill();
  }
  ctx.fillStyle = colours.line;
  const line = markLineWidth(r, k);
  for (const { line: x } of placed) {
    if (x !== undefined) {
      ctx.fillRect(Math.round(x * r - line / 2), bbox.top, line, bbox.height);
    }
  }
  const dashed = placed.filter((p) => p.mark.kind === 'hline');
  if (dashed.length > 0) {
    const width = Math.max(1, Math.round(k * r));
    ctx.strokeStyle = colours.line;
    ctx.lineWidth = width;
    ctx.setLineDash([4 * k * r, 3 * k * r]);
    ctx.beginPath();
    for (const p of dashed) {
      const y = Math.round(p.y * r) + (width % 2) / 2;
      ctx.moveTo(bbox.left, y);
      ctx.lineTo(bbox.left + bbox.width, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * Labels in the colour of the lines, on a ground where the look wants one; a
 * tappable one, text or symbol, in the accent colour, its text semibold.
 */
function drawLabels(
  ctx: CanvasRenderingContext2D,
  placed: readonly PlacedMark[],
  look: Look,
): void {
  const { text: k, r, colours } = look;
  const labelled = placed.filter(
    (p): p is PlacedMark & { label: LabelBox } => !!p.label,
  );
  if (look.grounded) {
    ctx.fillStyle = colours.ground;
    for (const { label: box } of labelled) {
      ctx.fillRect(box.x * r, box.y * r, box.w * r, box.h * r);
    }
  }
  ctx.textBaseline = 'middle';
  // uPlot leaves the alignment of the last axis it drew on the context.
  ctx.textAlign = 'left';
  for (const { mark, label } of labelled) {
    const y = (label.y + label.h / 2) * r;
    ctx.fillStyle = mark.tappable ? colours.accent : colours.line;
    if (!mark.label && mark.symbol) {
      drawDrop(ctx, (label.x + label.w / 2) * r, y, FONT_PX * k * r);
      continue;
    }
    ctx.font = font(!!mark.tappable, k * r);
    ctx.fillText(mark.label, (label.x + PAD_X * k) * r, y);
  }
}

/** The drop with its middle at x and y, `height` canvas px high, in the fill colour set. */
export function drawDrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
): void {
  dropPath ??= new Path2D(DROP_PATH);
  const s = height / 17;
  ctx.save();
  ctx.translate(x - 10.5 * s, y - 9.6 * s);
  ctx.scale(s, s);
  ctx.fill(dropPath);
  ctx.restore();
}

/** The tap box of a mark on `u` in CSS pixels of its canvas, or null. */
export function markTapBox(
  plugin: BrewMarksPlugin,
  u: uPlot,
  id: MarkId,
): LabelBox | null {
  const label = plugin
    .place(u)
    .find((p) => p.mark.id === id && p.mark.tappable)?.label;
  return label ? tapBox(label) : null;
}
