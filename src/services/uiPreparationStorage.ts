import { Service } from '@angular/core';

import { Preparation } from '../classes/preparation/preparation';
import { StorageClass } from '../classes/storageClass';

@Service()
export class UIPreparationStorage extends StorageClass {
  /**
   * Singelton instance
   */
  public static instance: UIPreparationStorage;

  private preparations: Array<Preparation> = [];
  public static getInstance(): UIPreparationStorage {
    if (UIPreparationStorage.instance) {
      return UIPreparationStorage.instance;
    }

    return undefined;
  }
  constructor() {
    super('PREPARATION');

    if (UIPreparationStorage.instance === undefined) {
      UIPreparationStorage.instance = this;
    }

    super.attachOnEvent().subscribe((data) => {
      this.preparations = [];
    });
  }

  public async initializeStorage() {
    this.preparations = [];
    await super.__initializeStorage();
  }

  public getAllEntries(): Array<Preparation> {
    if (this.preparations.length <= 0) {
      const preparationEntries: Array<any> = super.getAllEntries();
      for (const prep of preparationEntries) {
        const preparationObj: Preparation = new Preparation();
        preparationObj.initializeByObject(prep);
        this.preparations.push(preparationObj);
      }
    }
    return this.preparations;
  }
}
