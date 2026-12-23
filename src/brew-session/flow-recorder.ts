import { signal } from '@angular/core';

import moment from 'moment';

import {
  BrewFlow,
  type IBrewTimerPause,
  type IBrewWeightFlow,
} from '../classes/brew/brewFlow';
import { roundedNumber } from '../stores/core/rounded-number';
import {
  flowOfReading,
  flowOfSecond,
  secondState,
  type TimedWeight,
} from './rules/flow-rules';
import { inTenths, type ScaleReading } from './rules/scale-reading';
import type { ClockTime } from './rules/timer-status';
import type { AcceptedWeight, WeightFilter } from './rules/weight-filter';
import type { StopSample } from './rules/weight-stop';

/** Where the recorder gets the time from: it reads no clock of its own. */
export interface RecorderTime {
  /** What the clock of the brew shows. */
  readonly clock: () => ClockTime;
  /** The time of the device in milliseconds, as Date.now() gives it. */
  readonly now: () => number;
}

/** The series that are drawn. */
export type DrawnSeries =
  | 'weight'
  | 'weightSecond'
  | 'flowPerSecond'
  | 'realtimeFlow'
  | 'realtimeFlowSecond'
  | 'pressure'
  | 'temperature'
  | 'waterDispensed'
  | 'waterDispensedFlowSecond';

/** When a sample was recorded: the time of day, and "29.10" for tick 10 of second 29. */
interface SampleTime {
  readonly timestamp: string;
  readonly brew_time: string;
}

/**
 * What the graph is drawn from. It gets each sample as it is stored; a
 * FlowSeriesBuffer is one.
 */
export interface ChartSink {
  appendSample(series: DrawnSeries, sample: SampleTime, value: number): void;
  replaceLast(series: DrawnSeries, value: number): void;
  addPause(pause: IBrewTimerPause): void;
  load(flow: BrewFlow): void;
}

/** What a sensor or a machine reports at once: a value and the one before it. */
export interface SensorReading {
  readonly actual: number;
  readonly old: number;
}

/** What the weights of a second are judged by. */
export type WeightSource = Pick<WeightFilter, 'style' | 'scaleType'>;

export interface RecordedWeight {
  /** In tenths of a gram, as it is stored. */
  readonly weight: number;
  /**
   * The brew takes it as its amount: it is the first one after a second whose
   * weights can be right.
   */
  readonly isAmount: boolean;
}

/** A cell of the scale: its two series, and what the brew took over from it. */
interface Cell {
  readonly weightSeries: 'weight' | 'weightSecond';
  readonly flowSeries: 'realtimeFlow' | 'realtimeFlowSecond';
  accepted: (AcceptedWeight & TimedWeight)[];
  last?: ScaleReading;
}

/**
 * Owns the recording of a brew: it writes the graph in the stored format,
 * sample by sample, and has each sample drawn. Whoever reads the scale, the
 * sensors and the machine hands their readings in. It runs nothing by itself,
 * so nothing goes on once its owner lets go of it.
 */
export class FlowRecorder {
  private recording = new BrewFlow();
  private readonly recorded = signal(false);
  /**
   * Whether there is a weight, a pressure or a temperature. A running brew
   * changes it once, with the first of them.
   */
  public readonly hasData = this.recorded.asReadonly();

  private readonly firstCell: Cell = {
    weightSeries: 'weight',
    flowSeries: 'realtimeFlow',
    accepted: [],
  };
  private readonly secondCell: Cell = {
    weightSeries: 'weightSecond',
    flowSeries: 'realtimeFlowSecond',
    accepted: [],
  };

  /** The second of the brew that samples are stored with; undefined before the first one. */
  private currentSecond: number | undefined;
  private tick = 0;
  private weightsOfSecond: number[] = [];
  /** How many weights the last whole second had, 0 before there was one. */
  private perSecond = 0;

