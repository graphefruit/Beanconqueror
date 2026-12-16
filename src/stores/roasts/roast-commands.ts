import { inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import { BeanStore } from '../beans/bean.store';
import { DeleteCommands } from '../delete-commands';
import {
  changedBeans,
  RoastChange,
  roastChanges,
  RoastEdit,
  undoneBeans,
} from './roast-edit-rules';

/** What became of taking back a recorded roast. */
export type RoastUndo = 'removed' | 'used' | 'failed';

/**
 * The writes of the roast mask. Each resolves whether it was saved; when
 * not, the stored beans are as they were. Asking, toasts and tracking stay
 * with the caller.
 */
@Service()
export class RoastCommands {
  private readonly beans = inject(BeanStore);
  private readonly deletes = inject(DeleteCommands);

  /**
   * Stores the roasted bean of a recorded roast; the fields it does not
   * name get the defaults of a new bean. Resolves its uuid, or undefined.
   */
  public record(bean: Partial<IBean>): Promise<string | undefined> {
    return this.beans.add(bean as IBean);
  }

  /**
   * Takes back a recorded roast: removes its bean, unless a brew uses it by
   * now, alone or with other beans, as that brew would lose its bean. The
   * check runs in the turn of the removal, right before it.
   */
  public async undoRecord(uuid: string): Promise<RoastUndo> {
    // Deleted elsewhere meanwhile: it is gone as asked.
    if (!this.beans.byUuid().has(uuid)) {
      return 'removed';
    }
    let used = false;
    const removed = await this.beans.remove(uuid, () => {
      const brews = this.deletes.beanBrewCounts('bean', uuid);
      used = brews.deleted + brews.kept > 0;
      return used;
    });
    return removed ? 'removed' : used ? 'used' : 'failed';
  }

  /**
   * Stores an edit of the roast of the bean `uuid`, with one save that also
   * changes the shared fields of the other portions frozen from that roast.
   * Resolves the changes, to take them back, or undefined when it was not
   * saved; with nothing to change it writes nothing.
   */
  public async editRoast(
    uuid: string,
    edit: RoastEdit,
  ): Promise<RoastChange[] | undefined> {
    let changes: RoastChange[] = [];
    const saved = await this.beans.replace((stored) => {
      changes = roastChanges(stored, uuid, edit);
      return changedBeans(stored, changes);
    });
    return saved ? changes : undefined;
  }

  /** Takes back the changes of an edit that nobody has changed since, with one save. */
  public undoEdit(changes: readonly RoastChange[]): Promise<boolean> {
    return this.beans.replace((stored) => undoneBeans(stored, changes));
  }
}
