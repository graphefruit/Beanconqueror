import { inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import {
  frozenFieldsOnEdit,
  leftAloneInFrozenGroup,
  needsFrozenId,
  newFrozenId,
} from './bean-form-rules';
import { BeanStore, toLegacyBean } from './bean.store';

/**
 * The writes of the bean card and of the bean forms. Each resolves whether it
 * was saved; asking, toasts and tracking stay with the caller. The card's
 * writes change the bean as it is stored when the write runs.
 */
@Service()
export class BeanCommands {
  private readonly beans = inject(BeanStore);

  public setFavourite(uuid: string, favourite: boolean): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.favourite = favourite;
    });
  }

  /** With the rating and note the user gave when asked. */
  public archive(uuid: string, rating: number, note: string): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.finished = true;
      bean.rating = rating;
      bean.note = note;
    });
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.finished = false;
    });
  }

  /** Stores the bean of the add form as a new bean; `bean` stays as it is. */
  public async add(bean: IBean): Promise<boolean> {
    const stored = needsFrozenId(bean)
      ? { ...bean, frozenId: newFrozenId() }
      : bean;
    return (await this.beans.add(stored)) !== undefined;
  }

  /**
   * Stores the bean of the edit form in place of the stored one, with one
   * save that also takes the bean it leaves alone out of its frozen group;
   * `bean` stays as it is.
   */
  public saveEdit(bean: IBean): Promise<boolean> {
    const edited: IBean = {
      ...bean,
      ...frozenFieldsOnEdit(bean, newFrozenId),
    };
    return this.beans.replace((stored) => {
      const alone = leftAloneInFrozenGroup(edited, stored);
      if (!alone) {
        return [edited];
      }
      const ungrouped = toLegacyBean(alone);
      ungrouped.frozenGroupId = '';
      return [edited, ungrouped];
    });
  }
}
