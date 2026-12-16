import { inject, Service } from '@angular/core';

import { Preparation } from '../../classes/preparation/preparation';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { UILog } from '../../services/uiLog';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored preparation methods for new code, as read-only plain data.
 * Created with its first use, not at app start.
 */
@Service()
export class PreparationStore extends CollectionStore<IPreparation> {
  public constructor() {
    super(
      inject(UIPreparationStorage),
      ingestPreparation,
      inject(UILog),
      toLegacyPreparation,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older entry does not have, exactly as
 * `UIPreparationStorage.getAllEntries()` does for legacy code. The result is
 * plain data: a store entry is no `Preparation` and has none of its methods.
 */
export function ingestPreparation(json: string): IPreparation {
  const preparation = new Preparation();
  preparation.initializeByObject(JSON.parse(json) as IPreparation);
  return toPlainData<IPreparation>(preparation);
}

/**
 * A deep copy of a store entry as a `Preparation`, for legacy code that
 * changes and saves it, and the form in which the store saves a method.
 */
export function toLegacyPreparation(
  entry: DeepReadonly<IPreparation>,
): Preparation {
  const preparation = new Preparation();
  preparation.initializeByObject(
    JSON.parse(JSON.stringify(entry)) as IPreparation,
  );
  return preparation;
}
