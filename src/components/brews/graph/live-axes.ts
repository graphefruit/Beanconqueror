/**
 * Axes of the running brew graph on screen: at most two value axes, weight on
 * the left and one on the right, whose values the LiveLabels write. The time
 * axis names only its start and end, inside the plot's width, so neither is
 * cut off at the screen edge. Further curves are drawn on their own scale
 * without values. All text is in the secondary text colour: the unit tells the
 * axes apart, and a curve colour lowered to stay readable would fade the values.
 */
import type uPlot from 'uplot';

import { strokeAxisLines } from './inset-axes';
import { MARK_COLOURS } from './overlays/brew-marks-plugin';
import { pixelRatio } from './overlays/uplot-plugin';
import type { AxisId } from './series-def';

/**
 * Text in the secondary text colour, as the marks; the base line as light
 * as the app's other hairlines that carry no meaning of their own.
 */
export const LIVE_COLOURS = {
  light: { text: MARK_COLOURS.light.line, baseline: 'rgba(33,25,20,0.28)' },
  dark: { text: MARK_COLOURS.dark.line, baseline: 'rgba(234,217,196,0.35)' },
} as const;

/** The page margin the header values align with, as head and bar do. */
export const LIVE_MARGIN_PX = 16;

/** The page gutter at `el` in CSS px: 16, or 24 on a tablet. */
export function liveMargin(el: Element): number {
  const gutter = parseFloat(
    getComputedStyle(el).getPropertyValue('--bq-gutter'),
  );
  return Number.isFinite(gutter) ? gutter : LIVE_MARGIN_PX;
}
/**
 * Room beside the plot for the middle and zero values, three digits, kept
 * whether an axis shows or not, so the plot never moves during a brew.
 */
export const SIDE_ROOM_PX = { left: 32, right: 36 } as const;
/** Between a value and the plot edge. */
export const EDGE_PX = 4;
/** Between the header values or the time labels and the plot. */
export const HEADER_GAP_PX = 6;
const TIME_GAP_PX = 4;
/** Height of a line of the graph's text, as a multiple of its size. */
export const LINE = 1.3;
/** The axes the right side takes, first shown first; custom axes after them. */
const RIGHT_ORDER: readonly AxisId[] = [
  'pressure',
  'flow',
  'temperature',
  'water',
];

export type LiveSide = 'left' | 'right';

/** Which of the shown axes write values: weight left, one other right. */
export function liveAxisPicks(
  shown: readonly AxisId[],
): Partial<Record<LiveSide, AxisId>> {
  const rank = (id: AxisId): number => {
    const i = RIGHT_ORDER.indexOf(id);
    return i < 0 ? RIGHT_ORDER.length : i;
  };
  const right = shown
    .filter((id) => id !== 'weight')
    .sort((a, b) => rank(a) - rank(b))[0];
  const picks: Partial<Record<LiveSide, AxisId>> = {};
  if (shown.includes('weight')) {
    picks.left = 'weight';
  }
  if (right) {
    picks.right = right;
  }
  return picks;
}

/** Zero, middle and highest value of a scale. */
export function liveSplits(min: number, max: number): number[] {
  return [min, (min + max) / 2, max];
}

/** CSS px from the canvas edge to the plot on `side`. */
export function liveSidePadding(
  side: LiveSide,
  short: boolean,
  margin = LIVE_MARGIN_PX,
): number {
  return margin + (short ? 0 : SIDE_ROOM_PX[side]);
}

/** CSS px above the plot for the row of the highest values. */
export function liveHeaderHeight(fontPx: number): number {
  return fontPx * LINE + HEADER_GAP_PX + 2;
}

/** CSS px below the plot for the time labels. */
export function liveTimeHeight(fontPx: number): number {
  return fontPx * LINE + TIME_GAP_PX + 2;
}

export interface LiveAxis {
  /** uPlot axis index; its scale is the axis id. */
  index: number;
  axisId: AxisId;
  /** Asked at every draw, as the series shown on the axis may change. */
  unit: () => string;
}

/** An axis that writes values, and its zero, middle and highest one. */
export interface LiveValues {
  readonly axis: LiveAxis;
  readonly splits: readonly number[];
}

export type LiveSides = Readonly<Partial<Record<LiveSide, LiveValues>>>;

/** How the values are written, and the room that they take. */
export interface LiveLabels {
  /** CSS px from the canvas edge to the plot on `side`, asked whenever the axes are laid out. */
  padding(u: uPlot, side: LiveSide): number;
  /** Font, colour and baseline are set, and found again as they were. */
  draw(u: uPlot, sides: LiveSides): void;
}

export interface LiveAxesSpec {
  axes: readonly LiveAxis[];
  /** Colour of all values and time labels. */
  text: string;
  baseline: string;
  font: string;
  /** Text size in CSS px. */
  fontPx: number;
  /** The page gutter in CSS px. */
  margin: number;
  format: (value: number) => string;
  formatTime: (sec: number) => string;
  /** Only the highest values, at a large text size. */
  short: boolean;
  /** Whether a stop weight is drawn; asked at every draw. */
  target: () => boolean;
}

/**
 * Each axis has its highest value with the unit in a row above the plot, at the
 * page margin, and its middle and zero beside the plot, so no value covers a
 * line. At a large text size only the highest values stand and the lines keep
 * the whole width, and while the stop weight stands there it takes the place of
 * the highest weight.
 */
