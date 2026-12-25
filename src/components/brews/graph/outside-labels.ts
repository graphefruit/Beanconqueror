import type uPlot from 'uplot';

import type { ChartAnnotation } from './brew-chart-port';
import { stopMarkOf } from './brew-marks';
import { TextWidths } from './graph-text';
import {
  EDGE_PX,
  HEADER_GAP_PX,
  LINE,
  SIDE_ROOM_PX,
  type LiveAxesSpec,
  type LiveAxis,
  type LiveLabels,
  type LiveSide,
  type LiveSides,
  type LiveValues,
} from './live-axes';
import {
  axisNumber,
  placeNames,
  touchesStop,
  wordY,
  type NamedMark,
  type PlacedName,
  type StopLabel,
} from './outside-labels-rules';
import { drawDrop, markLineWidth } from './overlays/brew-marks-plugin';
import { pixelRatio } from './overlays/uplot-plugin';

/** Shares of the text size: the word below the stop weight, the gap between two names, the width of the drop. */
const WORD = 0.86;
const NAME_GAP = 0.9;
const DROP = 0.8;
/** So far below the middle of a name, as a share of the text size as well, ends the line that leads to it. */
const BELOW_NAME = 0.6;
/** The smallest text of the app. */
const WORD_MIN_PX = 12;
/** Between a name and the edge of the plot below it. */
const NAME_EDGE_PX = 6;
/** To a name that had to move aside further than this leads a line with a bend, at this share of its height. */
const BEND_FROM_PX = 8;
const BEND_AT = 0.4;

export interface OutsideLabelsSpec extends Pick<
  LiveAxesSpec,
  'axes' | 'font' | 'fontPx' | 'margin' | 'format' | 'short'
> {
  /** Canvas px for each CSS px: the library asks for the room before the canvas has its size. */
  readonly ratio: number;
  /** The marks at their place on the time axis; asked at every draw. */
  readonly marks: () => readonly ChartAnnotation[];
}

/** What a frame is drawn on; all measures in canvas px. */
interface Frame {
  readonly u: uPlot;
  readonly ctx: CanvasRenderingContext2D;
  /** Canvas px for each CSS px. */
  readonly r: number;
  readonly size: number;
  /** Middle of the row above the plot. */
  readonly rowY: number;
}

/**
 * Labels that leave the plot of a live graph to its lines. Each number of an axis stands
 * beside the plot at its height, with the unit above; the stop weight at its dashed line,
 * with a word below it; the names of the other marks above the plot, each at the head of its
 * line. The room beside the plot is that of three digits and of the stop weight from the
 * start, so nothing moves in the brew. At a large text size the lines need the room, and
 * only the highest values stand.
 */
export class OutsideLabels implements LiveLabels {
  private readonly widths = new TextWidths();
  private readonly wordPx: number;
  private readonly weightAxis: LiveAxis | undefined;

  constructor(private readonly spec: OutsideLabelsSpec) {
    this.wordPx = Math.max(WORD_MIN_PX, spec.fontPx * WORD);
    this.weightAxis = spec.axes.find(({ axisId }) => axisId === 'weight');
  }

  public padding(u: uPlot, side: LiveSide): number {
    const { fontPx, format, margin, short } = this.spec;
    const stop = side === 'left' ? this.stopOn(u) : undefined;
    if (short && (side === 'right' || !(stop || this.isWeightShown(u)))) {
      return margin;
    }
    const widest = Math.max(
      this.cssWidth(u, format(short ? 888 : 88.8), fontPx),
      stop ? this.cssWidth(u, this.stopText(u, stop), fontPx) : 0,
      stop ? this.cssWidth(u, stop.label, this.wordPx) : 0,
    );
    const room = Math.ceil(EDGE_PX + widest);
    return margin + (short ? room : Math.max(SIDE_ROOM_PX[side], room));
  }

