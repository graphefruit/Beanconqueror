import { signal } from '@angular/core';

import { ScaleType } from '../classes/devices/types';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../interfaces/settings/iSettings';
import { roundedNumber } from '../stores/core/rounded-number';
import type { BrewMode } from './brew-modes';
import type { BrewSession } from './brew-session';
import type { FlowRecorder } from './flow-recorder';
import {
  LastReadings,
  type DeviceReading,
  type LastReadingsOptions,
} from './last-readings';
import type { MachineFrame } from './machines/brew-machine';
import {
  MeasuredEnd,
  type EndSettings,
  type MeasuredEndListener,
  type MeasuredEndOptions,
} from './measured-end';
import type { Passes } from './passes';
import { deviceSilenceHint } from './rules/deviceSilenceHint';
import { firstDripReached } from './rules/first-drip';
import { SWAY } from './rules/flow-rules';
import type { SourceDevice } from './rules/measure-sources';
import {
  AMOUNT_ON_SECOND_CELL,
  weighedAmount,
  type WeighedAmount,
} from './rules/measured-weight';
import type { ScaleReading } from './rules/scale-reading';
import type { SensorReading } from './rules/sensor-reading';
import { filterWeight, scaleHasSettled } from './rules/weight-filter';
import { ScaleBeside } from './scale-beside';
import type { ScaleLink, SilentScale } from './scale-link';
import type { WeightStops } from './weight-stops';

/** What the path asks the brew each time it needs it, so that none of it is kept twice. */
export interface ReadingPathOptions
  extends LastReadingsOptions, MeasuredEndOptions {
  /** The path hears the scale by itself: all that it says is one pass each, see Passes. */
  readonly pass: Passes['run'];
  readonly mode: Pick<BrewMode, 'shots' | 'endsAbove' | 'cup'>;
  /** From its start to its stop: the clock runs, or is about to. */
  readonly records: () => boolean;
  /** That of the method that is chosen at the moment. */
  readonly style: () => PREPARATION_STYLE_TYPE;
  /** See firstDripReached(). */
  readonly wantsFirstDrip: () => boolean;
  readonly settings: () => EndSettings &
    Pick<ISettings, 'bluetooth_scale_first_drip_threshold'>;
  readonly scale: Pick<
    ScaleLink,
    | 'apply'
    | 'connected'
    | 'leavesGap'
    | 'read'
    | 'secondPassed'
    | 'type'
    | 'weighs'
    | 'weight'
  >;
  /** They look ahead from each weight, before that is recorded. */
  readonly stops: Pick<WeightStops, 'follow' | 'holdIfNone'>;
  readonly recorder: FlowRecorder;
}

/** Whoever runs the brew. */
export interface ReadingPathListener extends MeasuredEndListener {
  /**
   * That much the brew weighs: once a second from a scale, and with each weight of its second
   * cell and of a machine.
   */
  amount(amount: WeighedAmount, grams: number): void;
  /**
   * An espresso has reached the weight that the settings call its first drip: now, or in that
   * second where its weights are taken over only later.
   */
  firstDrip(second?: number): void;
  /**
   * The scale is connected but sends nothing; `hint` is the key of what to say.
   */
  silent(hint: string, scaleName: string): void;
  /** Coffee is on the scale beside a machine that is lost, see canStandIn(). */
  coffeeBesideLost(): void;
}

/**
 * What becomes of a reading of the brew, in one pass: a weight is judged, and the stops at a
 * weight look ahead from it. Then the reading is recorded, and what follows from it is told to
 * the brew, at last that it is over, see MeasuredEnd. Whoever shows the brew gets all that is
 * measured by that moment, see LastReadings.
 */
export class ReadingPath {
  private readonly last: LastReadings;
  private readonly end: MeasuredEnd;
  private readonly beside = new ScaleBeside();
  private inPlace = false;
  public readonly latest: BrewSession['readings']['latest'];
  public readonly changes$: BrewSession['readings']['changes$'];
  private readonly shownHint = signal<string | null>(null);
  /** The key of the hint while the scale is connected and has sent nothing. */
  public readonly silenceHint = this.shownHint.asReadonly();
  private endReading: (() => void) | undefined;
  /** The second of the clock with the last tick. */
  private lastSecond = 0;
  /** How the weights of the scale are recorded; undefined while they are only shown. */
  private recording:
    | { readonly as: PREPARATION_STYLE_TYPE; readonly secondCell: boolean }
    | undefined;

  constructor(
    private readonly options: ReadingPathOptions,
    private readonly brew: ReadingPathListener,
  ) {
    this.last = new LastReadings(options);
    this.end = new MeasuredEnd(options, brew);
    ({ latest: this.latest, changes$: this.changes$ } = this.last);
  }

