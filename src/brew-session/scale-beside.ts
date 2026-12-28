import { SWAY } from './rules/flow-rules';
import type { ScaleReading } from './rules/scale-reading';

/** A reading of the scale and its moment: the second of the clock, and the time of the device. */
export interface MissedWeight {
  readonly reading: ScaleReading;
  readonly seconds: number;
  readonly at: number;
}

/**
 * The scale beside a machine that weighs the brew itself. The brew takes nothing from it, but as
 * long as the machine has sent nothing its readings are kept: that a connection has broken right
 * before the start shows only after seconds, or never. Such a scale is not tared, as the coffee
 * can be in the cup by the time that this shows, so what stood on it at the start is taken off.
 */
export class ScaleBeside {
  private missed: MissedWeight[] | undefined;
  /** Something has come into the cup that nobody else has weighed. */
  private hasCoffee = false;
  /** Its connection is known to be gone, and nothing of it has come since. */
  private isMachineLost = false;
  /** Grams that stood on it as the brew began, and no weight of it. */
  private load = 0;

  /** A brew begins that the machine weighs, with so many grams on the scale. */
  public begins(load: number): void {
    this.isMachineLost = false;
    this.listen(load);
  }

  public hears(reading: ScaleReading, seconds: number, at: number): void {
    if (this.missed) {
      // The next reading does not change it, but whoever smooths can.
      this.missed.push({ reading: { ...reading }, seconds, at });
      this.hasCoffee ||= this.net(reading.actual) > SWAY;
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

  /**
   * The curve begins anew, or somebody has tared the scale, with so many grams on it. While
   * nobody listens nothing stands there that would not count.
   */
  public beginsAnew(load: number): void {
    if (this.missed) {
      this.listen(load);
    } else {
      this.load = 0;
    }
  }

  /**
   * Whether it has weighed what the machine has not told: that is lost, or the brew is `over`. An
   * empty scale never has. It may be there for the beans alone, and the coffee on the machine.
   */
  public canStandIn(over: boolean): boolean {
    return this.hasCoffee && (over || this.isMachineLost);
  }

  /** Hands out all of them, once. */
  public take(): readonly MissedWeight[] {
    const { missed = [] } = this;
    this.isOver();
    return missed.map(({ reading, ...moment }) => ({
      ...moment,
      reading: this.withoutLoad(reading),
    }));
  }

  private listen(load: number): void {
    this.missed = [];
    this.hasCoffee = false;
    this.load = load;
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
}
