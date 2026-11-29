import { inject, Service } from '@angular/core';

import BaristamodeBrew from '../../classes/brew/baristamodeBrew';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { UIBaristamodeBrewStorage } from '../../services/uiBaristamodeBrewStorage';
import { UILog } from '../../services/uiLog';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The shots of the barista mode for new code, as read-only plain data. They
 * are a collection of their own, not brews. Created with its first use, not
 * at app start.
 */
@Service()
export class BaristamodeBrewStore extends CollectionStore<IBaristamodeBrew> {
  public constructor() {
    super(
      inject(UIBaristamodeBrewStorage),
      ingestShot,
      inject(UILog),
      toLegacyShot,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older shot does not have, exactly as
 * `UIBaristamodeBrewStorage.getAllEntries()` does for legacy code. The result
 * is plain data with none of the methods of `BaristamodeBrew`.
 */
export function ingestShot(json: string): IBaristamodeBrew {
  const shot = new BaristamodeBrew();
  shot.initializeByObject(JSON.parse(json) as IBaristamodeBrew);
  return toPlainData<IBaristamodeBrew>(shot);
}

/**
 * A deep copy of a store entry as a `BaristamodeBrew`, for legacy code that
 * formats, changes and saves it, and the form in which the store saves a shot.
 */
export function toLegacyShot(
  entry: DeepReadonly<IBaristamodeBrew>,
): BaristamodeBrew {
  const shot = new BaristamodeBrew();
  shot.initializeByObject(
    JSON.parse(JSON.stringify(entry)) as IBaristamodeBrew,
  );
  return shot;
}
