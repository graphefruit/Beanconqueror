import { untracked } from '@angular/core';

import { Subject } from 'rxjs';

import type { IBrewRealtimeWaterFlow } from '../classes/brew/brewFlow';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import { roundedNumber } from '../stores/core/rounded-number';
import type { BrewReading } from './brew-session';
import type { FlowRecorder } from './flow-recorder';
import type { MachineFrame } from './machines/brew-machine';
import {
  suppliersInReach,
  type MeasureSources,
  type SourceDevice,
  type Suppliers,
} from './rules/measure-sources';
import type { ScaleReading } from './rules/scale-reading';
import type { SensorReading } from './rules/sensor-reading';

/** What a device has told at one moment, as a view shows it. What it does not send is left out. */
export interface DeviceReading {
  weight?: number;
  secondWeight?: number;
  pressure?: number;
  temperature?: number;
}

/** The last of each value that a device has told, with what follows from it. */
type Held = Readonly<
  Partial<Record<keyof DeviceReading, Partial<BrewReading>>>
>;

/** What the path asks the brew each time it needs it, so that none of it is kept twice. */
export interface ReadingPathOptions {
  /** Whole seconds of the clock of the brew. */
  readonly seconds: () => number;
  /** Who measures each value, see BrewSources. */
  readonly sources: () => MeasureSources;
  /** The clock can run by then, but what is weighed is no coffee yet, see MachineLink. */
  readonly shotIsToCome: () => boolean;
  /** Whether one is there that sends something, and what it shows, see ScaleLink. */
  readonly scale: { weighs(): boolean; weight(): number };
  readonly recorder: Pick<
    FlowRecorder,
    'accepted' | 'averageFlow' | 'flow' | 'pressure' | 'temperature' | 'water'
  >;
}

/** Whoever runs the brew. */
export interface ReadingPathListener {
  /** The machine weighs in place of a scale, and may tell the flow as well. */
  weighedByMachine(weight: ScaleReading, flow: number | undefined): void;
  /** With this pressure, which is recorded by then, the brew can be over. */
  pressed(bar: number): void;
}

/**
 * What becomes of a reading of the brew. It is recorded, and then all that is measured by that
 * moment goes on to whoever shows it, as one plain object. It costs the same however long the
 * brew runs, and no signal is written.
 */
export class ReadingPath {
  private readonly told = new Subject<BrewReading>();
  /** One for each reading of a device and each full second. */
  public readonly changes$ = this.told.asObservable();
  /** Of each device, as long as it can be true. */
  private held: Partial<Record<SourceDevice, Held>> = {};
  private toldSeconds = 0;

  constructor(
    private readonly options: ReadingPathOptions,
    private readonly brew: ReadingPathListener,
  ) {}

  /** All that is measured now, for a view that opens in the middle. It is no signal. */
  public readonly latest = (): BrewReading => untracked(() => this.measured());

  /** Of the pressure sensor, where that measures the brew. */
  public pressure(reading: SensorReading): void {
    this.take('pressureSensor', { pressure: this.recordPressure(reading) });
  }

  /** Of the thermometer, where that measures the brew. */
  public temperature(reading: SensorReading): void {
    this.take('thermometer', { temperature: this.recordTemperature(reading) });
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
      this.brew.weighedByMachine(weight, flow);
      told.weight = weight.actual;
    }
    this.take('machine', told);
  }

  /** A device has told something, which is recorded by then: whoever listens hears of it at once. */
  public take(from: SourceDevice, reading: Readonly<DeviceReading>): void {
    this.held = {
      ...this.held,
      [from]: { ...this.held[from], ...this.partsOf(reading) },
    };
    this.tell();
  }

  /** To call with each tick of the clock, as the first one of a second is told as well. */
  public ticked(): void {
    if (this.options.seconds() !== this.toldSeconds) {
      // That a machine has gone and come back since is told to nobody here.
      this.followDevices();
      this.tell();
    }
  }

  /**
   * To call whenever a device came or went. What one that is gone has told is none of now, and
   * once it is back it has to tell something first.
   */
  public followDevices(): void {
    const measuring = new Set<string>(
      Object.values(untracked(() => this.suppliers())),
    );
    this.held = Object.fromEntries(
      Object.entries(this.held).filter(([device]) => measuring.has(device)),
    );
  }

  /** The same for one that answers no more, though it still counts as connected. */
  public lose(device: SourceDevice): void {
    this.held = { ...this.held, [device]: {} };
  }

  /** The recording is thrown away, or another one takes its place. Only what lies on the scale stays. */
  public forget(): void {
    const { weight } = this.held.scale?.weight ?? {};
    this.held = weight === undefined ? {} : { scale: { weight: { weight } } };
  }

  /** The brew is left: nobody is told anything any more. */
  public dispose(): void {
    this.told.complete();
  }

  /** As it is stored. */
  private recordPressure(reading: SensorReading): number {
    const bar = this.options.recorder.pressure(reading, this.countsTheTime());
    this.brew.pressed(bar);
    return bar;
  }

  private recordTemperature(reading: SensorReading): number {
    return this.options.recorder.temperature(reading, this.countsTheTime());
  }

  /** A sensor does that itself while no weight comes. */
  private countsTheTime(): boolean {
    return this.options.sources().clock !== 'weight';
  }

  /** Those that send something at the moment. */
  private suppliers(): Suppliers {
    return suppliersInReach(this.options.sources());
  }

  private tell(): void {
    const reading = this.latest();
    this.toldSeconds = reading.seconds;
    this.told.next(reading);
  }

  /** The flow goes with the weight that it was worked out with. */
  private partsOf(reading: Readonly<DeviceReading>): Held {
    const { weight, secondWeight, pressure, temperature } = reading;
    const { recorder } = this.options;
    const { realtimeFlow, realtimeFlowSecond } = recorder.flow;
    return {
      ...(weight !== undefined && {
        weight: {
          weight,
          flow: lastOf(realtimeFlow),
          averageFlow: roundedNumber(recorder.averageFlow(), 2),
        },
      }),
      ...(secondWeight !== undefined && {
        secondWeight: { secondWeight, secondFlow: lastOf(realtimeFlowSecond) },
      }),
      ...(pressure !== undefined && { pressure: { pressure } }),
      ...(temperature !== undefined && { temperature: { temperature } }),
    };
  }

  private measured(): BrewReading {
    const { scale, seconds } = this.options;
    const { weight, secondWeight, pressure, temperature } = this.suppliers();
    const { held } = this;
    return {
      seconds: seconds(),
      ...held[weight]?.weight,
      ...this.countedBy(weight),
      ...held[secondWeight]?.secondWeight,
      ...held[pressure]?.pressure,
      ...held[temperature]?.temperature,
      ...(scale.weighs() && { onScale: roundedNumber(scale.weight(), 1) }),
    };
  }

  private countedBy(supplier: Suppliers['weight']): Partial<BrewReading> {
    const { recorder, shotIsToCome } = this.options;
    const last = recorder.accepted.at(-1);
    return supplier && last && !shotIsToCome() ? { counted: last.weight } : {};
  }
}

/** Grams per second with the last weight, 0 before there was one. The files of the first graphs lack the series. */
function lastOf(flows: readonly IBrewRealtimeWaterFlow[] | undefined): number {
  return roundedNumber(flows?.at(-1)?.flow_value, 2);
}
