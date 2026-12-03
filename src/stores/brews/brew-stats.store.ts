import { inject, Service, Signal } from '@angular/core';

import { UIBrewStorage } from '../../services/uiBrewStorage';
import { collectionVersion, readSettled, StoreHub } from '../core/store-hub';
import { BrewFact, toBrewFacts } from './statistic-rules';

/**
 * The facts of all brews for the statistics, oldest first, from the stored
 * brews without building brew instances. Created with the statistics page,
 * not at app start, and built anew once after each change of the brews, when
 * it is read next.
 */
@Service()
export class BrewStatsStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly version = collectionVersion(this.brews);

  public readonly facts: Signal<readonly BrewFact[]> = readSettled(
    inject(StoreHub),
    this.brews,
    this.version,
    () => toBrewFacts(this.brews.getRawEntries()),
    [],
  );
}
