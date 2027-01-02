import { inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import { ICupping } from '../../interfaces/cupping/iCupping';
import { IFlavor } from '../../interfaces/flavor/iFlavor';
import { newShareCode } from './bean-action-rules';
import { ArchivedBean, unarchivedValues } from './bean-archive-rules';
import {
  frozenFieldsOnEdit,
  leftAloneInFrozenGroup,
  newFrozenId,
  withFrozenId,
} from './bean-form-rules';
import { refreshFromQrCode } from './bean-rules';
import { BeanStore, toLegacyBean } from './bean.store';
import { heartSet } from './pack-group-rules';

/**
 * The writes of the bean card and of the bean forms. Each resolves whether it
 * was saved; asking, toasts and tracking stay with the caller. The card's
 * writes change the bean as it is stored when the write runs.
 */
@Service()
export class BeanCommands {
  private readonly beans = inject(BeanStore);

  /** One heart for all bags of the coffee of this bean, with one save; see `heartSet`. */
  public async setFavourite(
    uuid: string,
    favourite: boolean,
  ): Promise<boolean> {
    let found = false;
    const saved = await this.beans.replace((stored) => {
      const changed = heartSet(stored, uuid, favourite);
      found = changed !== undefined;
      return changed ?? [];
    });
    return found && saved;
  }

  /** With the rating and note the user gave when asked. */
  public archive(uuid: string, rating: number, note: string): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.finished = true;
      bean.rating = rating;
      bean.note = note;
    });
  }

  /**
   * Undo of `archive` for all of these with one save: back in stock, with the
   * rating and note from `before` where `after` still stands. Resolves false
   * where none of them is stored any more.
   */
  public async undoArchive(
    archived: readonly ArchivedBean[],
  ): Promise<boolean> {
    let found = false;
    const saved = await this.beans.replace((stored) =>
      archived.flatMap(({ uuid, before, after }) => {
        const current = stored.find((bean) => bean.config.uuid === uuid);
        if (!current) {
          return [];
        }
        found = true;
        const bean = toLegacyBean(current);
        bean.finished = false;
        return [Object.assign(bean, unarchivedValues(bean, before, after))];
      }),
    );
    return found && saved;
  }

  /** Back in stock; `finish` takes it to the archive again, as it stands. */
  public unarchive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, false);
  }

  public finish(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, true);
  }

  private setFinished(uuid: string, finished: boolean): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.finished = finished;
    });
  }

  /** The day the package was opened, as the first brew of the bean sets it. */
  public setOpenDate(uuid: string, openDate: string): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.openDate = openDate;
    });
  }

  /** The tasting and aromas of the cupping dialog; the rest stays as stored. */
  public setCupping(
    uuid: string,
    cupping: Readonly<ICupping>,
    flavor: Readonly<IFlavor>,
  ): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      bean.cupping = structuredClone(cupping);
      bean.cupped_flavor = structuredClone(flavor);
    });
  }

  /**
   * The code of the bean's QR code and NFC tag: the one it has, or a new one
   * that is stored first. Undefined when it could not be saved.
   */
  public async shareCode(uuid: string): Promise<string | undefined> {
    const code = this.beans.byUuid().get(uuid)?.internal_share_code;
    if (code) {
      return code;
    }
    const newCode = newShareCode(this.beans.entries());
    let stored = '';
    const saved = await this.beans.update(uuid, (bean) => {
      bean.internal_share_code ||= newCode;
      stored = bean.internal_share_code;
    });
    return saved ? stored : undefined;
  }

  /** The bean as the roaster's QR code describes it now; see `refreshFromQrCode`. */
  public refreshFromQrCode(uuid: string, fromCode: IBean): Promise<boolean> {
    return this.beans.update(uuid, (bean) => {
      Object.assign(bean, refreshFromQrCode(bean, fromCode));
    });
  }

  /** Stores the bean of the add form as a new bean; `bean` stays as it is. */
  public async add(bean: IBean): Promise<boolean> {
    return (
      (await this.beans.add(withFrozenId(bean, newFrozenId))) !== undefined
    );
  }

  /**
   * Writes the fields the edit form changed onto the bean as it is stored
   * now, so a change made elsewhere since the form opened stays (R18). One
   * save also takes the bean it leaves alone out of its frozen group.
   * Resolves false for a bean that is not stored.
   */
  public async saveEdit(
    uuid: string,
    fields: Partial<IBean>,
  ): Promise<boolean> {
    const changed = structuredClone(fields);
    delete changed.config;
    let found = false;
    const saved = await this.beans.replace((stored) => {
      const current = stored.find((bean) => bean.config.uuid === uuid);
      if (!current) {
        return [];
      }
      found = true;
      const edited = toLegacyBean(current);
      Object.assign(edited, changed);
      const others = stored.filter((bean) => bean !== current);
      Object.assign(
        edited,
        frozenFieldsOnEdit(edited, current, others, newFrozenId),
      );
      const alone = leftAloneInFrozenGroup(edited, stored);
      if (!alone) {
        return [edited];
      }
      const ungrouped = toLegacyBean(alone);
      ungrouped.frozenGroupId = '';
      return [edited, ungrouped];
    });
    return found && saved;
  }
}
