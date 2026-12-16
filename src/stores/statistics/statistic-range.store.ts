import { computed, inject, Service, signal } from '@angular/core';

import {
  getDefaultStatisticDateRange,
  IStatisticDateRange,
} from '../../services/statistic/statistic-date-range';
import { AppClock } from '../core/app-clock';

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
  private readonly clock = inject(AppClock);
  private readonly chosen = signal(getDefaultStatisticDateRange());
  public readonly range = this.chosen.asReadonly();
  private readonly taken = signal(this.clock.now());
  /**
   * Today, in unix seconds, for the store and the pages alike: taken anew
   * with each period, each entering of a page and when the day changes, not
   * with each minute of the clock, which would count all brews again while a
   * page is looked at.
   */
  public readonly now = computed(() =>
    Math.floor(Math.max(this.taken(), this.clock.today()) / 1000),
  );

  public set(range: IStatisticDateRange): void {
    this.taken.set(this.clock.take());
    this.chosen.set(range);
  }

  /** The statistics are entered, coming from `from`. */
  public enter(from: string): void {
    this.taken.set(this.clock.take());
    if (entersStatistics(from)) {
      this.chosen.set(getDefaultStatisticDateRange());
    }
  }
}
