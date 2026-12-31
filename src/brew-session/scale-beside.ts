import type { BrewMoment, FlowRecorder } from './flow-recorder';
import { SWAY } from './rules/flow-rules';
import type { MeasureSources } from './rules/measure-sources';
import type { ScaleReading } from './rules/scale-reading';
import type { ScaleLink } from './scale-link';

/** A reading of the scale that nobody has recorded. */
interface MissedWeight {
  readonly reading: ScaleReading;
  readonly at: BrewMoment;
}

export interface ScaleBesideOptions {
  readonly scale: Pick<ScaleLink, 'connected' | 'weight'>;
  readonly sources: () => Pick<MeasureSources, 'weight'>;
  readonly recorder: Pick<FlowRecorder, 'accepted' | 'startEarlier'>;
  /** Has a weight of the brew judged and recorded as of its moment. */
  readonly record: (reading: ScaleReading, at: BrewMoment) => void;
  /** Coffee is in the cup, and the machine is lost. Told with each weight until it stands in. */
  readonly needed: () => void;
}

/**
 * The scale beside a machine that weighs the brew itself. The brew takes nothing from it, but as
 * long as the machine has sent nothing its readings are kept: that a connection has broken right
 * before the start shows only after seconds, or never. Then it stands in for the machine. Such a
 * scale is not tared, as the coffee can be in the cup by the time that this shows, so what stood
 * on it at the start is taken off.
 */
export class ScaleBeside {
  private missed: MissedWeight[] | undefined;
  /** Something has come into the cup that nobody else has weighed. */
  private hasCoffee = false;
  /** The connection of the machine is gone, and nothing of it has come since. */
  private isMachineLost = false;
  /** Grams that stood on it as the brew began, and no weight of it. */
  private load = 0;
  private inPlace = false;

  constructor(private readonly options: ScaleBesideOptions) {}

  /** The brew begins, with this on the scale. */
  public begins(): void {
    const { scale, sources } = this.options;
    this.isOver();
    if (scale.connected() && sources().weight === 'machine') {
      this.listen(scale.weight());
    } else {
      this.load = 0;
    }
  }

  public hears(reading: ScaleReading, at: BrewMoment): void {
    if (!this.missed) {
      return;
    }
    // The next reading does not change it, but whoever smooths can.
    this.missed.push({ reading: { ...reading }, at });
    this.hasCoffee ||= this.net(reading.actual) > SWAY;
    if (this.canStandIn(false)) {
      this.options.needed();
    }
  }

  public machineIsLost(): void {
    this.isMachineLost = true;
  }

  /** The machine sends something, or the scale goes: what it has said is none of the brew. */
  public isOver(): void {
    this.missed = undefined;
    this.hasCoffee = false;
    this.isMachineLost = false;
  }

  /** Somebody has tared it: what stood there at the start is no part of its weight any more. */
  public tared(): void {
    this.beginsAnew(0);
  }

  /** The recording is thrown away or replaced, or the machine has its weight back. */
  public forget(): void {
    this.beginsAnew(this.options.scale.weight());
    this.inPlace = false;
  }

  /**
   * Whether it has weighed what the machine has not told: that is lost, or the brew is `over`. An
   * empty scale never has. It may be there for the beans alone, and the coffee on the machine.
   */
  public canStandIn(over: boolean): boolean {
    return this.hasCoffee && (over || this.isMachineLost);
  }

  /**
   * The brew has its weight from it from now on, and what it has said since the start is recorded
   * as of then.
   */
  public standIn(): void {
    const { missed = [] } = this;
    this.isOver();
    this.inPlace = true;
    this.options.recorder.startEarlier();
    for (const { reading, at } of missed) {
      this.options.record(this.withoutLoad(reading), at);
    }
  }

  /** From then on until forget(), also in a pause. */
  public standsIn(): boolean {
    return this.inPlace;
  }

  /** The brew has taken more than nothing from it, so it goes on once the machine is back. */
  public hasStoodIn(): boolean {
    const { weight = 0 } = this.options.recorder.accepted.at(-1) ?? {};
    return this.inPlace && weight > SWAY;
  }

  /** Grams of the brew where the scale shows `grams`. */
  public net(grams: number): number {
    return grams - this.load;
  }

  public hasLoad(): boolean {
    return this.load !== 0;
  }

  public withoutLoad(reading: ScaleReading): ScaleReading {
    if (!this.hasLoad()) {
      return reading;
    }
    const { actual, old, smoothed, oldSmoothed, notMutatedWeight } = reading;
    return {
      actual: this.net(actual),
      old: this.net(old),
      smoothed: this.net(smoothed),
      oldSmoothed: this.net(oldSmoothed),
      notMutatedWeight: this.net(notMutatedWeight),
    };
  }

  /** While nobody listens nothing stands there that would not count. */
  private beginsAnew(load: number): void {
    if (this.missed) {
      this.listen(load);
    } else {
      this.load = 0;
    }
  }

  private listen(load: number): void {
    this.missed = [];
    this.hasCoffee = false;
    this.load = load;
  }
}
