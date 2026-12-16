import { inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import { BeanStore } from '../beans/bean.store';
import { DeleteCommands } from '../delete-commands';
import {
  restoredRoasts,
  RoastBefore,
  roastBefore,
  RoastEdit,
  roastEdits,
} from './roast-rules';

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
   * now, which would lose the brew's bean. Resolves whether it was removed.
   */
  public async undoRecord(uuid: string): Promise<boolean> {
    if (this.deletes.brewCount('bean', uuid) > 0) {
      return false;
    }
    return this.beans.remove(uuid);
  }

  /**
   * Stores an edit of the roast of the bean `uuid`, with one save that also
   * changes the shared fields of the other portions frozen from that roast.
   * Resolves what was stored before, to take it back, or undefined when it
   * was not saved.
   */
  public async editRoast(
    uuid: string,
    edit: RoastEdit,
  ): Promise<RoastBefore | undefined> {
    let before: RoastBefore = [];
    const saved = await this.beans.replace((stored) => {
      before = roastBefore(stored, uuid);
      return roastEdits(stored, uuid, edit);
    });
    return saved && before.length ? before : undefined;
  }

  /** Puts back the roasts as they were before an edit, with one save. */
  public undoEdit(before: RoastBefore): Promise<boolean> {
    return this.beans.replace((stored) => restoredRoasts(stored, before));
  }
}
