import { inject, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../classes/bean/bean';
import { IBrew } from '../interfaces/brew/iBrew';
import { latestEntry } from '../stores/brews/statistic-rules';
import { StatisticRangeStore } from '../stores/statistics/statistic-range.store';
import {
  filterBeansByRange,
  filterByConfigTimestamp,
  IStatisticDateRange,
} from './statistic/statistic-date-range';
import { UIBeanStorage } from './uiBeanStorage';
import { UIBrewStorage } from './uiBrewStorage';
import { UIHelper } from './uiHelper';
import { UISettingsStorage } from './uiSettingsStorage';

@Service()
export class UIStatistic {
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiSettings = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);

  private readonly range = inject(StatisticRangeStore);

  private get activeDateRange(): IStatisticDateRange {
    return this.range.range();
  }

  private getBrewsInRange(): Array<IBrew> {
    return filterByConfigTimestamp(
      this.uiBrewStorage.getAllEntries(),
      this.activeDateRange,
    );
  }

  private getBeansInRange(): readonly Bean[] {
    const field = this.uiSettings.getSettings().statistics.bean_date_field;
    return filterBeansByRange(
      this.uiBeanStorage.getAllEntries(),
      this.activeDateRange,
      field,
    );
  }

  public getBrewsDrunk(): number {
    return this.getBrewsInRange().length;
  }

  public getBeansCount(): number {
    const allBeans = this.getBeansInRange();

    const allBeansWithoutFrozenId = allBeans.filter((e) => !e.frozenGroupId);
    const allBeansWithFrozenId = new Set(
      allBeans.filter((e) => e.frozenGroupId).map((e) => e.frozenGroupId),
    );
    return allBeansWithoutFrozenId.length + allBeansWithFrozenId.size;
  }

  public getTimePassedSinceLastBrewMessage(): string {
    const lastBrew: IBrew = this.getLastBrew();
    if (lastBrew !== undefined) {
      const timeDiff = this.uiHelper.timeDifference(
        lastBrew.config.unix_timestamp,
      );

      if (timeDiff.DAYS === 1) {
        return this.translate.instant('ONE_DAY');
      }
      if (timeDiff.DAYS > 1) {
        return `${this.translate.instant('DAYS')}`;
      }

      if (timeDiff.HOURS === 1) {
        return this.translate.instant('ONE_HOUR');
      }
      if (timeDiff.HOURS > 1) {
        return `${this.translate.instant('HOURS')}`;
      }

      if (timeDiff.MINUTES === 1) {
        return this.translate.instant('ONE_MINUTE');
      }

      return `${this.translate.instant('MINUTES')}`;
    }

    return `${this.translate.instant('DAYS')}`;
  }

  public getTimePassedSinceLastBrew(): string {
    const lastBrew: IBrew = this.getLastBrew();
    if (lastBrew !== undefined) {
      const timeDiff = this.uiHelper.timeDifference(
        lastBrew.config.unix_timestamp,
      );

      if (timeDiff.DAYS === 1) {
        return '1';
      }
      if (timeDiff.DAYS > 1) {
        return `${timeDiff.DAYS}`;
      }

      if (timeDiff.HOURS === 1) {
        return '1';
      }
      if (timeDiff.HOURS > 1) {
        return `${timeDiff.HOURS}`;
      }

      if (timeDiff.MINUTES === 1) {
        return '1';
      }

      return `${timeDiff.MINUTES}`;
    }

    return '0';
  }

  /** Without sorting the brews, which other pages share. */
  private getLastBrew(): IBrew {
    return latestEntry(this.uiBrewStorage.getAllEntries());
  }
}
