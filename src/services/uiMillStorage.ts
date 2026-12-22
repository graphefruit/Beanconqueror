import { Service } from '@angular/core';

import { Mill } from '../classes/mill/mill';
import { StorageClass } from '../classes/storageClass';

@Service()
export class UIMillStorage extends StorageClass {
  /**
   * Singelton instance
   */
  public static instance: UIMillStorage;

  private mills: Array<Mill> = [];
  public static getInstance(): UIMillStorage {
    if (UIMillStorage.instance) {
      return UIMillStorage.instance;
    }

    return undefined;
  }
  constructor() {
    super('MILL');

    if (UIMillStorage.instance === undefined) {
      UIMillStorage.instance = this;
    }
    super.attachOnEvent().subscribe((data) => {
      this.mills = [];
    });
  }

  public async initializeStorage() {
    this.mills = [];
    await super.__initializeStorage();
  }

  public getAllEntries(): Array<Mill> {
    if (this.mills.length <= 0) {
      const entries: Array<any> = super.getAllEntries();
      for (const mill of entries) {
        const millObj: Mill = new Mill();
        millObj.initializeByObject(mill);
        this.mills.push(millObj);
      }
    }
    return this.mills;
  }
}
