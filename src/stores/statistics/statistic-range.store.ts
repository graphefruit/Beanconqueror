import { inject, Service, signal } from '@angular/core';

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
  private readonly today = signal(this.seconds());
  /**
   * Today, in unix seconds, for the store and the pages alike: taken anew
   * with each period and each entering of a page, not with each minute of the
   * clock, which would count all brews again while a page is looked at.
   */
  public readonly now = this.today.asReadonly();

  public set(range: IStatisticDateRange): void {
    this.takeToday();
    this.chosen.set(range);
  }

  /** The statistics are entered, coming from `from`. */
  public enter(from: string): void {
    this.takeToday();
    if (entersStatistics(from)) {
      this.chosen.set(getDefaultStatisticDateRange());
    }
  }

  private takeToday(): void {
    this.clock.tick();
    this.today.set(this.seconds());
  }

  private seconds(): number {
    return Math.floor(this.clock.now() / 1000);
  }
}
