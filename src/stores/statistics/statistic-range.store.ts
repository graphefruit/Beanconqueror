import { Service, signal } from '@angular/core';

import {
  getDefaultStatisticDateRange,
  IStatisticDateRange,
} from '../../services/statistic/statistic-date-range';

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

  public set(range: IStatisticDateRange): void {
    this.chosen.set(range);
  }

  /** The statistics are entered, coming from `from`. */
  public enter(from: string): void {
    if (entersStatistics(from)) {
      this.chosen.set(getDefaultStatisticDateRange());
    }
  }
}
