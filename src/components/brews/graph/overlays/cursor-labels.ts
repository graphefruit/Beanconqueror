import type uPlot from 'uplot';

import type { Box } from '../brew-chart-port';
import { lowerBound } from '../flow-series-buffer';
import { graphFontPx, graphShortLabels, TextWidths } from '../graph-text';
import { valueBoxes } from '../inset-axes';
import {
  facetOf,
  pixelRatio,
  scaleOfSeries,
  type UplotOverlayPlugin,
  type UplotOverlayState,
} from './uplot-plugin';

/** Spacing of the labels at the cursor. */
export const LABEL_MIN_GAP = 28;
export const LABEL_EDGE = 15;
export const LABEL_OFFSET = 55;
export const FLIP_AT = 0.7;
const CURSOR_COLOUR = '#ff3b30';
const PAD_PX = 4;

/**
 * Index of the sample nearest to `t` whose value is finite, or -1. `xs` must
 * be sorted ascending.
 */
export function nearestSample(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  t: number,
): number {
  const n = Math.min(xs.length, ys.length);
  const finite = (i: number): boolean => Number.isFinite(ys[i]);
  let right = Math.min(lowerBound(xs, t), n);
  let left = right - 1;
  while (left >= 0 && !finite(left)) {
    left--;
  }
  while (right < n && !finite(right)) {
    right++;
  }
  if (left < 0) {
    return right < n ? right : -1;
  }
  if (right >= n) {
    return left;
  }
  return t - xs[left] <= xs[right] - t ? left : right;
}

/**
 * Label centres (same order as `targets`) at least `gap` apart, pushed
 * into [top, bottom]; closer together where the plot is too small for that gap.
 */
export function layoutLabels(
  targets: readonly number[],
  top: number,
  bottom: number,
  gap = LABEL_MIN_GAP,
): number[] {
  const minGap =
    targets.length > 1
      ? Math.min(gap, (bottom - top) / (targets.length - 1))
      : gap;
  const order = targets
    .map((_, i) => i)
    .sort((a, b) => targets[a] - targets[b]);
  const ys = order.map((i) => targets[i]);
  const n = ys.length;
  for (let i = 1; i < n; i++) {
    ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
  }
  if (n > 0 && ys[n - 1] > bottom) {
    ys[n - 1] = bottom;
    for (let i = n - 2; i >= 0; i--) {
      ys[i] = Math.min(ys[i], ys[i + 1] - minGap);
    }
  }
  if (n > 0 && ys[0] < top) {
    ys[0] = top;
    for (let i = 1; i < n; i++) {
      ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
    }
  }
  const result = new Array<number>(n);
  order.forEach((original, sorted) => (result[original] = ys[sorted]));
  return result;
}

/** Labels sit right of the cursor, left of it once it is past 70 % of the plot. */
export function labelSide(
  cursorX: number,
  plotLeft: number,
  plotWidth: number,
): 'left' | 'right' {
  return cursorX > plotLeft + plotWidth * FLIP_AT ? 'left' : 'right';
}

/** Black or white text on a background colour (#rgb, #rrggbb, rgb(a)). */
export function contrastText(
  colour: string | undefined,
): '#000000' | '#ffffff' {
  const c = (colour ?? '').trim().toLowerCase();
  let rgb: number[] | null = null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
  if (hex) {
    const h =
      hex[1].length === 3
        ? hex[1]
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : hex[1];
    rgb = [0, 2, 4].map((o) => parseInt(h.slice(o, o + 2), 16));
  } else {
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
    if (m) {
      rgb = [m[1], m[2], m[3]].map(Number);
    }
  }
  if (!rgb) {
    return '#ffffff';
  }
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance > 0.6 ? '#000000' : '#ffffff';
}

/** Time at a pointer x (CSS px from the plot's left edge), clamped to the scale. */
export function timeAtPixel(
  x: number,
  plotWidth: number,
  min: number,
  max: number,
): number {
  if (plotWidth <= 0) {
    return min;
  }
  const frac = Math.min(1, Math.max(0, x / plotWidth));
  return min + frac * (max - min);
}

/** "Weight: 36.0 g"; without a label only the value. */
export function formatLabel(
  label: string,
  value: number,
  unit: string,
): string {
  const text = `${value.toFixed(1)}${unit ? ' ' + unit : ''}`;
  return label ? `${label}: ${text}` : text;
}

/**
 * Which boxes name their series: all, or at a large text size only those whose
 * unit is missing or shared, so no two boxes tell their series apart by colour alone.
 */
