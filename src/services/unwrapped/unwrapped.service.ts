import { inject, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { BeanStore } from '../../stores/beans/bean.store';
import {
  hasUnwrappedData,
  storedName,
  unwrappedStats,
  UnwrappedStats,
  unwrappedYears,
} from '../../stores/brews/unwrapped-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { UIBrewStorage } from '../uiBrewStorage';

/** The recap of a year from the stored beans, brews, grinders and methods. */
@Service()
export class UnwrappedService {
  private readonly beanStore = inject(BeanStore);
  private readonly mills = inject(MillStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly translate = inject(TranslateService);

  public getAvailableYears(): number[] {
    return unwrappedYears(this.beanStore.entries());
  }

  /** Reads the beans through their signal, so a computed follows them. */
  public hasUnwrappedData(year: number): boolean {
    return hasUnwrappedData(this.beanStore.entries(), year);
  }

  public getUnwrappedData(year: number): UnwrappedStats | null {
    const notFound = this.translate.instant('NOT_FOUND') as string;
    const byUuid = this.beanStore.byUuid();
    return unwrappedStats(year, {
      beans: this.beanStore.entries(),
      // No store keeps every brew in memory, and the caffeine is a rule of
      // the Brew class; they are read only when a recap is opened.
      brews: () => this.uiBrewStorage.getAllEntries(),
      preparationName: (uuid) =>
        storedName(this.preparations(), uuid, notFound),
      millName: (uuid) => storedName(this.mills(), uuid, notFound),
      bean: (uuid) => byUuid.get(uuid),
    });
  }
}