  /** When the brew would have begun, had it never been paused. */
  private startedAt: number | undefined;
  private openedPause:
    { readonly start: number; readonly at: number } | undefined;
  /** The flow per second wherever something flowed, for its average. */
  private flowing = { sum: 0, count: 0 };

  constructor(
    private readonly time: RecorderTime,
    private readonly chart: ChartSink,
  ) {}

  /** The graph so far, in the format of its file; another object after load() and a reset. */
  public get flow(): BrewFlow {
    return this.recording;
  }

  /** The weights the brew has taken over; filterWeight() goes by them. */
  public get accepted(): readonly AcceptedWeight[] {
    return this.firstCell.accepted;
  }

  /** How many weights the last whole second had, or those so far; predictStop() goes by it. */
  public get readingsPerSecond(): number {
    return this.perSecond || this.firstCell.accepted.length;
  }

  /**
   * The brew starts, or goes on after a pause, which then does not count as
   * time between two weights. Known wrong, see the spec: the brew form hands in
   * whole seconds, so what the brew had run of the last one is missing there.
   *
   * @param offset the seconds it has already run
   */
  public begin(offset = 0): void {
    this.startedAt = this.time.now() - (offset > 0 ? offset * 1000 : 0);
  }

  /**
   * Records a weight as the brew takes it over, after filterWeight(). The
   * first one of a new second ends the second before, which then has its flow.
   */
  public weight(
    reading: Partial<ScaleReading>,
    source: WeightSource,
  ): RecordedWeight {
    const taken = inTenths(reading);
    const { seconds } = this.time.clock();
    this.currentSecond ??= seconds;
    const now = this.time.now();
    const at = this.sampleTime(now);
    let isAmount = false;
    if (seconds !== this.currentSecond) {
      isAmount = this.endSecond(at.timestamp, source);
      this.startSecond(seconds);
    }
    this.weightsOfSecond.push(taken.actual);
    this.addWeight(this.firstCell, taken, now, at);
    this.recorded.set(true);
    this.tick++;
    return { weight: taken.actual, isAmount };
  }

  /** Records a weight of the second cell of the scale and returns it as it is stored. */
  public secondWeight(reading: Partial<ScaleReading>): number {
    const taken = inTenths(reading);
    const now = this.time.now();
    this.addWeight(this.secondCell, taken, now, this.sampleTime(now));
    return taken.actual;
  }

  /**
   * What to hand to weight() while the user ignores the scale: the last weight
   * again, beside what the scale really sent. Records nothing by itself;
   * undefined as long as there is no weight.
   */
  public heldWeight(
    sent: Partial<ScaleReading>,
  ): Partial<ScaleReading> | undefined {
    return lastAgain(this.firstCell, sent);
  }

  /** The same for secondWeight(). */
  public heldSecondWeight(
    sent: Partial<ScaleReading>,
  ): Partial<ScaleReading> | undefined {
    return lastAgain(this.secondCell, sent);
  }

  /** A flow that the machine measured itself replaces the one worked out from the last weight. */
  public overrideFlow(flow: number): void {
    const last = this.recording.realtimeFlow.at(-1);
    if (last) {
      last.flow_value = flow;
      this.chart.replaceLast('realtimeFlow', flow);
    }
  }

  /**
   * Records a pressure in bar and returns it as it is stored.
   *
   * @param leads there is no scale, so the pressure moves the second on
   */
  public pressure({ actual, old }: SensorReading, leads: boolean): number {
    const pressure = roundedNumber(actual, 2);
    this.ofSensor(leads, (at) =>
      this.add(
        'pressure',
        this.recording.pressureFlow,
        {
          ...at,
          actual_pressure: pressure,
          old_pressure: roundedNumber(old, 2),
        },
        pressure,
      ),
    );
    return pressure;
  }

