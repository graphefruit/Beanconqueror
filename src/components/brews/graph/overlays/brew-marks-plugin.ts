import type uPlot from 'uplot';

import type { ChartAnnotation, MarkId } from '../brew-chart-port';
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
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/**
 * Where the marks and their labels go, in CSS pixels: an hline's label left
 * above its line, the label of a moment or range at the top, right of its
 * line (left of it near the right edge), in the first of three rows where it
 * covers no other label. Marks outside the plot are left out.
 */
export function placeMarks(
  marks: readonly ChartAnnotation[],
  plot: PlotArea,
  toX: (t: number) => number,
  toY: (mark: ChartAnnotation) => number | null,
  textWidth: (text: string) => number,
  k = 1,
): PlacedMark[] {
  const right = plot.left + plot.width;
  const bottom = plot.top + plot.height;
  // Labels start right of the weight values, so they cover none of them.
  const start = plot.left + (plot.inset ?? 0) + GAP * k;
  const h = LABEL_H * k;
  const width = (text: string): number => (textWidth(text) + 2 * PAD_X) * k;
  const placed: PlacedMark[] = [];
  for (const mark of marks) {
    const y = mark.kind === 'hline' ? toY(mark) : null;
    if (y === null || y < plot.top || y > bottom) {
      continue;
    }
    const label = {
      x: start,
      y: Math.max(plot.top, y - h - 2 * k),
      w: width(mark.label),
      h,
    };
    placed.push({ mark, x: plot.left, x2: right, y, label });
  }
  const vertical = marks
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
    .sort((a, b) => a.from - b.from);
  for (const { mark, from, to } of vertical) {
    const x = Math.max(plot.left, from);
    const x2 = Math.min(right, to);
    const w = width(mark.label);
    const lx =
      x + GAP * k + w > right ? x - GAP * k - w : Math.max(start, x + GAP * k);
    const boxes = Array.from({ length: ROWS }, (_, row) => ({
      x: lx,
      y: plot.top + (2 + row * (LABEL_H + 2)) * k,
      w,
      h,
    }));
    const label =
      boxes.find((box) => !placed.some((p) => overlaps(p.label, box))) ??
      boxes[0];
    placed.push({ mark, x, x2, y: plot.top, label });
  }
  return placed;
}

/** The tappable mark whose label, grown to TAP_SIZE, holds the point. */
export function hitMark(
  placed: readonly PlacedMark[],
  x: number,
  y: number,
): PlacedMark | null {
  return (
    placed.find((p) => {
      if (!p.mark.tappable) {
        return false;
      }
      const box = tapBox(p.label);
      return (
        x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h
      );
    }) ?? null
  );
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
  /** CSS pixels at scale 1, by text. */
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
    const max = u.scales['weight']?.max;
    const inset =
      weight?.show && typeof max === 'number'
        ? this.textWidth(u.ctx, String(Math.round(max)), ratio) + AXIS_GAP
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
      (text) => this.textWidth(u.ctx, text, ratio),
      state.k ?? 1,
    );
  }

  private textWidth(
    ctx: CanvasRenderingContext2D,
    text: string,
    ratio: number,
  ): number {
    let w = this.widths.get(text);
    if (w === undefined) {
      ctx.save();
      ctx.font = `${FONT_PX * ratio}px ${FONT}`;
      w = ctx.measureText(text).width / ratio;
      ctx.restore();
      this.widths.set(text, w);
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
    drawLabels(ctx, placed, look);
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

/** Ranges as one path, moments as rectangles, the stop weight dashed. */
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
  for (const p of placed.filter((p) => p.mark.kind === 'vline')) {
    ctx.fillRect(Math.round(p.x * r - line / 2), bbox.top, line, bbox.height);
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

/** Labels on a ground; a tappable one in the accent colour. */
function drawLabels(
  ctx: CanvasRenderingContext2D,
  placed: readonly PlacedMark[],
  { k, r, colours }: Look,
): void {
  ctx.fillStyle = colours.ground;
  for (const { label } of placed) {
    ctx.fillRect(label.x * r, label.y * r, label.w * r, label.h * r);
  }
  ctx.font = `${FONT_PX * k * r}px ${FONT}`;
  ctx.textBaseline = 'middle';
  // uPlot leaves the alignment of the last axis it drew on the context.
  ctx.textAlign = 'left';
  for (const { mark, label } of placed) {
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
