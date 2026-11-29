import { computed, inject, Service, Signal, signal } from '@angular/core';

import { UIBrewStorage } from '../../services/uiBrewStorage';
import { BeanStore } from '../beans/bean.store';
import { readSettled, StoreHub } from '../core/store-hub';
import { MillStore } from '../mills/mill.store';
import { PreparationStore } from '../preparations/preparation.store';
import {
  BrewListRow,
  brewReferences,
  BrewReferences,
  bySegment,
  SegmentedRows,
  toListRows,
} from './brew-list-rules';

/**
 * The rows of the brew list, from the stored brews without building brew
 * instances: a card builds the instance of its brew only when it is shown.
 * Rebuilt once after each change of the brews, when it is read next.
 */
@Service()
export class BrewListStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly beans = inject(BeanStore);
  private readonly mills = inject(MillStore);
  private readonly preparations = inject(PreparationStore);
  private readonly version = signal(0);

  /**
   * While the stores reload (import, restore) the rows read before stay,
   * each with the stored entry it was built from.
   */
  public readonly rows: Signal<readonly BrewListRow[]> = readSettled(
    inject(StoreHub),
    this.brews,
    this.version,
    () => toListRows(this.brews.getRawEntries()),
    [],
  );

  /** Names and archive marks of beans, grinders and preparation methods. */
  public readonly references: Signal<BrewReferences> = computed(() =>
    brewReferences(
      this.beans.entries(),
      this.mills.entries(),
      this.preparations.entries(),
    ),
  );

  public readonly segments: Signal<SegmentedRows> = computed(() =>
    bySegment(this.rows(), this.references()),
  );

  public constructor() {
    const markStale = () => this.version.update((version) => version + 1);
    // Stores live as long as the app, so there is nothing to unsubscribe.
    this.brews.attachOnEvent().subscribe(markStale);
    // The first read of the brews sends no event.
    this.brews.storageReady().then(markStale, markStale);
  }
}
