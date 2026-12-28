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
  lastAmount,
  replacesAmount,
  secondState,
  type TimedWeight,
} from './rules/flow-rules';
import { inTenths, type ScaleReading } from './rules/scale-reading';
import type { SensorReading } from './rules/sensor-reading';
import type { SeenWeight, WeightFilter } from './rules/weight-filter';
import type { StopSample } from './rules/weight-stop';

/** Where the recorder gets the time from: it reads no clock of its own. */
export interface RecorderTime {
  /** The seconds that the clock of the brew shows. */
  readonly seconds: () => number;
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

/** The series that a brew adds to. */
type StoredSeries = Exclude<
  keyof BrewFlow,
  'pauses' | 'customMetrics' | 'customAxes'
>;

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

/** What the weights of a second are judged by. */
export type WeightSource = Pick<WeightFilter, 'style' | 'scaleType'>;

export interface RecordedWeight {
  /** In tenths of a gram, as it is stored. */
  readonly weight: number;
  /**
   * The brew takes it as its amount: it is the first one after a second whose
   * weights can be right, and of no cup that was lifted.
   */
  readonly isAmount: boolean;
}

/** A cell of the scale: its two series, and what the brew took over from it. */
interface Cell {
  readonly weightSeries: 'weight' | 'weightSecond';
  readonly flowSeries: 'realtimeFlow' | 'realtimeFlowSecond';
  accepted: (SeenWeight & TimedWeight)[];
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
  /** The second they came in. A sensor can move on from it, but only a weight ends it. */
  private weighedSecond: number | undefined;
  /** The scale was away or silent for a part of that second. */
  private isCut = false;
  /** How many weights the last whole second had, 0 before there was one. */
  private perSecond = 0;
  private amountTaken = 0;

  /** The milliseconds in which the clock of the brew stood still. */
  private paused = 0;
  private openedPause:
    { readonly start: number; readonly at: number } | undefined;
  /** The flow per second wherever something flowed, for its average. */
  private flowing = { sum: 0, count: 0 };

  constructor(
    private time: RecorderTime,
    private readonly chart: ChartSink,
  ) {}

  /** The graph so far, in the format of its file; another object after load(). */
  public get flow(): BrewFlow {
    return this.recording;
  }

  /** The weights the brew has taken over; filterWeight(), predictStop() and hasRunDry() go by them. */
  public get accepted(): readonly (SeenWeight & TimedWeight)[] {
    return this.firstCell.accepted;
  }

  /** The time of the device as the accepted weights have it: without the pauses. */
  public get now(): number {
    return this.time.now() - this.paused;
  }

  /** Milliseconds since the last weight, without the pauses; 0 before there was one. */
  public get quietMs(): number {
    const last = this.accepted.at(-1);
    return last ? this.now - last.unixTime : 0;
  }

  /** The weight that the brew took last as its amount, 0 before there was one. */
  public get amount(): number {
    return this.amountTaken;
  }

  /** How many weights the last whole second had, or those so far; predictStop() goes by it. */
  public get readingsPerSecond(): number {
    return this.perSecond || this.firstCell.accepted.length;
  }

  /**
   * Records a weight as the brew takes it over, after filterWeight(). The
   * first one of a new second ends the second before, which then has its flow.
   *
   * @param reported what the scale said, where that is another weight
   */
  public weight(
    reading: Partial<ScaleReading>,
    source: WeightSource,
    reported = reading.actual,
  ): RecordedWeight {
    const taken = inTenths(reading);
    const seconds = this.time.seconds();
    this.currentSecond ??= seconds;
    this.weighedSecond ??= this.currentSecond;
    const now = this.time.now();
    const at = this.sampleTime(now);
    let isAmount = false;
    if (seconds !== this.weighedSecond) {
      const second = this.accepted.slice(-this.weightsOfSecond.length);
      isAmount =
        this.endSecond(seconds, at.timestamp, source) &&
        replacesAmount(taken.actual, this.amountTaken, second);
      this.weighedSecond = seconds;
    }
    this.moveOnTo(seconds);
    if (isAmount) {
      this.amountTaken = taken.actual;
    }
    this.weightsOfSecond.push(taken.actual);
    this.addWeight(this.firstCell, taken, now, at, reported);
    this.recorded.set(true);
    this.tick++;
    return { weight: taken.actual, isAmount };
  }

  /**
   * Has weights recorded that came before now, when nobody took them: `record` hands each in as
   * of its own moment. To call only while there is no weight.
   */
  public catchUp<
    Missed extends { readonly seconds: number; readonly at: number },
  >(missed: readonly Missed[], record: (one: Missed) => void): void {
    const { time } = this;
    // A sensor has moved on from the second of the first one by now.
    this.currentSecond = undefined;
    this.tick = 0;
    try {
      for (const one of missed) {
        this.time = { seconds: () => one.seconds, now: () => one.at };
        record(one);
      }
    } finally {
      this.time = time;
    }
  }

  /**
   * To be asked when no more weights come: the amount with what the running
   * second has added to it. Undefined when it has added nothing.
   */
  public lastAmount(): number | undefined {
    const amount = lastAmount(this.amountTaken, this.weightsOfSecond);
    if (amount === this.amountTaken) {
      return undefined;
    }
    this.amountTaken = amount;
    return amount;
  }

