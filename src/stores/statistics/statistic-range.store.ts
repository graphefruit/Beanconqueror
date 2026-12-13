import { Service, signal } from '@angular/core';

import {
  getDefaultStatisticDateRange,
  IStatisticDateRange,
} from '../../services/statistic/statistic-date-range';

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** The overview of the statistics, its pages and their settings. */
const STATISTIC_URL = /\/statistic(?:[/?#]|$)/;

/**
 * Whether going from `url` into the statistics enters them from outside
 * (the profile, Home or any other page), not from the overview or a page of
 * the statistics.
 */
export function entersStatistics(url: string): boolean {
  return !STATISTIC_URL.test(url);
}

/**
 * The period last chosen in the statistics, one for the overview and all its
 * pages. It is not saved: entering the statistics from outside starts with
 * all time again. Home counts its brews and beans without it.
 */
@Service()
export class StatisticRangeStore {
  private readonly chosen = signal(getDefaultStatisticDateRange());
  public readonly range = this.chosen.asReadonly();
  private readonly today = signal(nowSeconds());
  /**
   * Today, in unix seconds, for the store and the pages alike: taken anew
   * with each period and each entering of a page, not by the clock.
   */
  public readonly now = this.today.asReadonly();

  public set(range: IStatisticDateRange): void {
    this.today.set(nowSeconds());
    this.chosen.set(range);
  }

  /** The statistics are entered, coming from `from`. */
  public enter(from: string): void {
    this.today.set(nowSeconds());
    if (entersStatistics(from)) {
      this.chosen.set(getDefaultStatisticDateRange());
    }
  }
}