  /** Records a temperature in °C, in every other way as pressure(). */
  public temperature({ actual, old }: SensorReading, leads: boolean): number {
    const temperature = roundedNumber(actual, 2);
    this.ofSensor(leads, (at) =>
      this.add(
        'temperature',
        this.recording.temperatureFlow,
        {
          ...at,
          actual_temperature: temperature,
          old_temperature: roundedNumber(old, 2),
        },
        temperature,
      ),
    );
    return temperature;
  }

  /** Records the water that has run through a machine: ml since its start, and ml/s. */
  public water(volume: number, flow: number): void {
    const { milliseconds } = this.time.clock();
    const at = {
      timestamp: timeOfDay(this.time.now()),
      // Known wrong, see the spec: only what comes after the second.
      brew_time: (milliseconds / 1000).toFixed(1),
    };
    this.addWater('waterDispensed', volume, at);
    this.addWater('waterDispensedFlowSecond', flow, at);
  }

  /** Keeps what predictStop() worked out for a weight, which is recorded after it. */
  public prediction(sample: StopSample, scaleType: string): void {
    this.recording.brewbyweight.push({
      ...this.sampleTime(this.time.now()),
      ...sample,
      scaleType,
    });
  }

  /**
   * The clock of the brew stands still; the time of the samples runs on.
   *
   * @param start its seconds; see wholeSecondPauseStart() where it shows whole ones
   */
  public openPause(start: number): void {
    this.openedPause = { start, at: this.time.now() };
  }

  /** The clock runs again, and the graph keeps where it stood still. */
  public closePause(): void {
    if (!this.openedPause) {
      return;
    }
    const { start, at } = this.openedPause;
    const pause = { start, duration: (this.time.now() - at) / 1000 };
    (this.recording.pauses ??= []).push(pause);
    this.chart.addPause(pause);
    this.openedPause = undefined;
  }

  /** The average of the flow per second in g/s, over the seconds in which something flowed. */
  public averageFlow(): number {
    const { sum, count } = this.flowing;
    return count > 0 ? sum / count : 0;
  }

  /** Takes a stored or imported graph in place of its own; a brew that goes on adds to it. */
  public load(flow: BrewFlow): void {
    this.recording = flow;
    this.recorded.set(
      [flow.weight, flow.pressureFlow, flow.temperatureFlow].some(
        (series) => series?.length > 0,
      ),
    );
    this.flowing = { sum: 0, count: 0 };
    for (const sample of flow.waterFlow ?? []) {
      this.addToAverage(sample?.value);
    }
  }

  /** A reset keeps a graph without samples, but its pauses belong to the run before. */
  public dropPauses(): void {
    this.openedPause = undefined;
    if (this.recording.pauses) {
      delete this.recording.pauses;
      this.redraw();
    }
  }

  /**
   * Empties the graph on a reset. Known wrong, see the spec: the second and its
   * weights stay, so the next brew begins with them. That is what clear() is for.
   */
  public dropReadings(): void {
    this.load(new BrewFlow());
    for (const cell of [this.firstCell, this.secondCell]) {
      cell.accepted = [];
      cell.last = undefined;
    }
    this.perSecond = 0;
  }

  /**
   * Forgets all that was recorded and drawn: the next sample is the first of
   * another brew. The start noted by begin() stays, as begin() may come before.
   */
  public clear(): void {
    this.dropReadings();
    this.openedPause = undefined;
    this.currentSecond = undefined;
    this.tick = 0;
    this.weightsOfSecond = [];
    this.redraw();
  }

  /** Has the whole graph drawn anew; load() and dropReadings() leave that to their caller. */
  public redraw(): void {
    this.chart.load(this.recording);
  }

  private startSecond(seconds: number): void {
    this.currentSecond = seconds;
    this.tick = 0;
  }

