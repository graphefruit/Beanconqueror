import { Service } from '@angular/core';

import { StorageClass } from '../../classes/storageClass';

/** Storage key of the own Sanremo YOU profiles and the slot journal; part of every backup and export. */
export const SANREMO_PROFILES_KEY = 'SANREMO_PROFILES';

/**
 * The own Sanremo YOU profiles and what was sent to which slot, one
 * collection with two kinds of entries. It is read with the first use of its
 * store, not at app start, and anew after an import like every collection.
 * Not change-tracked: it is not synchronised yet.
 */
@Service()
export class SanremoProfileStorage extends StorageClass {
  public constructor() {
    super(SANREMO_PROFILES_KEY);
  }

  public async initializeStorage(): Promise<void> {
    await super.__initializeStorage();
  }

  /** Read once; a read that runs or ran is not started again. */
  public readOnce(): Promise<void> {
    this.firstRead ??= this.initializeStorage();
    return this.firstRead;
  }

  private firstRead: Promise<void> | undefined;

  protected prepareEntryForStorage<T>(entry: T): T {
    return StorageClass.cloneData(entry);
  }
}
