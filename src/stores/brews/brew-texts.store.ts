import { inject, Service, type Signal } from '@angular/core';

import {
  storedBrewTexts,
  type SuggestedBrewField,
} from '../../brew-session/rules/brewSuggestions';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { collectionVersion, readSettled, StoreHub } from '../core/store-hub';
import { isStoredObject } from '../core/stored-entry-fields';

/**
 * What the stored brews hold in the fields of free text, each text once and that of the newest
 * brew first. The brews are walked through as one of these is asked for the first time, and again
 * once they have changed: opening a form costs nothing of it.
 */
@Service()
export class BrewTextsStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly hub = inject(StoreHub);
  private readonly version = collectionVersion(this.brews);

  public readonly texts: Readonly<
    Record<SuggestedBrewField, Signal<readonly string[]>>
  > = {
    pressure_profile: this.textsOf('pressure_profile'),
    coffee_type: this.textsOf('coffee_type'),
  };

  private textsOf(field: SuggestedBrewField): Signal<readonly string[]> {
    return readSettled<readonly string[]>(
      this.hub,
      this.brews,
      this.version,
      () =>
        storedBrewTexts(
          this.brews.getRawEntries().filter(isStoredObject),
          field,
        ),
      [],
    );
  }
}