  /**
   * Gives every weight of the second the flow that all of them show.
   *
   * @returns whether the weight after them can be the amount of the brew
   */
  private endSecond(
    timestamp: string,
    { style, scaleType }: WeightSource,
  ): boolean {
    const count = this.weightsOfSecond.length;
    const state = secondState(this.weightsOfSecond, style, scaleType);
    const value =
      state === 'flowing'
        ? flowOfSecond(this.recording.realtimeFlow, count)
        : 0;
    for (let i = 0; i < count; i++) {
      this.add(
        'flowPerSecond',
        this.recording.waterFlow,
        { brew_time: String(this.currentSecond), timestamp, value },
        value,
      );
      this.addToAverage(value);
    }
    this.perSecond = count;
    this.weightsOfSecond = [];
    return state !== 'implausible';
  }

  /** Records a weight of either cell, with the flow since the ones before it. */
  private addWeight(
    cell: Cell,
    reading: ScaleReading,
    now: number,
    { timestamp, brew_time }: SampleTime,
  ): void {
    const { actual, old, smoothed, oldSmoothed, notMutatedWeight } = reading;
    cell.last = reading;
    cell.accepted.push({
      unixTime: this.timeInBrew(now),
      weight: actual,
      smoothedWeight: smoothed,
    });
    const { elapsed, flow } = flowOfReading(cell.accepted, this.perSecond);
    this.add(
      cell.flowSeries,
      this.recording[cell.flowSeries],
      {
        brew_time,
        timestamp,
        smoothed_weight: smoothed,
        timestampdelta: elapsed,
        flow_value: flow,
      },
      flow,
    );
    this.add(
      cell.weightSeries,
      this.recording[cell.weightSeries],
      {
        timestamp,
        brew_time,
        actual_weight: actual,
        old_weight: old,
        actual_smoothed_weight: smoothed,
        old_smoothed_weight: oldSmoothed,
        not_mutated_weight: notMutatedWeight,
        // Without calculated_real_flow, which only an import fills in.
      } as IBrewWeightFlow,
      actual,
    );
  }

  /**
   * When a weight came, for the time between two of them. Known wrong, see the
   * spec: before begin() all come at once, and after midnight a day later.
   */
  private timeInBrew(now: number): number {
    const day = new Date(now).setHours(0, 0, 0, 0);
    return this.startedAt === undefined ? day : day + now - this.startedAt;
  }

  /** Where a sensor moves the second on, its own sample still counts to the one before. */
  private ofSensor(leads: boolean, record: (at: SampleTime) => void): void {
    const { seconds } = this.time.clock();
    this.currentSecond ??= seconds;
    const at = this.sampleTime(this.time.now());
    if (leads && seconds !== this.currentSecond) {
      this.startSecond(seconds);
    }
    record(at);
    this.recorded.set(true);
    if (leads) {
      this.tick++;
    }
  }

  private addWater(
    series: 'waterDispensed' | 'waterDispensedFlowSecond',
    reported: number,
    at: SampleTime,
  ): void {
    const actual = roundedNumber(reported, 2);
    // The file of an older brew lacks it.
    const stored = (this.recording[series] ??= []);
    this.add(series, stored, { ...at, actual, old: reported }, actual);
  }

  /**
   * Stores a sample and has it drawn. Known wrong, see the spec: the file of
   * an older brew lacks the series that were added since.
   */
  private add<T extends SampleTime>(
    series: DrawnSeries,
    stored: T[],
    sample: T,
    value: number,
  ): void {
    stored.push(sample);
    this.chart.appendSample(series, sample, value);
  }

  private addToAverage(flow: unknown): void {
    if (typeof flow === 'number' && flow > 0) {
      this.flowing.sum += flow;
      this.flowing.count++;
    }
  }

  private sampleTime(now: number): SampleTime {
    return {
      timestamp: timeOfDay(now),
      brew_time: `${this.currentSecond}.${this.tick}`,
    };
  }
}

function lastAgain(
  { last }: Cell,
  { notMutatedWeight }: Partial<ScaleReading>,
): Partial<ScaleReading> | undefined {
  return last && { ...last, notMutatedWeight };
}

/** The time of day as a graph is stored with it. */
function timeOfDay(now: number): string {
  return moment(now).format('HH:mm:ss.SSS');
}
