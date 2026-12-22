import { inject, Service } from '@angular/core';

import { UIBrewStorage } from '../../services/uiBrewStorage';
import { collectionVersion, readSettled, StoreHub } from '../core/store-hub';
import { prefillIndex } from './brew-prefill-index';

/**
 * The index a new brew finds its values in, one for all forms. It is built
 * once after each change of the brews, when it is asked next; opening a form
 * or changing something in it only looks up.
 */
@Service()
export class BrewPrefillStore {
  private readonly brews = inject(UIBrewStorage);

  public readonly index = readSettled(
    inject(StoreHub),
    this.brews,
    collectionVersion(this.brews),
    () => prefillIndex(this.brews.getRawEntries()),
    prefillIndex([]),
  );
}