  /** Of the pressure sensor, where that measures the brew. */
  public pressure(reading: SensorReading): void {
    this.last.take('pressureSensor', {
      pressure: this.recordPressure(reading),
    });
  }

  /** Of the thermometer, where that measures the brew. */
  public temperature(reading: SensorReading): void {
    this.last.take('thermometer', {
      temperature: this.recordTemperature(reading),
    });
  }

  /**
   * All that a machine tells at one moment, of which the brew takes what it has from it. One
   * that came to the brew after its start delivers nothing.
   */
  public frame(from: PreparationDeviceType, frame: MachineFrame): void {
    const { recorder, sources } = this.options;
    const takes = sources();
    if (from !== takes.machine) {
      return;
    }
    this.beside.isOver();
    const { pressure, temperature, water, weight, flow } = frame;
    const told: DeviceReading = {};
    if (pressure !== undefined && takes.pressure === 'machine') {
      told.pressure = this.recordPressure({ actual: pressure, old: pressure });
    }
    if (temperature !== undefined && takes.temperature === 'machine') {
      told.temperature = this.recordTemperature({
        actual: temperature,
        old: temperature,
      });
    }
    if (water && takes.water === 'machine') {
      recorder.water(water.volume, water.flow);
    }
    if (weight && takes.weight === 'machine') {
      this.recordMachineWeight(weight, flow);
      told.weight = weight.actual;
    }
    this.last.take('machine', told);
  }

  /**
   * All that a device measures now, before the brew begins: it is told, and recorded nowhere. What
   * is left out is none of now, whatever the device has told before.
   */
  public show(from: SourceDevice, reading: Readonly<DeviceReading>): void {
    this.last.lose(from);
    this.last.take(from, reading);
  }

  /**
   * The scale is read from now on, until leaveScale(): what it shows is told, also before the
   * brew, as beans are weighed then. To call anew when a scale has come, and after a reset. A
   * recording goes on.
   */
  public showScale(): void {
    const { pass, scale } = this.options;
    if (!scale.connected()) {
      return;
    }
    this.endShowing();
    this.endReading = scale.read({
      weight: (reading) => pass(() => this.weighs(reading)),
      secondWeight: (reading) => pass(() => this.weighsSecond(reading)),
      silent: (silent) => pass(() => this.scaleIsSilent(silent)),
    });
  }

  /**
   * The same for a brew that begins or goes on, or runs as a scale comes: what that weighs is
   * recorded as well, where the brew has its weight from it.
   */
  public recordScale(): void {
    const { scale, sources, stops, style } = this.options;
    const { weight, secondWeight } = sources();
    if (scale.connected() && weight === 'scale') {
      stops.holdIfNone();
      this.recording = { as: style(), secondCell: secondWeight === 'scale' };
    }
    this.showScale();
  }

  /** The brew begins, with this on the scale. Where its machine weighs it, that is kept in mind. */
  public scaleStandsBy(): void {
    const { scale, sources } = this.options;
    if (scale.connected() && sources().weight === 'machine') {
      this.beside.begins(scale.weight());
    } else {
      this.beside.isOver();
      this.beside.beginsAnew(0);
    }
  }

  /** Whether the scale beside the machine has weighed what that has not told, see ScaleBeside. */
  public canStandIn(over: boolean): boolean {
    return this.beside.canStandIn(over);
  }

  public machineIsLost(): void {
    this.beside.machineIsLost();
  }

  /**
   * It measures the brew in the place of the machine from now on, and what it has said since the
   * start is recorded as of then. To call once the sources say so.
   */
  public standIn(): void {
    const missed = this.beside.take();
    this.recordScale();
    this.inPlace = true;
    const { recorder, scale, style } = this.options;
    recorder.catchUp(missed, ({ reading, seconds }) => {
      const { reading: taken } = this.judge(reading, style(), seconds);
      const { weight, isAmount } = recorder.weight(
        taken,
        { style: style(), scaleType: scale.type() },
        reading.actual,
      );
      if (isAmount) {
        this.tellAmount(weight);
      }
      if (this.isFirstDrip(weight, seconds)) {
        this.brew.firstDrip(seconds);
      }
    });
    this.end.recordingChanged();
    this.takeLastAmount();
  }

  /** Until its recording is thrown away or replaced, or the machine has its weight back. */
  public standsIn(): boolean {
    return this.inPlace;
  }

  /** It does, and the brew has taken more than nothing from it. */
  public hasStoodIn(): boolean {
    const { weight = 0 } = this.options.recorder.accepted.at(-1) ?? {};
    return this.inPlace && weight > SWAY;
  }

  /** The machine weighs the brew after all. */
  public standAside(): void {
    this.stopRecording();
    this.beside.beginsAnew(0);
    this.inPlace = false;
  }

