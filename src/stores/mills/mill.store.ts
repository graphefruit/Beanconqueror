import { inject, Service } from '@angular/core';

import { Mill } from '../../classes/mill/mill';
import { IMill } from '../../interfaces/mill/iMill';
import { UILog } from '../../services/uiLog';
import { UIMillStorage } from '../../services/uiMillStorage';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored grinders for new code, as read-only plain data. Created with
 * its first use, not at app start.
 */
@Service()
export class MillStore extends CollectionStore<IMill> {
  public constructor() {
    super(
      inject(UIMillStorage),
      ingestMill,
      inject(UILog),
      toLegacyMill,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older entry does not have, exactly as
 * `UIMillStorage.getAllEntries()` does for legacy code. The result is plain
 * data: a store entry is no `Mill` and has none of its methods.
 */
export function ingestMill(json: string): IMill {
  const mill = new Mill();
  mill.initializeByObject(JSON.parse(json) as IMill);
  return toPlainData<IMill>(mill);
}

/**
 * A deep copy of a store entry as a `Mill`, for legacy code that changes and
 * saves it, and the form in which the store saves a grinder.
 */
export function toLegacyMill(entry: DeepReadonly<IMill>): Mill {
  const mill = new Mill();
  mill.initializeByObject(JSON.parse(JSON.stringify(entry)) as IMill);
  return mill;
}
