import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { BrewSession } from './brew-session';
import type { FlowRecorder } from './flow-recorder';
import {
  LastReadings,
  type DeviceReading,
  type LastReadingsOptions,
} from './last-readings';
import type { MachineFrame } from './machines/brew-machine';
import type { SourceDevice } from './rules/measure-sources';
import type { ScaleReading } from './rules/scale-reading';
import type { SensorReading } from './rules/sensor-reading';

/** What the path asks the brew each time it needs it, so that none of it is kept twice. */
export interface ReadingPathOptions extends LastReadingsOptions {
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
 * What becomes of a reading of the brew: it is recorded, and then whoever shows the brew is told
 * all that is measured by that moment, see LastReadings.
 */
export class ReadingPath {
  private readonly last: LastReadings;
  public readonly latest: BrewSession['readings']['latest'];
  public readonly changes$: BrewSession['readings']['changes$'];

  constructor(
    private readonly options: ReadingPathOptions,
    private readonly brew: ReadingPathListener,
  ) {
    this.last = new LastReadings(options);
    ({ latest: this.latest, changes$: this.changes$ } = this.last);
  }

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

  /** See LastReadings, as for all that follows. */
  public take(from: SourceDevice, reading: Readonly<DeviceReading>): void {
    this.last.take(from, reading);
  }

  public ticked(): void {
    this.last.ticked();
  }

  public followDevices(): void {
    this.last.followDevices();
  }

  public lose(device: SourceDevice): void {
    this.last.lose(device);
  }

  public forget(): void {
    this.last.forget();
  }

  public dispose(): void {
    this.last.dispose();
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
}
