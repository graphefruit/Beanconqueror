/**
 * Value axes drawn inside the plot, as Plotly placed them: weight at the left
 * edge, flow, pressure, temperature and water from the right edge inwards.
 * The axes take no width (uPlot `size: 0`), so the lines get the whole width
 * and showing or hiding an axis never moves the plot.
 */
import type uPlot from 'uplot';

import type { Box } from './brew-chart-port';
import { TextWidths } from './graph-text';
import { pixelRatio } from './overlays/uplot-plugin';
import type { AxisId } from './series-def';

export type InsetSide = 'left' | 'right';

/** Right columns from the edge inwards; custom axes follow in their own order. */
const RIGHT_ORDER: readonly AxisId[] = [
  'flow',
  'pressure',
  'temperature',
  'water',
];
/** CSS pixels between the edge and the first column, and between columns. */
const EDGE_PX = 4;
const COLUMN_GAP_PX = 6;
/**
 * From this many values on, they come from a picture of them while they stay
 * the same. Measured on a Pixel 2 XL with every device's axis shown: the
 * maximized live graph (58 values) lost far fewer frames that way; the brew
 * form's (24 values) lost more with a picture of the whole canvas and no fewer
 * with the strips, so below this it keeps its texts.
 */
const PICTURE_FROM = 40;

export function insetSide(axisId: AxisId): InsetSide {
  return axisId === 'weight' ? 'left' : 'right';
}

/** Position of an axis's column, counted from its edge inwards. */
export function insetRank(axisId: AxisId): number {
  const i = RIGHT_ORDER.indexOf(axisId);
  return i < 0 ? RIGHT_ORDER.length : i;
}

/**
 * x of each column's outer text edge, for columns given from the edge
 * inwards: right columns are right-aligned at it, left ones left-aligned.
 */
export function insetColumns(
  widths: readonly number[],
  edge: number,
  side: InsetSide,
  px: number,
): number[] {
  const inward = side === 'right' ? -1 : 1;
  let x = edge + inward * EDGE_PX * px;
  return widths.map((width) => {
    const at = x;
    x += inward * (width + COLUMN_GAP_PX * px);
    return at;
  });
}

/**
 * Where a value's text of height `size` stands: centred on the height it
 * marks (baseline middle), kept inside the plot.
 */
export function labelY(
  pos: number,
  plot: { top: number; bottom: number },
  size: number,
): number {
  const half = size / 2;
  return Math.min(Math.max(pos, plot.top + half), plot.bottom - half);
}

/**
 * The colour of the first ground behind `el`, the card or page the clear
 * canvas sits on; null when nothing behind it has one.
 */
export function groundOf(el: Element | null): string | null {
  for (let node = el; node; node = node.parentElement) {
    // ion-content paints its ground on an element inside its shadow root.
    const painted =
      node.shadowRoot?.getElementById('background-content') ?? node;
    const colour = getComputedStyle(painted).backgroundColor;
    if (colour && colour !== 'transparent' && !/[,/]\s*0\)$/.test(colour)) {
      return colour;
    }
  }
  return null;
}

/** The boxes of the values each chart drew last, in CSS pixels. */
const drawnValues = new WeakMap<uPlot, Box[]>();

/** Where the values of `u` stand, in CSS pixels; none before it drew. */
export function valueBoxes(u: uPlot): readonly Box[] {
  return drawnValues.get(u) ?? [];
}

export interface InsetAxis {
  /** uPlot axis index; its scale is the axis id. */
  index: number;
  axisId: AxisId;
  /** Asked at every draw, as the series shown on the axis may change. */
  colour: () => string;
}

export interface InsetAxesSpec {
  axes: readonly InsetAxis[];
  /**
   * Halo in the colour of the ground, so a line under a value does not strike
   * it through; none on a clear picture.
   */
  halo: string | null;
  /** Colour of the x and y base lines along the bottom and left plot edge. */
  baseline: string;
  font: string;
  /** Text size in CSS px at k 1. */
  fontPx: number;
  format: (value: number) => string;
  k: number;
}

/**
 * The plugin draws the values; `values` goes into every inset uPlot axis, so
 * uPlot still picks the splits but draws no text of its own. One instance
 * belongs to one chart.
 */