  /** Somebody has tared the scale: what stood on it at the start is no part of its weight any more. */
  public scaleIsTared(): void {
    this.beside.beginsAnew(0);
  }

  /** What the scale weighs is no part of the brew any more. It is shown on. */
  public stopRecording(): void {
    this.recording = undefined;
    this.beside.isOver();
  }

  /** The scale is read no more, neither for the brew nor for a view. */
  public leaveScale(): void {
    this.stopRecording();
    this.endShowing();
  }

  /**
   * A brew that has stopped is shown again after something else: what it has weighed last is told
   * once more, of both cells, in place of what has lain on the scale since.
   */
  public returnToBrew(): void {
    const { recorder, sources } = this.options;
    this.leaveScale();
    this.last.lose('scale');
    // The files of the first graphs lack the series.
    const { weight, weightSecond } = recorder.flow;
    const weighed = weight?.at(-1);
    if (weighed && sources().weight === 'scale') {
      this.last.take('scale', {
        weight: weighed.actual_weight,
        secondWeight: weightSecond?.at(-1)?.actual_weight,
      });
    }
  }

  /**
   * To call when no more weights come, as the scale is gone or the brew has stopped: the
   * running second does not end any more, and what it has added belongs to the amount.
   */
  public takeLastAmount(): void {
    const grams = this.options.recorder.lastAmount();
    if (grams !== undefined) {
      this.tellAmount(grams);
    }
  }

  /** No shot has shown in the wait for the machine, so what was weighed since the tap is the brew. */
  public takeWaited(): void {
    const { amount, flow } = this.options.recorder;
    this.tellAmount(amount);
    // The files of the first graphs lack the series.
    const second = flow.weightSecond?.at(-1);
    if (second) {
      this.brew.amount(AMOUNT_ON_SECOND_CELL, second.actual_weight);
    }
  }

  /**
   * In a browser, where no scale is, a weight is made up. The brew takes it as it is, and it
   * stops no shot.
   */
  public madeUpWeight(reading: Partial<ScaleReading>): void {
    this.recordWeight(reading);
    // That of the scale, which is not there, so a view shows 0 g.
    this.showWeight();
  }

  /** To call with the end of the shot that the machine reports, see BrewEnd. */
  public machineEnded(): void {
    this.end.withMachine();
  }

  /**
   * To call with each tick of the clock. The brew can be over with it: nobody reads a machine
   * any more that is done, and a scale that reports only what changes says nothing then.
   */
  public ticked(): void {
    const { runs, scale, seconds } = this.options;
    if (runs() && seconds() !== this.lastSecond) {
      this.lastSecond = seconds();
      scale.secondPassed();
    }
    this.end.withMachine();
    this.last.ticked();
  }

  /** The brew goes on after a pause. */
  public resumed(): void {
    this.end.resumed();
  }

  /** The recording is thrown away, or another one has taken its place. */
  public forget(): void {
    this.last.forget();
    this.end.recordingChanged();
    this.beside.beginsAnew(this.options.scale.weight());
    this.inPlace = false;
  }

  /** To call whenever a device came or went, see LastReadings, as for the next one. */
  public followDevices(): void {
    this.last.followDevices();
  }

  public lose(device: SourceDevice): void {
    this.last.lose(device);
  }

  /** The brew is left: the scale is heard no more, and nobody is told anything. */
  public dispose(): void {
    this.leaveScale();
    this.last.dispose();
  }

  /** With it goes the hint that the scale sends nothing. */
  private endShowing(): void {
    this.endReading?.();
    this.shownHint.set(null);
  }

  private weighs(reading: ScaleReading): void {
    this.shownHint.set(null);
    const wasRecording = this.recording !== undefined;
    this.takeWeight(reading);
    const hasEnded = wasRecording && this.recording === undefined;
    if (!hasEnded || this.showsAmount()) {
      this.showWeight();
    }
  }

  private weighsSecond(reading: ScaleReading): void {
    this.takeSecondWeight(reading);
    this.last.take('scale', { secondWeight: roundedNumber(reading.actual, 1) });
  }

  private takeWeight(shown: ScaleReading): void {
    if (!this.recording) {
      this.beside.hears(shown, this.options.seconds(), Date.now());
      if (this.beside.canStandIn(false)) {
        this.brew.coffeeBesideLost();
      }
      return;
    }
    const { ignored, recorder, stops } = this.options;
    const isIgnored = ignored();
    const reported = this.beside.withoutLoad(shown);
    const reading = isIgnored
      ? reported
      : this.filter(reported, this.recording.as);
    stops.follow(reading.actual);
    const taken = isIgnored ? recorder.heldWeight(reported) : reading;
    if (taken) {
      this.recordWeight(taken, reported.actual);
    }
  }