  public draw(u: uPlot, { left, right }: LiveSides): void {
    const { fontPx, short } = this.spec;
    const r = pixelRatio(u);
    const rowPx = short ? HEADER_GAP_PX + (fontPx * LINE) / 2 : fontPx * LINE;
    const rowY = u.bbox.top - rowPx * r;
    const frame: Frame = { u, ctx: u.ctx, r, size: fontPx * r, rowY };

    const stop = this.drawStop(frame);
    if (left) {
      this.drawNumbers(frame, 'left', left, stop);
    }
    if (right && !short) {
      this.drawNumbers(frame, 'right', right);
      this.drawUnit(frame, 'right', right);
    }
    const names = this.placedNames(
      frame,
      right && short
        ? this.drawHighestInRow(frame, right)
        : u.bbox.left + u.bbox.width - NAME_EDGE_PX * r,
    );
    names.forEach((name) => this.drawName(frame, name));
    const isUnitCovered = names[0]?.x < u.bbox.left;
    if (left && !isUnitCovered) {
      this.drawUnit(frame, 'left', left);
    }
  }

  private fontOf(px: number, ratio: number): string {
    return `${Math.round(px * ratio)}px ${this.spec.font}`;
  }

  private cssWidth({ ctx }: uPlot, text: string, px: number): number {
    const { ratio } = this.spec;
    ctx.save();
    ctx.font = this.fontOf(px, ratio);
    const width = this.widths.of(ctx, text);
    ctx.restore();
    return width / ratio;
  }

  /** The user can switch the weight off, and with it the one axis on the left. */
  private isWeightShown({ axes }: uPlot): boolean {
    return !!axes[this.weightAxis?.index]?.show;
  }

  /** The stop weight, unless the settings begin its axis above it: it has no line then. */
  private stopOn({ scales }: uPlot): ChartAnnotation | undefined {
    const stop = stopMarkOf(this.spec.marks());
    const { min, max } = scales.weight ?? {};
    return stop?.y >= min && stop.y <= max ? stop : undefined;
  }

  /** The stop weight as it is written: it names its unit itself while its axis does not. */
  private stopText(u: uPlot, { figure, y }: ChartAnnotation): string {
    const number = figure ?? this.spec.format(y);
    return this.isWeightShown(u)
      ? number
      : `${number} ${this.weightAxis.unit()}`;
  }

  /**
   * Aligns the texts beside the plot on `side` with its edge; `room` is how wide one can be. None
   * touches the edge of the screen, from which a place without a gutter keeps away by itself.
   */
  private columnOn(
    side: LiveSide,
    { ctx, r, u }: Frame,
  ): { x: number; room: number } {
    const { left, width } = u.bbox;
    const outer = Math.min(EDGE_PX, this.spec.margin) * r;
    if (side === 'left') {
      ctx.textAlign = 'right';
      const x = left - EDGE_PX * r;
      return { x, room: x - outer };
    }
    ctx.textAlign = 'left';
    const x = left + width + EDGE_PX * r;
    return { x, room: ctx.canvas.width - x - outer };
  }

  /** The stop weight at its line. */
  private drawStop(frame: Frame): StopLabel | undefined {
    const { u, ctx, r, size } = frame;
    const mark = this.stopOn(u);
    if (!mark) {
      return undefined;
    }
    const y = u.valToPos(mark.y, 'weight', true);
    const stop = { y, size, wordSize: this.wordPx * r };
    const { x, room } = this.columnOn('left', frame);
    ctx.fillText(this.stopText(u, mark), x, y, room);
    ctx.save();
    ctx.font = this.fontOf(this.wordPx, r);
    ctx.fillText(mark.label, x, wordY(stop), room);
    ctx.restore();
    return stop;
  }