function labelsInRow(spec: LiveAxesSpec): LiveLabels {
  return {
    padding: (_u, side) => liveSidePadding(side, spec.short, spec.margin),
    draw: (u, { left, right }) => {
      // At a large text size the short stop label stands in the weight's place.
      if (left && !(spec.short && spec.target())) {
        drawSide(u, 'left', left.axis, left.splits, spec);
      }
      if (right) {
        drawSide(u, 'right', right.axis, right.splits, spec);
      }
    },
  };
}

/**
 * The highest value with its unit above the plot at the margin; unless
 * `short`, the others beside the plot, facing it.
 */
function drawSide(
  u: uPlot,
  side: LiveSide,
  axis: LiveAxis,
  splits: readonly number[],
  spec: LiveAxesSpec,
): void {
  const ctx = u.ctx;
  const px = pixelRatio(u);
  const { left, top, width } = u.bbox;
  const highest = spec.format(splits[splits.length - 1]);
  const unit = axis.unit();
  const margin = spec.margin * px;
  ctx.textAlign = side;
  ctx.fillText(
    unit ? `${highest} ${unit}` : highest,
    side === 'left' ? margin : ctx.canvas.width - margin,
    top - (HEADER_GAP_PX + (spec.fontPx * LINE) / 2) * px,
  );
  if (spec.short) {
    return;
  }
  ctx.textAlign = side === 'left' ? 'right' : 'left';
  const x = side === 'left' ? left - EDGE_PX * px : left + width + EDGE_PX * px;
  for (const v of splits.slice(0, -1)) {
    ctx.fillText(spec.format(v), x, u.valToPos(v, axis.axisId, true));
  }
}

/** Start and end of the time axis below the plot, inside its width. */
function drawTime(u: uPlot, spec: LiveAxesSpec): void {
  const { min, max } = u.scales.x ?? {};
  if (typeof min !== 'number' || typeof max !== 'number') {
    return;
  }
  const ctx = u.ctx;
  const { left, top, width, height } = u.bbox;
  const y =
    top + height + (TIME_GAP_PX + (spec.fontPx * LINE) / 2) * pixelRatio(u);
  ctx.textAlign = 'left';
  ctx.fillText(spec.formatTime(min), left, y);
  ctx.textAlign = 'right';
  ctx.fillText(spec.formatTime(max), left + width, y);
}

/** What the options of uPlot take from the live axes. */
export interface LiveAxes {
  readonly plugin: uPlot.Plugin;
  /** This and `splits` go into every value axis, so uPlot draws no text of its own. */
  readonly values: uPlot.Axis.DynamicValues;
  readonly splits: uPlot.Axis.Splits;
  /** The axes take no width: the room beside the plot is `padding`. */
  readonly size: 0;
  readonly padding: uPlot.Padding;
}

export function liveAxesPlugin(
  spec: LiveAxesSpec,
  labels: LiveLabels = labelsInRow(spec),
): LiveAxes {
  const splitsOf = new Map<number, number[]>();
  const values: uPlot.Axis.DynamicValues = (_u, splits, axisIdx) => {
    splitsOf.set(axisIdx, splits);
    return splits.map((): string | null => null);
  };
  const splits: uPlot.Axis.Splits = (_u, _axisIdx, min, max) =>
    liveSplits(min, max);
  /** Which of the shown axes write values on each side. */
  const sidesOf = (u: uPlot): LiveSides => {
    const shown = spec.axes.filter(
      (a) =>
        u.axes[a.index]?.show &&
        Number.isFinite(u.scales[a.axisId]?.min) &&
        splitsOf.get(a.index)?.length,
    );
    const picks = liveAxisPicks(shown.map((a) => a.axisId));
    const valuesOn = (side: LiveSide): LiveValues | undefined => {
      const axis = shown.find((a) => a.axisId === picks[side]);
      return axis && { axis, splits: splitsOf.get(axis.index) };
    };
    return { left: valuesOn('left'), right: valuesOn('right') };
  };
  const draw = (u: uPlot): void => {
    const font = `${Math.round(spec.fontPx * pixelRatio(u))}px ${spec.font}`;
    u.ctx.save();
    // Avoid re-assigning ctx.font on every frame when uPlot already applied
    // the same font: Blink re-parses and re-resolves fallback fonts on write.
    if (u.ctx.font !== font) {
      u.ctx.font = font;
    }
    u.ctx.textBaseline = 'middle';
    u.ctx.fillStyle = spec.text;
    labels.draw(u, sidesOf(u));
    drawTime(u, spec);
    u.ctx.restore();
  };
  // Under the lines; uPlot has asked `values` for this frame's splits by now.
  const drawAxes = (u: uPlot): void =>
    strokeAxisLines(
      u,
      spec.baseline,
      Math.max(1, Math.round(pixelRatio(u))),
      sidesOf(u).right !== undefined,
    );
  return {
    plugin: { hooks: { drawAxes, draw } },
    values,
    splits,
    size: 0,
    padding: [
      liveHeaderHeight(spec.fontPx),
      (u) => labels.padding(u, 'right'),
      0,
      (u) => labels.padding(u, 'left'),
    ],
  };
}
