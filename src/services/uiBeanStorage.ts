import { Service } from '@angular/core';

import { Bean } from '../classes/bean/bean';
import { StorageClass } from '../classes/storageClass';

@Service()
export class UIBeanStorage extends StorageClass {
  /**
   * Singelton instance
   */
  private static instance: UIBeanStorage;

  private beans: Array<Bean> = [];

  public static getInstance(): UIBeanStorage {
    if (UIBeanStorage.instance) {
      return UIBeanStorage.instance;
    }

    return undefined;
  }

  constructor() {
    super('BEANS');

    if (UIBeanStorage.instance === undefined) {
      UIBeanStorage.instance = this;
    }
    super.attachOnEvent().subscribe((data) => {
      this.beans = [];
    });
  }

  public getAllEntries(): Array<Bean> {
    if (this.beans.length <= 0) {
      const beanEntries: Array<any> = super.getAllEntries();
      for (const bean of beanEntries) {
        const beanObj: Bean = new Bean();
        beanObj.initializeByObject(bean);
        this.beans.push(beanObj);
      }
    }
    return this.beans;
  }

  public getEntryByUUID(_uuid: string): Bean {
    const entries: Array<Bean> = this.getAllEntries();
    const entry = entries.find((e) => e.config.uuid === _uuid);
    if (entry) {
      return entry;
    }
    return null;
  }

  protected prepareEntryForStorage(_entry: Bean): Bean {
    _entry.fixDataTypes();
    return _entry;
  }

  public async initializeStorage() {
    this.beans = [];
    await super.__initializeStorage();
  }
}
