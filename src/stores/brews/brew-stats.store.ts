import { inject, Service, Signal, signal } from '@angular/core';

import { UIBrewStorage } from '../../services/uiBrewStorage';
import { readSettled, StoreHub } from '../core/store-hub';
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
  private readonly version = signal(0);

  public readonly facts: Signal<readonly BrewFact[]> = readSettled(
    inject(StoreHub),
    this.brews,
    this.version,
    () => toBrewFacts(this.brews.getRawEntries()),
    [],
  );

  public constructor() {
    const markStale = () => this.version.update((version) => version + 1);
    // Stores live as long as the app, so there is nothing to unsubscribe.
    this.brews.attachOnEvent().subscribe(markStale);
    // The first read of the brews sends no event. Once it is done, reading
    // the facts again would only cost the opening of the statistics.
    if (!this.brews.isRead()) {
      this.brews.storageReady().then(markStale, markStale);
    }
  }
}
