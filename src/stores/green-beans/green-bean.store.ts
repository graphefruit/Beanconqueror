import { inject, Service } from '@angular/core';

import { GreenBean } from '../../classes/green-bean/green-bean';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { UIGreenBeanStorage } from '../../services/uiGreenBeanStorage';
import { UILog } from '../../services/uiLog';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored green beans for new code, as read-only plain data.
 * Created with its first use, not at app start.
 */
@Service()
export class GreenBeanStore extends CollectionStore<IGreenBean> {
  public constructor() {
    super(
      inject(UIGreenBeanStorage),
      ingestGreenBean,
      inject(UILog),
      toLegacyGreenBean,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older entry does not have, exactly as
 * `UIGreenBeanStorage.getAllEntries()` does for legacy code. The result is
 * plain data: a store entry is no `GreenBean`.
 */
export function ingestGreenBean(json: string): IGreenBean {
  const greenBean = new GreenBean();
  greenBean.initializeByObject(JSON.parse(json) as IGreenBean);
  return toPlainData<IGreenBean>(greenBean);
}

/**
 * A deep copy of a store entry as a `GreenBean`, for legacy code that
 * changes it, and the form in which the store saves a green bean.
 */
export function toLegacyGreenBean(entry: DeepReadonly<IGreenBean>): GreenBean {
  const greenBean = new GreenBean();
  greenBean.initializeByObject(JSON.parse(JSON.stringify(entry)) as IGreenBean);
  return greenBean;
}
