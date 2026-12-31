import { signal } from '@angular/core';

import { roundedNumber } from '../stores/core/rounded-number';
import type { Measured } from './brew-session';
import type { WeighedAmount } from './rules/measured-weight';
import type { ClockTime } from './rules/timer-status';

/** What the values ask the brew each time they need it. */
export interface MeasuredValuesOptions {
  /** Whole seconds of the clock of the brew. */
  readonly seconds: () => number;
  /** That clock runs. */
  readonly runs: () => boolean;
  /** The brew waits for the shot that somebody starts at its machine. */
  readonly awaitsShot: () => boolean;
}

/** The times that are taken while the brew runs. */
type MarkedTimes = Pick<Measured, 'bloom' | 'firstDrip'>;

const NOTHING: Measured = {};

function without(
  names: readonly (keyof MarkedTimes)[],
  measured: Measured,
): Measured {
  const others = { ...measured };
  names.forEach((name) => delete others[name]);
  return others;
}

/**
 * What devices have measured of a brew, and once that has stopped its time. Nobody else writes that
 * down, and it goes into no brew by itself: whoever owns the brew lays it over what stands there,
 * and takes it off again.
 */
export class MeasuredValues {
  private readonly told = signal(NOTHING);
  /**
   * For a view. It changes once a second at most while the clock runs, but for a tare: a
   * machine that weighs tells another weight ten times in that, and each would render the view.
   */
  public readonly measured = this.told.asReadonly();
  private values = NOTHING;
  private hasNews = false;
  /** The second in which it changed last; undefined before that. */
  private toldIn: number | undefined;

  constructor(private readonly options: MeasuredValuesOptions) {}

  /**
   * An empty scale leaves the amount as it was, and so does the cup in the wait for the
   * machine: until its shot the brew still has the amounts of the last one.
   */
  public weighed(amount: WeighedAmount, grams: number): void {
    if (grams > 0 && !this.options.awaitsShot()) {
      this.take({ [amount]: roundedNumber(grams, 1) });
    }
  }

  public take(values: Measured): void {
    this.note(values);
    if (!this.options.runs() || this.options.seconds() !== this.toldIn) {
      this.tell();
    }
  }

  /**
   * Somebody has tared the scale with its own button, so an amount that it has weighed counts
   * from 0 g again, for a view at once. One that nobody has weighed stays none: a view goes on
   * showing what was typed. The owner of the brew has to hear of the tare by itself, as a
   * machine can weigh 0 g as well.
   */
  public tared(amount: WeighedAmount): void {
    if (amount in this.values) {
      this.note({ [amount]: 0 });
      this.tell();
    }
  }

  /**
   * Somebody or the scale has taken a time of the brew. A view has it at once, and no other value
   * comes sooner by that.
   */
  public mark(times: MarkedTimes): void {
    this.values = { ...this.values, ...times };
    this.told.set({ ...this.told(), ...times });
  }

  /** Those that were taken so far. */
  public takenTimes(): MarkedTimes {
    const { bloom, firstDrip } = this.values;
    return { ...(bloom && { bloom }), ...(firstDrip && { firstDrip }) };
  }

  /** They are none of the shot, as its time counts anew, or somebody has taken one back. */
  public forgetTimes(names: readonly (keyof MarkedTimes)[]): void {
    this.values = without(names, this.values);
    this.told.set(without(names, this.told()));
  }

  /**
   * To call with each tick of the clock: a value that none has followed is told as well, two
   * seconds later at the latest. Not with the first tick after it, which comes before the
   * weight of its second: that would wait for the next one then, and so would all after it.
   */
  public ticked(): void {
    if (this.options.seconds() > this.toldIn + 1) {
      this.tell();
    }
  }

  /**
   * To call when nothing more follows, as before the recording is thrown away: `measured` has all
   * of it from now on, and with it the shot of the brew.
   */
  public tell(): void {
    if (this.hasNews) {
      this.hasNews = false;
      this.toldIn = this.options.seconds();
      this.told.set(this.values);
    }
  }

  /** All of it is there, and the clock of the brew stands at that time. */
  public stopped(time: ClockTime): void {
    this.tell();
    this.values = { ...this.values, time };
    this.told.set(this.values);
  }

  /** The brew goes on, and its clock says how long it has run. */
  public resumed(): void {
    const { time, ...others } = this.values;
    this.values = others;
    this.told.set(others);
  }

  /** The recording is thrown away, or another one takes its place. */
  public clear(): void {
    this.values = NOTHING;
    this.hasNews = false;
    this.toldIn = undefined;
    this.told.set(NOTHING);
  }

  private note(values: Measured): void {
    const names = Object.keys(values) as (keyof Measured)[];
    if (names.some((name) => values[name] !== this.values[name])) {
      this.values = { ...this.values, ...values };
      this.hasNews = true;
    }
  }
}