export function namedLabels(
  units: readonly string[],
  short: boolean,
): boolean[] {
  return units.map(
    (unit) =>
      !short || unit === '' || units.indexOf(unit) !== units.lastIndexOf(unit),
  );
}

/** x of a box of width `w` anchored at `x` on `side`, kept inside [left, right]. */
export function boxLeft(
  x: number,
  w: number,
  side: 'left' | 'right',
  left: number,
  right: number,
): number {
  const at = side === 'right' ? x : x - w;
  return Math.max(left, Math.min(at, right - w));
}

/**
 * "Name: value" within `maxWidth`: the name shortened with an ellipsis where
 * the whole does not fit, the value alone where not even that fits.
 */
export function fitLabel(
  label: string,
  value: string,
  maxWidth: number,
  width: (text: string) => number,
): string {
  if (!label) {
    return value;
  }
  const full = `${label}: ${value}`;
  if (width(full) <= maxWidth) {
    return full;
  }
  for (let n = label.length - 1; n > 0; n--) {
    const text = `${label.slice(0, n).trimEnd()}…: ${value}`;
    if (width(text) <= maxWidth) {
      return text;
    }
  }
  return value;
}

/**
 * The part of the plot [left, right] between the value columns drawn inside
 * it, `gap` away from them; the whole plot where they leave no room.
 */
export function freeSpan(
  values: readonly Box[],
  left: number,
  right: number,
  gap: number,
): { left: number; right: number } {
  const middle = (left + right) / 2;
  let from = left;
  let to = right;
  for (const box of values) {
    if (box.x < left || box.x + box.w > right) {
      continue;
    }
    if (box.x + box.w / 2 < middle) {
      from = Math.max(from, box.x + box.w + gap);
    } else {
      to = Math.min(to, box.x - gap);
    }
  }
  return to > from ? { left: from, right: to } : { left, right };
}

export interface CursorLabelsOptions {
  /** Called with the cursor time while the user drags on the plot (detail mode). */
  onCursorDrag?: (tSec: number) => void;
}

interface Candidate {
  index: number;
  t: number;
  y: number;
  scale: string;
}

function seriesColour(u: uPlot, index: number): string {
  const stroke = u.series[index].stroke;
  const value = typeof stroke === 'function' ? stroke(u, index) : stroke;
  return typeof value === 'string' ? value : CURSOR_COLOUR;
}

/**
 * The time cursor of a saved brew: a red line and, for each shown live
 * series, its value at the cursor in a box of the series' colour. In detail
 * mode a horizontal drag on the plot moves it; vertical swipes still scroll.
 * The values are drawn on the canvas; the host gives them as text too.
 */
export class CursorLabelsPlugin implements UplotOverlayPlugin {
  private stateCursor: number | null = null;
  private cursor: number | null = null;
  private state: UplotOverlayState | null = null;
  private readonly widths = new TextWidths();

  constructor(private readonly options: CursorLabelsOptions = {}) {}

  public apply(state: UplotOverlayState): void {
    // A drag moves the cursor locally; the renderer's value wins once it changes.
    if (state.cursor !== this.stateCursor) {
      this.stateCursor = state.cursor;
      this.cursor = state.cursor;
    }
    this.state = state;
  }

  public hooks(): uPlot.Plugin {
    let detach: (() => void) | null = null;
    return {
      hooks: {
        init: [
          (u) => {
            detach = this.attachPointer(u);
          },
        ],
        draw: [(u) => this.draw(u)],
        destroy: [
          () => {
            detach?.();
            detach = null;
          },
        ],
      },
    };
  }

  private attachPointer(u: uPlot): () => void {
    const over = u.over;
    let dragging: number | null = null;
    const move = (e: PointerEvent): void => {
      const { min, max } = u.scales.x;
      if (typeof min !== 'number' || typeof max !== 'number') {
        return;
      }
      const rect = over.getBoundingClientRect();
      const t = timeAtPixel(e.clientX - rect.left, rect.width, min, max);
      this.cursor = t;
      u.redraw(false, false);
      this.options.onCursorDrag?.(t);
    };
    const down = (e: PointerEvent): void => {
      if (this.state?.mode !== 'detail' || dragging !== null) {
        return;
      }
      dragging = e.pointerId;
      over.setPointerCapture?.(e.pointerId);
      move(e);
    };
    const drag = (e: PointerEvent): void => {
      if (dragging === e.pointerId) {
        move(e);
      }
    };
    const up = (e: PointerEvent): void => {
      if (dragging === e.pointerId) {
        dragging = null;
        over.releasePointerCapture?.(e.pointerId);
      }
    };
    over.style.touchAction = 'pan-y';
    over.addEventListener('pointerdown', down);
    over.addEventListener('pointermove', drag);
    over.addEventListener('pointerup', up);
    over.addEventListener('pointercancel', up);
    return () => {
      over.removeEventListener('pointerdown', down);
      over.removeEventListener('pointermove', drag);
      over.removeEventListener('pointerup', up);
      over.removeEventListener('pointercancel', up);
    };
  }

