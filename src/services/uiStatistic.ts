import { inject, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../classes/bean/bean';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../enums/settings/statisticBeanDateField';
import { IBean } from '../interfaces/bean/iBean';
import { IBrew } from '../interfaces/brew/iBrew';
import { IGreenBean } from '../interfaces/green-bean/iGreenBean';
import { IMill } from '../interfaces/mill/iMill';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { IRoastingMachine } from '../interfaces/roasting-machine/iRoastingMachine';
import { latestEntry } from '../stores/brews/statistic-rules';
import {
  filterBeansByRange,
  filterByConfigTimestamp,
  getDefaultStatisticDateRange,
  IStatisticDateRange,
} from './statistic/statistic-date-range';
import { UIBeanStorage } from './uiBeanStorage';
import { UIBrewStorage } from './uiBrewStorage';
import { UIGreenBeanStorage } from './uiGreenBeanStorage';
import { UIHelper } from './uiHelper';
import { UIMillStorage } from './uiMillStorage';
import { UIPreparationStorage } from './uiPreparationStorage';
import { UIRoastingMachineStorage } from './uiRoastingMachineStorage';
import { UISettingsStorage } from './uiSettingsStorage';

@Service()
export class UIStatistic {
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiSettings = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);

  private activeDateRange: IStatisticDateRange = getDefaultStatisticDateRange();

  public setDateRange(range: IStatisticDateRange): void {
    this.activeDateRange = range;
  }

  private getBrewsInRange(): Array<IBrew> {
    return filterByConfigTimestamp(
      this.uiBrewStorage.getAllEntries(),
      this.activeDateRange,
    );
  }

  private getBeansInRange(): Array<Bean> {
    const field = this.uiSettings.getSettings().statistics.bean_date_field;
    return filterBeansByRange(
      this.uiBeanStorage.getAllEntries(),
      this.activeDateRange,
      field,
    );
  }

  public getSpentMoneyForCoffeeBeans(): number {
    let costs: number = 0;
    const beans: Array<Bean> = filterBeansByRange(
      this.uiBeanStorage.getAllEntries(),
      this.activeDateRange,
      STATISTIC_BEAN_DATE_FIELD_ENUM.BUY,
    );
    for (const i of beans) {
      if (i.cost !== undefined && i.cost > 0) {
        costs += i.cost;
      }
    }

    return costs;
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

  public getPreparationsCount(): number {
    let entries = this.uiPreparationStorage.getAllEntries();
    if (
      this.uiSettings.getSettings()?.statistics?.show_archived_preparations ===
      false
    ) {
      entries = entries.filter((e) => !e.finished);
    }
    return filterByConfigTimestamp(entries, this.activeDateRange).length;
  }

  public getMillsCount(): number {
    let entries = this.uiMillStorage.getAllEntries();
    if (
      this.uiSettings.getSettings()?.statistics?.show_archived_mills === false
    ) {
      entries = entries.filter((e) => !e.finished);
    }
    return filterByConfigTimestamp(entries, this.activeDateRange).length;
  }

  public getLastDrunkBrewTimestamp(): string {
    const lastBrew: IBrew = this.getLastBrew();
    if (lastBrew !== undefined) {
      return this.uiHelper.formateDate(
        lastBrew.config.unix_timestamp,
        this.uiSettings.getSettings().date_format + ', HH:mm:ss',
      );
    }

    return '';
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

  public getLastBeanUsed(): string {
    const lastBrew: IBrew = this.getLastBrew();
    if (lastBrew !== undefined) {
      return this.uiBeanStorage.getBeanNameByUUID(lastBrew.bean);
    }

    return this.translate.instant('NOT_FOUND');
  }

  public getLastPreparationMethodUsed(): string {
    const lastBrew: IBrew = this.getLastBrew();
    if (lastBrew !== undefined) {
      return this.uiPreparationStorage.getPreparationNameByUUID(
        lastBrew.method_of_preparation,
      );
    }

    return this.translate.instant('NOT_FOUND');
  }

  public getLastMillUsed(): string {
    const lastBrew: IBrew = this.getLastBrew();
    if (lastBrew !== undefined) {
      return this.uiMillStorage.getMillNameByUUID(lastBrew.mill);
    }

    return this.translate.instant('NOT_FOUND');
  }

  /** The photos of everything but the brews, which the statistics page counts. */
  public photosTakenOutsideBrews(): number {
    let sum = 0;
    for (const entries of [
      this.uiMillStorage.getAllEntries(),
      this.uiPreparationStorage.getAllEntries(),
      this.uiBeanStorage.getAllEntries(),
      this.uiGreenBeanStorage.getAllEntries(),
      this.uiRoastingMachineStorage.getAllEntries(),
    ] as (IMill | IPreparation | IBean | IGreenBean | IRoastingMachine)[][]) {
      for (const entry of filterByConfigTimestamp(
        entries,
        this.activeDateRange,
      )) {
        sum += entry.attachments.length;
      }
    }
    return sum;
  }

  /** Without sorting the brews, which other pages share. */
  private getLastBrew(): IBrew {
    return latestEntry(this.uiBrewStorage.getAllEntries());
  }
}
