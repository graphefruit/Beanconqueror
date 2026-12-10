import { Service } from '@angular/core';

import { StorageClass } from '../classes/storageClass';

/** Storage key of the vessels; part of every backup and export. */
export const VESSEL_STORAGE_KEY = 'VESSEL';

/**
 * The vessels. Read at the app start with the brews, which resolve their
 * vessel through it; new code reads them through the VesselStore.
 */
@Service()
export class UIVesselStorage extends StorageClass {
  /** For the brews, which resolve their vessel without injection. */
  public static instance: UIVesselStorage | undefined;

  public static getInstance(): UIVesselStorage | undefined {
    return UIVesselStorage.instance;
  }

  constructor() {
    super(VESSEL_STORAGE_KEY);
    UIVesselStorage.instance ??= this;
  }

  public async initializeStorage(): Promise<void> {
    await super.__initializeStorage();
  }
}