  private candidates(u: uPlot, t: number): Candidate[] {
    const result: Candidate[] = [];
    u.series.forEach((series, index) => {
      const def = this.state?.defAt(index);
      const facet = facetOf(u, index);
      const scale = scaleOfSeries(series);
      if (
        def?.kind !== 'live' ||
        series.show === false ||
        !facet ||
        !scale ||
        !(scale in u.scales)
      ) {
        return;
      }
      const i = nearestSample(facet[0], facet[1], t);
      if (i >= 0) {
        result.push({ index, t: facet[0][i], y: facet[1][i], scale });
      }
    });
    return result;
  }

  private draw(u: uPlot): void {
    const t = this.cursor;
    const { min, max } = u.scales.x;
    if (
      t === null ||
      typeof min !== 'number' ||
      typeof max !== 'number' ||
      t < min ||
      t > max
    ) {
      return;
    }
    const ctx = u.ctx;
    const ratio = pixelRatio(u);
    const { left, top, width, height } = u.bbox;
    const cx = Math.round(u.valToPos(t, 'x', true));

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, width, height);
    ctx.clip();
    ctx.strokeStyle = CURSOR_COLOUR;
    ctx.lineWidth = 1.5 * ratio;
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.lineTo(cx, top + height);
    ctx.stroke();

    const candidates = this.candidates(u, t);
    const pointYs = candidates.map((c) => u.valToPos(c.y, c.scale, true));
    const fontPx = graphFontPx(this.state?.textScale);
    const pad = PAD_PX * ratio;
    const boxH = fontPx * ratio + 2 * pad;
    const edge = Math.max(LABEL_EDGE * ratio, boxH / 2);
    const labelYs = layoutLabels(
      pointYs,
      top + edge,
      top + height - edge,
      Math.max(LABEL_MIN_GAP * ratio, boxH + 8 * ratio),
    );
    const named = namedLabels(
      candidates.map((c) => this.state?.defAt(c.index)?.unit ?? ''),
      graphShortLabels(this.state?.textScale),
    );
    // The boxes keep clear of the values the axes draw inside the plot.
    const free = freeSpan(
      valueBoxes(u).map((b) => ({
        x: b.x * ratio,
        y: b.y * ratio,
        w: b.w * ratio,
        h: b.h * ratio,
      })),
      left,
      left + width,
      2 * ratio,
    );
    const side = labelSide(cx, left, width);
    const dir = side === 'right' ? 1 : -1;
    ctx.font = `${fontPx * ratio}px Inter, sans-serif`;
    ctx.textBaseline = 'middle';
    // uPlot leaves the alignment of the last axis it drew on the context.
    ctx.textAlign = 'left';

    candidates.forEach((c, i) => {
      const def = this.state?.defAt(c.index);
      const colour = seriesColour(u, c.index);
      const textColour = contrastText(colour);
      const px = u.valToPos(c.t, 'x', true);
      const py = pointYs[i];
      const ly = labelYs[i];
      const text = fitLabel(
        named[i] ? (def?.label ?? '') : '',
        formatLabel('', c.y, def?.unit ?? ''),
        free.right - free.left - 2 * pad,
        (t) => this.widths.of(ctx, t),
      );
      const boxW = this.widths.of(ctx, text) + 2 * pad;
      const anchorX = px + dir * LABEL_OFFSET * ratio;
      const boxX = boxLeft(anchorX, boxW, side, free.left, free.right);

      ctx.strokeStyle = colour;
      ctx.fillStyle = colour;
      ctx.lineWidth = ratio;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(anchorX, ly);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, 3 * ratio, 0, 2 * Math.PI);
      ctx.fill();

      ctx.fillRect(boxX, ly - boxH / 2, boxW, boxH);
      ctx.strokeStyle = textColour;
      ctx.strokeRect(boxX, ly - boxH / 2, boxW, boxH);
      ctx.fillStyle = textColour;
      ctx.fillText(text, boxX + pad, ly);
    });
    ctx.restore();
  }
}