export function insetAxesPlugin(spec: InsetAxesSpec): {
  plugin: uPlot.Plugin;
  values: uPlot.Axis.DynamicValues;
} {
  const splitsOf = new Map<number, number[]>();
  const textWidths = new TextWidths();
  const values: uPlot.Axis.DynamicValues = (_u, splits, axisIdx) => {
    splitsOf.set(axisIdx, splits);
    return splits.map((): string | null => null);
  };
  /** The values a frame shows on each side, from the edge inwards. */
  const columnsOf = (u: uPlot, px: number) => {
    const { top, height } = u.bbox;
    const plot = { top, bottom: top + height };
    return (['left', 'right'] as const).map((side) => ({
      side,
      columns: spec.axes
        .filter(
          (a) =>
            insetSide(a.axisId) === side &&
            u.axes[a.index]?.show &&
            Number.isFinite(u.scales[a.axisId]?.min) &&
            splitsOf.has(a.index),
        )
        .sort((a, b) => insetRank(a.axisId) - insetRank(b.axisId))
        .map((a) => ({
          colour: a.colour(),
          labels: (splitsOf.get(a.index) ?? []).map((v) => ({
            text: spec.format(v),
            y: labelY(u.valToPos(v, a.axisId, true), plot, spec.fontPx * px),
          })),
        })),
    }));
  };
  /**
   * Draws the values of `u` on `ctx` and keeps where they stand; returns how
   * far they reach in from each plot edge.
   */
  const paint = (
    ctx: CanvasRenderingContext2D,
    u: uPlot,
    sides: ReturnType<typeof columnsOf>,
    px: number,
  ): Record<InsetSide, number> => {
    const bbox = u.bbox;
    const ratio = pixelRatio(u);
    const boxes: Box[] = [];
    const reach = { left: 0, right: 0 };
    const size = spec.fontPx * px;
    ctx.save();
    ctx.font = `${Math.round(size)}px ${spec.font}`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = spec.halo ?? 'transparent';
    for (const { side, columns } of sides) {
      const widths = columns.map((c) =>
        Math.max(0, ...c.labels.map((l) => textWidths.of(ctx, l.text))),
      );
      const edge = side === 'right' ? bbox.left + bbox.width : bbox.left;
      const xs = insetColumns(widths, edge, side, px);
      const last = xs.length - 1;
      if (last >= 0) {
        // The halo reaches 1.5 px past the text.
        reach[side] = Math.abs(xs[last] - edge) + widths[last] + 2 * px;
      }
      ctx.textAlign = side;
      ctx.textBaseline = 'middle';
      columns.forEach((column, i) => {
        ctx.fillStyle = column.colour;
        for (const label of column.labels) {
          const w = textWidths.of(ctx, label.text);
          boxes.push({
            x: (side === 'left' ? xs[i] : xs[i] - w) / ratio,
            y: (label.y - size / 2) / ratio,
            w: w / ratio,
            h: size / ratio,
          });
          if (spec.halo) {
            ctx.strokeText(label.text, xs[i], label.y);
          }
          ctx.fillText(label.text, xs[i], label.y);
        }
      });
    }
    ctx.restore();
    drawnValues.set(u, boxes);
    return reach;
  };
  // Many values with their halo, drawn anew every frame, cost an older phone's
  // GPU more than the lines below them. A live graph's values rarely change,
  // so from their second frame on they come from a picture of the strips along
  // the plot edges that hold them; that copies less than the whole canvas and
  // lost no more frames.
  let lastKey = '';
  let picture: {
    key: string;
    canvas: HTMLCanvasElement;
    reach: Record<InsetSide, number>;
  } | null = null;
  const draw = (u: uPlot): void => {
    const ctx = u.ctx;
    const px = spec.k * pixelRatio(u);
    const sides = columnsOf(u, px);
    const count = sides
      .flatMap((s) => s.columns)
      .reduce((n, c) => n + c.labels.length, 0);
    if (count < PICTURE_FROM) {
      paint(ctx, u, sides, px);
      return;
    }
    const { width, height } = ctx.canvas;
    const key = JSON.stringify([width, height, px, u.bbox, sides]);
    if (key !== lastKey) {
      lastKey = key;
      paint(ctx, u, sides, px);
      return;
    }
    if (picture?.key !== key) {
      const canvas = picture?.canvas ?? document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const own = canvas.getContext('2d');
      if (!own) {
        paint(ctx, u, sides, px);
        return;
      }
      const reach = paint(own, u, sides, px);
      picture = { key, canvas, reach };
    }
    const { left: inLeft, right: inRight } = picture.reach;
    const left = Math.floor(u.bbox.left);
    const right = Math.floor(u.bbox.left + u.bbox.width - inRight);
    const strips = [
      [left, inLeft > 0 ? Math.ceil(u.bbox.left + inLeft) - left : 0],
      [right, inRight > 0 ? width - right : 0],
    ];
    for (const [x, w] of strips) {
      if (w > 0) {
        ctx.drawImage(picture.canvas, x, 0, w, height, x, 0, w, height);
      }
    }
  };
  // Under the lines, just outside the plot, so a line at zero stays visible.
  const drawAxes = (u: uPlot): void => {
    const ctx = u.ctx;
    const width = Math.max(1, Math.round(spec.k * pixelRatio(u)));
    const left = Math.round(u.bbox.left) - width / 2;
    const bottom = Math.round(u.bbox.top + u.bbox.height) + width / 2;
    ctx.save();
    ctx.strokeStyle = spec.baseline;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(left, Math.round(u.bbox.top));
    ctx.lineTo(left, bottom);
    ctx.lineTo(Math.round(u.bbox.left + u.bbox.width), bottom);
    ctx.stroke();
    ctx.restore();
  };
  return { plugin: { hooks: { drawAxes, draw } }, values };
}
