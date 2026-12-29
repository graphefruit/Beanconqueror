import { untracked } from '@angular/core';

import { Subject } from 'rxjs';

import type { IBrewRealtimeWaterFlow } from '../classes/brew/brewFlow';
import { roundedNumber } from '../stores/core/rounded-number';
import type { BrewReading } from './brew-session';
import type { FlowRecorder } from './flow-recorder';
import {
  suppliersInReach,
  type MeasureSources,
  type SourceDevice,
  type Suppliers,
} from './rules/measure-sources';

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

/** What the readings ask the brew each time they need it, so that none of it is kept twice. */
export interface LastReadingsOptions {
  /** Whole seconds of the clock of the brew. */
  readonly seconds: () => number;
  /** Who measures each value, see BrewSources. */
  readonly sources: () => MeasureSources;
  /** The clock can run by then, but what is weighed is no coffee yet, see MachineLink. */
  readonly shotIsToCome: () => boolean;
  /** Whether one is there that sends something, and what it shows, see ScaleLink. */
  readonly scale: { weighs(): boolean; weight(): number };
  readonly recorder: Pick<FlowRecorder, 'accepted' | 'averageFlow' | 'flow'>;
}

/**
 * The last of each value that the devices of a brew have told, for whoever shows them: with each
 * reading all that is measured by then goes on as one plain object. It costs the same however
 * long the brew runs, and no signal is written.
 */
export class LastReadings {
  private readonly told = new Subject<BrewReading>();
  /** One for each reading of a device and each full second. */
  public readonly changes$ = this.told.asObservable();
  /** Of each device, as long as it can be true. */
  private held: Partial<Record<SourceDevice, Held>> = {};
  private toldSeconds = 0;

  constructor(private readonly options: LastReadingsOptions) {}

  /** All that is measured now, for a view that opens in the middle. It is no signal. */
  public readonly latest = (): BrewReading => untracked(() => this.measured());

  /**
   * A device has told something, which a brew that runs has recorded by then: whoever listens
   * hears of it at once.
   */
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
