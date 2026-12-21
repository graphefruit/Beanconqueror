import type uPlot from 'uplot';

import { lowerBound } from '../flow-series-buffer';
import type { SeriesId } from '../series-def';
import { CHART_PALETTE } from '../uplot-renderer';
import {
  facetOf,
  pixelRatio,
  scaleOfSeries,
  type UplotOverlayPlugin,
  type UplotOverlayState,
} from './uplot-plugin';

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

export interface CursorLineOptions {
  /** Called with the cursor time while the user drags on the plot (detail mode). */
  onCursorDrag?: (tSec: number) => void;
  /**
   * Called after a draw that moved a line end: the y of the last sample of
   * each shown live series, in CSS px from the top of the chart.
   */
  onLineEnds?: (ends: ReadonlyMap<SeriesId, number>) => void;
}

/**
 * The time cursor of a saved brew, a line in the colour of the axis text;
 * its values are shown beside the chart. In detail mode a horizontal drag on
 * the plot moves it; vertical swipes still scroll.
 */
export class CursorLinePlugin implements UplotOverlayPlugin {
  private stateCursor: number | null = null;
  private cursor: number | null = null;
  private state: UplotOverlayState | null = null;
  private ends = '';

  constructor(private readonly options: CursorLineOptions = {}) {}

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
        draw: [
          (u) => {
            this.draw(u);
            this.reportEnds(u);
          },
        ],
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
    ctx.strokeStyle = CHART_PALETTE[this.state?.dark ? 'dark' : 'light'].text;
    ctx.lineWidth = 1.5 * ratio;
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.lineTo(cx, top + height);
    ctx.stroke();
    ctx.restore();
  }

  private reportEnds(u: uPlot): void {
    const report = this.options.onLineEnds;
    if (!report) {
      return;
    }
    const ends = new Map<SeriesId, number>();
    const plotTop = u.bbox.top / pixelRatio(u);
    u.series.forEach((series, index) => {
      const def = this.state?.defAt(index);
      const facet = facetOf(u, index);
      const scale = scaleOfSeries(series);
      if (def?.kind !== 'live' || series.show === false || !facet || !scale) {
        return;
      }
      const [xs, ys] = facet;
      const i = nearestSample(xs, ys, Number.POSITIVE_INFINITY);
      if (i >= 0 && scale in u.scales) {
        ends.set(def.id, plotTop + u.valToPos(ys[i], scale));
      }
    });
    const key = JSON.stringify([...ends].map(([id, y]) => [id, Math.round(y)]));
    if (key !== this.ends) {
      this.ends = key;
      report(ends);
    }
  }
}
