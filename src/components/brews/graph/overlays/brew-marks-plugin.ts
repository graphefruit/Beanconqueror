import type uPlot from 'uplot';

import type { ChartAnnotation, MarkId } from '../brew-chart-port';
import { valueBoxes } from '../inset-axes';
import {
  pixelRatio,
  type UplotOverlayPlugin,
  type UplotOverlayState,
} from './uplot-plugin';

/** CSS pixels at scale 1. */
const FONT_PX = 11;
const PAD_X = 4;
const LABEL_H = 15;
const GAP = 4;
const ROWS = 3;
/** Edge and gap of the weight values (inset-axes.ts). */
const AXIS_GAP = 10;
/** Smallest tap target around a tappable label. */
export const TAP_SIZE = 44;
const FONT = '-apple-system, Roboto, sans-serif';

/**
 * Line, label and range colours: the secondary text and the text accent of
 * the app (_bq-mode-colours.scss) on the graph's ground.
 */
const MARK_COLOURS = {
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
  label: LabelBox;
  /** The vertical line: a moment, or the end of a range. */
  line?: number;
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

function holds(box: LabelBox, x: number, y: number): boolean {
  return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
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
 * The places of a label at line `to`, by preference: right of it, left of
 * it, a row lower, down to 60 % of the plot and at least ROWS rows.
 */
function spots(layout: Layout, to: number, w: number): LabelBox[] {
  const { plot, right, k } = layout;
  const h = LABEL_H * k;
  const lowest = Math.max(
    plot.top + plot.height * 0.6,
    plot.top + (2 + ROWS * (LABEL_H + 2)) * k,
  );
  const boxes: LabelBox[] = [];
  for (let y = plot.top + 2 * k; y + h <= lowest; y += (LABEL_H + 2) * k) {
    for (const x of [to + GAP * k, to - GAP * k - w]) {
      if (x >= plot.left && x + w <= right) {
        boxes.push({ x, y, w, h });
      }
    }
  }
  return boxes;
}

/**
 * The first place that covers no other label, no line of another mark or of
 * the stop weight and no value; else the first that covers no other label.
 */
function labelAt(layout: Layout, { mark, to }: Vertical, w: number): LabelBox {
  const { taken, lines, levels, avoid, plot, k } = layout;
  const grown = mark.tappable ? tapBox : (box: LabelBox): LabelBox => box;
  const free = (box: LabelBox): boolean =>
    !taken.some((t) => overlaps(t, grown(box)));
  const clear = (box: LabelBox): boolean =>
    !lines.some((x) => x !== to && x > box.x && x < box.x + box.w) &&
    !levels.some((y) => y > box.y && y < box.y + box.h) &&
    !avoid.some((a) => overlaps(a, box));
  const boxes = spots(layout, to, w);
  const label = boxes.find((box) => free(box) && clear(box)) ??
    boxes.find(free) ??
    boxes[0] ?? {
      x: Math.max(plot.left, to - GAP * k - w),
      y: plot.top + 2 * k,
      w,
      h: LABEL_H * k,
    };
  taken.push(grown(label));
  return label;
}

/**
 * Where the marks and their labels go, in CSS pixels. An hline's label stands
 * left above its line, right of the weight values. The label of a moment, or
 * of a range at the line that ends it, stands at the top right of its line,
 * else left of it, else a row lower: first where it covers no other label,
 * no line of another mark or of the stop weight and no value in `avoid`;
 * else where it covers no other label. A tappable label goes first and keeps
 * its whole tap target free of other labels. Marks outside the plot are left
 * out.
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
    placed.push({ mark, x: plot.left, x2: right, y, label });
    layout.taken.push(label);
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
      label,
      ...(layout.lines.includes(v.to) ? { line: v.to } : {}),
    });
  }
  return placed;
}

/**
 * The tappable mark whose label, grown to TAP_SIZE, holds the point, unless
 * the point lies on the label of another mark.
 */
export function hitMark(
  placed: readonly PlacedMark[],
  x: number,
  y: number,
): PlacedMark | null {
  const hit =
    placed.find((p) => p.mark.tappable && holds(tapBox(p.label), x, y)) ?? null;
  return hit && placed.some((p) => p !== hit && holds(p.label, x, y))
    ? null
    : hit;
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
    const weight = u.axes.find((axis) => axis.scale === 'weight');
    const max = u.scales.weight?.max;
    const inset =
      weight?.show && typeof max === 'number'
        ? this.textWidth(u.ctx, String(Math.round(max)), false, ratio) +
          AXIS_GAP
        : 0;
    return placeMarks(
      state.annotations,
      {
        left: left / ratio,
        top: top / ratio,
        width: width / ratio,
        height: height / ratio,
        inset: inset * (state.k ?? 1),
      },
      (t) => u.valToPos(t, 'x', true) / ratio,
      (mark) => {
        const scale = state.scaleOf(mark.axisId ?? 'weight');
        return scale && typeof u.scales[scale]?.min === 'number'
          ? u.valToPos(mark.y ?? 0, scale, true) / ratio
          : null;
      },
      (text, bold) => this.textWidth(u.ctx, text, bold, ratio),
      state.k ?? 1,
      valueBoxes(u),
    );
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
    const look: Look = {
      k: this.state?.k ?? 1,
      r: pixelRatio(u),
      colours: MARK_COLOURS[this.state?.dark ? 'dark' : 'light'],
    };
    const { ctx, bbox } = u;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height);
    ctx.clip();
    drawLines(u, placed, look);
    drawLabels(ctx, placed, grounds(placed, valueBoxes(u)), look);
    ctx.restore();
  }
}

interface Look {
  /** Size factor of a picture. */
  k: number;
  /** Canvas pixels per CSS pixel. */
  r: number;
  colours: (typeof MARK_COLOURS)['light' | 'dark'];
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
  const line = Math.max(1, Math.round(1.5 * k * r));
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
 * The grounds under the labels, and under the axis values a label covers in
 * part, which are then left out rather than cut.
 */
export function grounds(
  placed: readonly PlacedMark[],
  values: readonly LabelBox[],
): LabelBox[] {
  const labels = placed.map((p) => p.label);
  return [
    ...labels,
    ...values.filter((value) => labels.some((l) => overlaps(l, value))),
  ];
}

/** Labels on a ground; a tappable one in the accent colour, semibold. */
function drawLabels(
  ctx: CanvasRenderingContext2D,
  placed: readonly PlacedMark[],
  ground: readonly LabelBox[],
  { k, r, colours }: Look,
): void {
  ctx.fillStyle = colours.ground;
  for (const box of ground) {
    ctx.fillRect(box.x * r, box.y * r, box.w * r, box.h * r);
  }
  ctx.textBaseline = 'middle';
  // uPlot leaves the alignment of the last axis it drew on the context.
  ctx.textAlign = 'left';
  for (const { mark, label } of placed) {
    ctx.font = font(!!mark.tappable, k * r);
    ctx.fillStyle = mark.tappable ? colours.accent : colours.line;
    ctx.fillText(
      mark.label,
      (label.x + PAD_X * k) * r,
      (label.y + label.h / 2) * r,
    );
  }
}

/** The tap box of a mark on `u` in CSS pixels of its canvas, or null. */
export function markTapBox(
  plugin: BrewMarksPlugin,
  u: uPlot,
  id: MarkId,
): LabelBox | null {
  const placed = plugin
    .place(u)
    .find((p) => p.mark.id === id && p.mark.tappable);
  return placed ? tapBox(placed.label) : null;
}