  /** Records a weight of the second cell of the scale and returns it as it is stored. */
  public secondWeight(reading: Partial<ScaleReading>): number {
    const taken = inTenths(reading);
    this.currentSecond ??= this.time.seconds();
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
        this.stored('pressureFlow'),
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
        this.stored('temperatureFlow'),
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

  /**
   * Records the water that has run through a machine: ml since its start, and
   * ml/s. It counts to the second of the pressure, which it comes with.
   */
  public water(volume: number, flow: number): void {
    this.currentSecond ??= this.time.seconds();
    const at = this.sampleTime(this.time.now());
    const pressure = this.recording.pressureFlow?.at(-1);
    const withPressure = {
      ...at,
      brew_time: pressure?.brew_time ?? at.brew_time,
    };
    this.addWater('waterDispensed', volume, withPressure);
    this.addWater('waterDispensedFlowSecond', flow, withPressure);
  }

  /** Keeps what predictStop() worked out for a weight, which is recorded after it. */
  public prediction(sample: StopSample, scaleType: string): void {
    this.stored('brewbyweight').push({
      ...this.sampleTime(this.time.now()),
      ...sample,
      scaleType,
    });
  }

  /**
   * The clock of the brew stands still; the time of the samples runs on.
   *
   * @param start its seconds; see wholeSecondPauseStart() where it shows whole ones
   * @param at when it has stopped, for a graph that was loaded only after that
   */
  public openPause(start: number, at = this.time.now()): void {
    this.openedPause = { start, at };
  }

  /** The clock runs again, and the graph keeps where it stood still. */
  public closePause(): void {
    if (!this.openedPause) {
      return;
    }
    const { start, at } = this.openedPause;
    const paused = this.time.now() - at;
    const pause = { start, duration: paused / 1000 };
    (this.recording.pauses ??= []).push(pause);
    this.chart.addPause(pause);
    this.paused += paused;
    this.openedPause = undefined;
  }

  /** The average of the flow per second in g/s, over the seconds in which something flowed. */
  public averageFlow(): number {
    const { sum, count } = this.flowing;
    return count > 0 ? sum / count : 0;
  }

  /**
   * Takes a stored or imported graph in place of its own, or an empty one. The next sample is
   * added to it and is the first of another brew: nothing counts on from the
   * one before.
   */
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
    for (const cell of [this.firstCell, this.secondCell]) {
      cell.accepted = [];
      cell.last = undefined;
    }
    this.currentSecond = undefined;
    this.tick = 0;
    this.weightsOfSecond = [];
    this.weighedSecond = undefined;
    this.isCut = false;
    this.perSecond = 0;
    this.amountTaken = 0;
    this.paused = 0;
    this.openedPause = undefined;
  }

  /** Has the whole graph drawn anew; load() leaves that to its caller. */
  public redraw(): void {
    this.chart.load(this.recording);
  }

  private moveOnTo(seconds: number): void {
    if (seconds !== this.currentSecond) {
      this.currentSecond = seconds;
      this.tick = 0;
    }
  }

  /**
   * Gives every weight of the second the flow that all of them show.
   *
   * @param next the second of the weight after them
   * @returns whether that weight can be the amount of the brew
   */
  private endSecond(
    next: number,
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
        this.stored('waterFlow'),
        { brew_time: String(this.weighedSecond), timestamp, value },
        value,
      );
      this.addToAverage(value);
    }
    // A scale that is there has a weight in every second. The first one cuts nothing off.
    const wasAway = count > 0 && next > this.weighedSecond + 1;
    if (!wasAway && !this.isCut) {
      this.perSecond = count;
    }
    this.isCut = wasAway;
    this.weightsOfSecond = [];
    return state !== 'implausible';
  }

  /** Records a weight of either cell, with the flow since the ones before it. */
  private addWeight(
    cell: Cell,
    reading: ScaleReading,
    now: number,
    { timestamp, brew_time }: SampleTime,
    reported = reading.actual,
  ): void {
    const { actual, old, smoothed, oldSmoothed, notMutatedWeight } = reading;
    cell.last = reading;
    cell.accepted.push({
      // Without the pauses, which are no time between two weights.
      unixTime: now - this.paused,
      weight: actual,
      smoothedWeight: smoothed,
      reported: roundedNumber(reported, 1),
    });
    const { elapsed, flow } = flowOfReading(cell.accepted, this.perSecond);
    this.add(
      cell.flowSeries,
      this.stored(cell.flowSeries),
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
      this.stored(cell.weightSeries),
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
   * Where a sensor moves the second on, its own sample still counts to the one
   * before. A scale does that with its next weight; one that has fallen silent
   * does not, and the sample goes by the clock.
   */
  private ofSensor(leads: boolean, record: (at: SampleTime) => void): void {
    const seconds = this.time.seconds();
    this.currentSecond ??= seconds;
    const silent = !leads && seconds > this.currentSecond + 1;
    const at = this.sampleTime(
      this.time.now(),
      silent ? `${seconds}.0` : undefined,
    );
    if (leads) {
      this.moveOnTo(seconds);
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
    const sample = { ...at, actual, old: reported };
    this.add(series, this.stored(series), sample, actual);
  }

  /** A series of the graph; the file of an older brew lacks those that were added since. */
  private stored<S extends StoredSeries>(series: S): BrewFlow[S] {
    return (this.recording[series] ??= [] as BrewFlow[S]);
  }

  /** Stores a sample and has it drawn. */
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

  private sampleTime(
    now: number,
    brew_time = `${this.currentSecond}.${this.tick}`,
  ): SampleTime {
    return { timestamp: timeOfDay(now), brew_time };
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
