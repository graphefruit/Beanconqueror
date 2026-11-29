import { inject, Service } from '@angular/core';

import {
  hasUnwrappedData,
  unwrappedStats,
  UnwrappedStats,
  unwrappedYears,
} from '../../stores/brews/unwrapped-rules';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';

/** The recap of a year from the stored beans, brews, grinders and methods. */
@Service()
export class UnwrappedService {
  private uiBeanStorage = inject(UIBeanStorage);
  private uiBrewStorage = inject(UIBrewStorage);
  private uiPreparationStorage = inject(UIPreparationStorage);
  private uiMillStorage = inject(UIMillStorage);

  public getAvailableYears(): number[] {
    return unwrappedYears(this.uiBeanStorage.getAllEntries());
  }

  public hasUnwrappedData(year: number): boolean {
    return hasUnwrappedData(this.uiBeanStorage.getAllEntries(), year);
  }

  public getUnwrappedData(year: number): UnwrappedStats | null {
    return unwrappedStats(year, {
      beans: this.uiBeanStorage.getAllEntries(),
      brews: () => this.uiBrewStorage.getAllEntries(),
      preparationName: (uuid) =>
        this.uiPreparationStorage.getPreparationNameByUUID(uuid),
      millName: (uuid) => this.uiMillStorage.getMillNameByUUID(uuid),
      bean: (uuid) => this.uiBeanStorage.getEntryByUUID(uuid),
    });
  }
}