  /** What the brew takes over of a reading; an empty scale then smooths anew. */
  private filter(
    reported: ScaleReading,
    style: PREPARATION_STYLE_TYPE,
  ): ScaleReading {
    const { scale, seconds } = this.options;
    const { reading, effect } = this.judge(reported, style, seconds());
    if (!this.beside.hasLoad()) {
      scale.apply(effect);
    }
    return reading;
  }

  private judge(
    reported: ScaleReading,
    style: PREPARATION_STYLE_TYPE,
    seconds: number,
  ): ReturnType<typeof filterWeight> {
    const { mode, recorder, scale } = this.options;
    const { maxRise, settleSeconds } = mode.cup;
    return filterWeight(reported, recorder.accepted, {
      style,
      scaleType: scale.type(),
      maxRise,
      settled: scaleHasSettled(settleSeconds, seconds),
    });
  }

  private takeSecondWeight(reported: ScaleReading): void {
    if (!this.recording?.secondCell) {
      return;
    }
    const { ignored, recorder } = this.options;
    const taken = ignored() ? recorder.heldSecondWeight(reported) : reported;
    if (taken) {
      this.brew.amount(AMOUNT_ON_SECOND_CELL, recorder.secondWeight(taken));
    }
  }

  /** The machine weighs in place of a scale. */
  private recordMachineWeight(
    weight: ScaleReading,
    flow: number | undefined,
  ): void {
    this.recordWeight(weight);
    if (flow !== undefined) {
      this.options.recorder.overrideFlow(flow);
    }
    this.tellAmount(weight.actual);
  }

  /** @param reported what the scale said, where the brew takes over another weight */
  private recordWeight(
    taken: Partial<ScaleReading>,
    reported = taken.actual,
  ): void {
    const { recorder, records, scale, sources, style } = this.options;
    const scaleType = sources().weight === 'scale' ? scale.type() : undefined;
    const { weight, isAmount } = recorder.weight(
      taken,
      { style: style(), scaleType },
      reported,
    );
    if (isAmount) {
      this.tellAmount(weight);
    }
    if (this.isFirstDrip(weight)) {
      this.brew.firstDrip();
    }
    this.end.weighed();
    if (!records()) {
      // The brew stopped with this weight, before it was recorded.
      this.takeLastAmount();
    }
  }

  private isFirstDrip(
    weight: number,
    seconds = this.options.seconds(),
  ): boolean {
    const { awaitsShot, mode, settings, style, wantsFirstDrip } = this.options;
    return (
      !awaitsShot() &&
      firstDripReached({
        style: style(),
        weight,
        threshold: settings().bluetooth_scale_first_drip_threshold,
        seconds,
        wanted: wantsFirstDrip,
        baristamode: mode.shots === 'series',
      })
    );
  }

  private tellAmount(grams: number): void {
    const { kind } = this.options.sources();
    this.brew.amount(weighedAmount(kind), grams);
  }

  /** As it is stored. */
  private recordPressure(reading: SensorReading): number {
    const bar = this.options.recorder.pressure(reading, this.countsTheTime());
    this.end.pressed(bar);
    return bar;
  }

  private recordTemperature(reading: SensorReading): number {
    return this.options.recorder.temperature(reading, this.countsTheTime());
  }

  /** A sensor does that itself while no weight comes. */
  private countsTheTime(): boolean {
    return this.options.sources().clock !== 'weight';
  }

  private showWeight(): void {
    this.last.take('scale', { weight: this.shownWeight() });
  }

  /**
   * The scale shows the weight that the brew is stored with. To ask for the one that has ended the
   * brew: it stays in view, as nobody reads the scale after it, so it may be no cup that was
   * lifted, no tare, and nothing that somebody has put on the scale.
   */
  private showsAmount(): boolean {
    const grams = this.shownWeight();
    // An empty scale leaves the amount of the brew as it was, see MeasuredValues.
    return grams > 0 && grams === this.options.recorder.amount;
  }

  /** Not the reading itself: the 0 g of a tare that answers it has been told before it. */
  private shownWeight(): number {
    return roundedNumber(this.beside.net(this.options.scale.weight()), 1);
  }

  private scaleIsSilent(silent: SilentScale): void {
    const { runs, scale } = this.options;
    const hint = deviceSilenceHint({
      device: 'scale',
      sendsOnlyOnChange: silent.getScaleType() === ScaleType.FUTULA,
      timerRunning: runs(),
      cameBack: scale.leavesGap(),
    });
    if (hint !== null) {
      if (this.recording) {
        // It may have fallen silent only now, in the middle of a second.
        this.takeLastAmount();
      }
      this.shownHint.set(hint);
      this.brew.silent(hint, silent.device_name);
    }
  }
}
