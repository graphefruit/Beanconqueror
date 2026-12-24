/**
 * Value axes drawn inside the plot, as Plotly placed them: weight at the left
 * edge, flow, pressure, temperature and water from the right edge inwards.
 * The axes take no width (uPlot `size: 0`), so the lines get the whole width
 * and showing or hiding an axis never moves the plot. At a large text size the
 * values would cover the lines, so they stand beside the plot instead, with at
 * most two columns on the right.
 */
import type uPlot from 'uplot';

import type { Box } from './brew-chart-port';
import { GRAPH_FONT_PX, TextWidths } from './graph-text';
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
/** Columns beside the plot on the right; more would squeeze the lines on a phone. */
const OUTSIDE_RIGHT = 2;
/**
 * From this many values on, they come from a picture of them while they stay
 * the same. Measured on a Pixel 2 XL with every device's axis shown: the
 * maximized live graph (58 values) lost far fewer frames that way; the brew
 * form's (24 values) lost more with a picture of the whole canvas and no fewer
 * with the strips, so below this it keeps its texts.
 */
const PICTURE_FROM = 40;
/** Axes whose values count up during a brew, past 99 g or ml. */
const COUNTING: readonly AxisId[] = ['weight', 'water'];
/** Their room: the widest of these, as digits differ in width. */
const HUNDREDS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

export function insetSide(axisId: AxisId): InsetSide {
  return axisId === 'weight' ? 'left' : 'right';
}

/** Position of an axis's column, counted from its edge inwards. */
export function insetRank(axisId: AxisId): number {
  const i = RIGHT_ORDER.indexOf(axisId);
  return i < 0 ? RIGHT_ORDER.length : i;
}

/** CSS px between columns at text size `fontPx`: grows with large text. */
export function columnGap(fontPx: number): number {
  return COLUMN_GAP_PX * Math.max(1, fontPx / GRAPH_FONT_PX);
}

/**
 * x of each column's text edge nearest `edge`, for columns given from the
 * edge on, leftwards for `toward` 'right' (texts right-aligned at it),
 * rightwards for 'left' (left-aligned).
 */
