import { Service, signal } from '@angular/core';

import {
  getDefaultStatisticDateRange,
  IStatisticDateRange,
} from '../../services/statistic/statistic-date-range';

/**
 * The period last chosen in the statistics. It is not saved; the counts of
 * brews and beans on the Home tab follow it as well.
 */
@Service()
export class StatisticRangeStore {
  private readonly chosen = signal(getDefaultStatisticDateRange());
  public readonly range = this.chosen.asReadonly();

  public set(range: IStatisticDateRange): void {
    this.chosen.set(range);
  }
}
