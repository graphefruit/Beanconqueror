import { inject, Service } from '@angular/core';

import { Water } from '../../classes/water/water';
import { IWater } from '../../interfaces/water/iWater';
import { UILog } from '../../services/uiLog';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored waters for new code, as read-only plain data. Created with its
 * first use, not at app start.
 */
@Service()
export class WaterStore extends CollectionStore<IWater> {
  public constructor() {
    super(
      inject(UIWaterStorage),
      ingestWater,
      inject(UILog),
      toLegacyWater,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older entry does not have, exactly as
 * `UIWaterStorage.getAllEntries()` does for legacy code. The result is plain
 * data: a store entry is no `Water` and has none of its methods.
 */
export function ingestWater(json: string): IWater {
  const water = new Water();
  water.initializeByObject(JSON.parse(json) as IWater);
  return toPlainData<IWater>(water);
}

/**
 * A deep copy of a store entry as a `Water`, for legacy code that changes and
 * saves it, and the form in which the store saves a water.
 */
export function toLegacyWater(entry: DeepReadonly<IWater>): Water {
  const water = new Water();
  water.initializeByObject(JSON.parse(JSON.stringify(entry)) as IWater);
  return water;
}