export function insetColumns(
  widths: readonly number[],
  edge: number,
  toward: InsetSide,
  px: number,
  gap: number,
): number[] {
  const step = toward === 'right' ? -1 : 1;
  let x = edge + step * EDGE_PX * px;
  return widths.map((width) => {
    const at = x;
    x += step * (width + gap * px);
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
  /** Values beside the plot instead of over its lines. */
  outside: boolean;
  /**
   * A running brew: the columns of the axes that count up keep room for
   * three digits from the start.
   */
  live: boolean;
}

/**
 * The plugin draws the values; `values` goes into every inset uPlot axis, so
 * uPlot still picks the splits but draws no text of its own, and `size` gives
 * each axis the room its values take beside the plot (none inside). One
 * instance belongs to one chart.
 */
export function insetAxesPlugin(spec: InsetAxesSpec): {
  plugin: uPlot.Plugin;
  values: uPlot.Axis.DynamicValues;
  size: (u: uPlot, values: unknown, axisIdx: number) => number;
} {
  const splitsOf = new Map<number, number[]>();
  /** Widest value per axis and font so far, in canvas px. */
  const widest = new Map<string, number>();
  const textWidths = new TextWidths();
  const gap = columnGap(spec.fontPx);
  const values: uPlot.Axis.DynamicValues = (_u, splits, axisIdx) => {
    splitsOf.set(axisIdx, splits);
    return splits.map((): string | null => null);
  };
  /** The axes that show values on `side`, from the edge on. */
  const labelled = (u: uPlot, side: InsetSide): InsetAxis[] =>
    spec.axes
      .filter(
        (a) =>
          insetSide(a.axisId) === side &&
          u.axes[a.index]?.show &&
          Number.isFinite(u.scales[a.axisId]?.min) &&
          splitsOf.has(a.index),
      )
      .sort((a, b) => insetRank(a.axisId) - insetRank(b.axisId))
      .slice(0, spec.outside && side === 'right' ? OUTSIDE_RIGHT : undefined);
  const fontOf = (px: number): string =>
    `${Math.round(spec.fontPx * px)}px ${spec.font}`;
  const axisSize = (u: uPlot, _values: unknown, axisIdx: number): number => {
    const axis = spec.axes.find((a) => a.index === axisIdx);
    if (!spec.outside || !axis) {
      return 0;
    }
    const rank = labelled(u, insetSide(axis.axisId)).indexOf(axis);
    if (rank < 0) {
      return 0;
    }
    const ratio = pixelRatio(u);
    const ctx = u.ctx;
    ctx.save();
    ctx.font = fontOf(spec.k * ratio);
    // Only grows: a live scale that changes its values must not move the
    // plot, its lines and marks back and forth, nor once at 100 g.
    const reserved =
      spec.live && COUNTING.includes(axis.axisId)
        ? Math.max(...HUNDREDS.map((v) => textWidths.of(ctx, spec.format(v))))
        : 0;
    const key = `${axisIdx}|${ctx.font}`;
    const width = Math.max(
      reserved,
      widest.get(key) ?? 0,
      ...(splitsOf.get(axisIdx) ?? []).map((v) =>
        textWidths.of(ctx, spec.format(v)),
      ),
    );
    ctx.restore();
    widest.set(key, width);
    // The first column keeps the edge distance before it, every column a gap
    // after it, so the outermost one does not touch the canvas edge.
    return width / ratio + ((rank === 0 ? EDGE_PX : 0) + gap) * spec.k;
  };
  /** The values a frame shows on each side, from the edge on. */
  const columnsOf = (u: uPlot, px: number) => {
    const { top, height } = u.bbox;
    const plot = { top, bottom: top + height };
    return (['left', 'right'] as const).map((side) => ({
      side,
      columns: labelled(u, side).map((a) => ({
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
    ctx.font = fontOf(px);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = spec.halo ?? 'transparent';
    for (const { side, columns } of sides) {
      const widths = columns.map((c) =>
        Math.max(0, ...c.labels.map((l) => textWidths.of(ctx, l.text))),
      );
      const edge = side === 'right' ? bbox.left + bbox.width : bbox.left;
      // Inside, a column runs from the edge into the plot; beside it, away.
      const toward: InsetSide =
        spec.outside === (side === 'left') ? 'right' : 'left';
      const xs = insetColumns(widths, edge, toward, px, gap);
      const last = xs.length - 1;
      if (last >= 0) {
        // The halo reaches 1.5 px past the text.
        reach[side] = Math.abs(xs[last] - edge) + widths[last] + 2 * px;
      }
      ctx.textAlign = toward;
      ctx.textBaseline = 'middle';
      columns.forEach((column, i) => {
        ctx.fillStyle = column.colour;
        for (const label of column.labels) {
          const w = textWidths.of(ctx, label.text);
          boxes.push({
            x: (toward === 'left' ? xs[i] : xs[i] - w) / ratio,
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
    const plotRight = u.bbox.left + u.bbox.width;
    // Beside the plot the strips run to the canvas edges.
    const left = spec.outside ? 0 : Math.floor(u.bbox.left);
    const right = Math.floor(spec.outside ? plotRight : plotRight - inRight);
    const leftEnd = spec.outside ? u.bbox.left : u.bbox.left + inLeft;
    const strips = [
      [left, inLeft > 0 ? Math.ceil(leftEnd) - left : 0],
      [right, inRight > 0 ? width - right : 0],
    ];
    for (const [x, w] of strips) {
      if (w > 0) {
        ctx.drawImage(picture.canvas, x, 0, w, height, x, 0, w, height);
      }
    }
  };
  // Under the lines, just outside the plot, so a line at zero stays visible.
  const drawAxes = (u: uPlot): void =>
    strokeAxisLines(
      u,
      spec.baseline,
      Math.max(1, Math.round(spec.k * pixelRatio(u))),
      false,
    );
  return { plugin: { hooks: { drawAxes, draw } }, values, size: axisSize };
}

/**
 * The value axis from the top of the plot down to the base line, just outside
 * the plot so a line at zero stays visible, and with `right` a second one at
 * the right edge; `width` in canvas px.
 */
export function strokeAxisLines(
  u: uPlot,
  colour: string,
  width: number,
  right: boolean,
): void {
  const ctx = u.ctx;
  const top = Math.round(u.bbox.top);
  const left = Math.round(u.bbox.left) - width / 2;
  const bottom = Math.round(u.bbox.top + u.bbox.height) + width / 2;
  const end = Math.round(u.bbox.left + u.bbox.width);
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  // uPlot leaves the dash of the last line of the frame before on the context.
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, bottom);
  if (right) {
    ctx.lineTo(end + width / 2, bottom);
    ctx.lineTo(end + width / 2, top);
  } else {
    ctx.lineTo(end, bottom);
  }
  ctx.stroke();
  ctx.restore();
}
