import { Service } from '@angular/core';

import { StorageClass } from '../classes/storageClass';

/** Storage key of the shared accessories; part of every backup and export. */
export const ACCESSORY_STORAGE_KEY = 'ACCESSORY';

/** The accessories shared by all preparations. */
@Service()
export class UIAccessoryStorage extends StorageClass {
  constructor() {
    super(ACCESSORY_STORAGE_KEY);
  }

  public async initializeStorage(): Promise<void> {
    await super.__initializeStorage();
  }
}
