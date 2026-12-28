import { BrewFlow } from '../../classes/brew/brewFlow';
import { ScaleType } from '../../classes/devices/types';
import { FlowSeriesBuffer } from '../../components/brews/graph/flow-series-buffer';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  FlowRecorder,
  type RecordedWeight,
  type WeightSource,
} from '../flow-recorder';
import type { ScaleReading } from '../rules/scale-reading';

export const ESPRESSO: WeightSource = {
  style: PREPARATION_STYLE_TYPE.ESPRESSO,
  scaleType: ScaleType.DECENT,
};
export const POUR_OVER: WeightSource = {
  style: PREPARATION_STYLE_TYPE.POUR_OVER,
  scaleType: ScaleType.DECENT,
};

/** What a scale reports whose weight has stood still for a while. */
export const steady = (grams: number): ScaleReading => ({
  actual: grams,
  old: grams,
  smoothed: grams,
  oldSmoothed: grams,
  notMutatedWeight: grams,
});

/** Everything that is drawn from a buffer, as a graph reads it. */
export const drawnFrom = (buffer: FlowSeriesBuffer) => ({
  pauses: buffer.pauses,
  series: Object.fromEntries(
    buffer.seriesIds().map((id) => {
      const { t, y } = buffer.view(id);
      return [id, { t: [...t], y: [...y] }];
    }),
  ),
});

/** What is drawn of a stored graph. */
export function drawnOf(flow: BrewFlow): ReturnType<typeof drawnFrom> {
  const buffer = new FlowSeriesBuffer();
  buffer.load(flow);
  return drawnFrom(buffer);
}

/** A recorder with the buffer that graphs are drawn from, and a time that the test sets by hand. */
export class RecorderByHand {
  /** How often the recorder has asked for the time of the brew or of the device. */
  public timesAsked = 0;
  public now: number;
  public seconds: number;
  public readonly chart = new FlowSeriesBuffer();
  public readonly recorder = new FlowRecorder(
    {
      seconds: () => {
        this.timesAsked++;
        return this.seconds;
      },
      now: () => {
        this.timesAsked++;
        return this.now;
      },
    },
    this.chart,
  );

  constructor(private startedAt = new Date(2026, 0, 15, 8).getTime()) {
    this.at(0);
  }

  /** The brew runs for `ms`; its clock shows whole seconds. */
  public at(ms: number): void {
    this.now = this.startedAt + ms;
    this.seconds = Math.floor(ms / 1000);
  }

  /** The time goes on, but the clock of the brew does not. */
  public pauseFor(ms: number): void {
    this.startedAt += ms;
    this.now += ms;
  }

  /** The brew is thrown away, and nothing of it is drawn any more. */
  public throwAway(): void {
    this.recorder.load(new BrewFlow());
    this.recorder.redraw();
  }

  /** Records a weight every tenth of a second, from `ms` on. */
  public weigh(
    ms: number,
    grams: readonly number[],
    source = POUR_OVER,
  ): RecordedWeight[] {
    return grams.map((weight, i) => {
      this.at(ms + i * 100);
      return this.recorder.weight(steady(weight), source);
    });
  }

  /** Records ten weights a second from `ms` on, each `step` g more than the one before. */
  public pour(ms: number, seconds: number, step: number, from = 0): void {
    this.weigh(
      ms,
      Array.from({ length: seconds * 10 }, (_, i) => from + i * step),
    );
  }
}