  /** The numbers of an axis but those that would touch the stop weight. */
  private drawNumbers(
    frame: Frame,
    side: LiveSide,
    { axis, splits }: LiveValues,
    stop?: StopLabel,
  ): void {
    const { u, ctx, size, rowY } = frame;
    const { format, short } = this.spec;
    const { x, room } = this.columnOn(side, frame);
    // The highest one never on the unit above it.
    const highest = rowY + size * LINE;
    for (const value of short ? splits.slice(-1) : splits) {
      const y = Math.max(highest, u.valToPos(value, axis.axisId, true));
      if (!stop || !touchesStop(y, stop)) {
        ctx.fillText(format(axisNumber(value)), x, y, room);
      }
    }
  }

  private drawUnit(frame: Frame, side: LiveSide, { axis }: LiveValues): void {
    const { x, room } = this.columnOn(side, frame);
    frame.ctx.fillText(axis.unit(), x, frame.rowY, room);
  }

  /**
   * The highest value of the right axis with its unit, at the page margin.
   *
   * @returns where the names beside it have to end
   */
  private drawHighestInRow(
    { ctx, r, size, rowY }: Frame,
    { axis, splits }: LiveValues,
  ): number {
    const { format, margin } = this.spec;
    const textOf = (value: number) => `${format(value)} ${axis.unit()}`;
    const text = textOf(axisNumber(splits.at(-1)));
    const x = ctx.canvas.width - margin * r;
    ctx.textAlign = 'right';
    ctx.fillText(text, x, rowY);
    // With another digit from the start, or the names would move once the axis grows; a
    // pressure does so in whole bars.
    const longer = textOf(axis.axisId === 'pressure' ? 88 : 8.8);
    const taken = Math.max(
      ...[text, longer].map((t) => this.widths.of(ctx, t)),
    );
    return x - taken - size / 2;
  }

  /** The names of the marks whose time is in the window, up to `end`. */
  private placedNames({ u, ctx, r, size }: Frame, end: number): PlacedName[] {
    const { min, max } = u.scales.x;
    const xOf = (seconds: number) => u.valToPos(seconds, 'x', true);
    const marks = this.spec
      .marks()
      .filter(({ kind }) => kind !== 'hline')
      .map((mark) => ({ mark, at: mark.t2 ?? mark.t ?? 0 }))
      .filter(({ at }) => at >= min && at <= max)
      .map(({ mark, at }): NamedMark => {
        const line = Math.round(xOf(at) - markLineWidth(r) / 2);
        return { mark, line, from: mark.kind === 'range' ? xOf(mark.t) : line };
      })
      .sort((a, b) => a.line - b.line);
    return placeNames(
      marks,
      {
        start: u.bbox.left + NAME_EDGE_PX * r,
        edge: this.spec.margin * r,
        end,
        gap: size * NAME_GAP,
      },
      (text) => (text ? this.widths.of(ctx, text) : size * DROP),
    );
  }

  /** A name, and the line of its mark going on from the plot up to it. */
  private drawName(
    { u, ctx, r, size, rowY }: Frame,
    { text, x, width, line }: PlacedName,
  ): void {
    const stroke = markLineWidth(r);
    const foot = Math.ceil(u.bbox.top);
    const height = Math.round(u.bbox.top - rowY - size * BELOW_NAME);
    const head = Math.round(Math.min(Math.max(line, x), x + width - stroke));
    if (Math.abs(head - line) > BEND_FROM_PX * r) {
      const bend = Math.round(height * BEND_AT);
      const across = Math.abs(head - line) + stroke;
      ctx.fillRect(line, foot - bend, stroke, bend);
      ctx.fillRect(Math.min(line, head), foot - bend - stroke, across, stroke);
      ctx.fillRect(head, foot - height, stroke, height - bend);
    } else {
      ctx.fillRect(line, foot - height, stroke, height);
    }
    if (text) {
      ctx.textAlign = 'left';
      ctx.fillText(text, x, rowY);
    } else {
      drawDrop(ctx, x + width / 2, rowY, size);
    }
  }
}
