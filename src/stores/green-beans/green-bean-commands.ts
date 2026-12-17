import { inject, Service } from '@angular/core';

import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { GreenBeanStore } from './green-bean.store';

/**
 * The writes of the green bean area; deleting is DeleteCommands'. Each
 * resolves whether it was saved; when not, the stored green bean is as it
 * was. Asking, toasts and tracking stay with the caller.
 */
@Service()
export class GreenBeanCommands {
  private readonly greenBeans = inject(GreenBeanStore);

  /** The storage gives the new green bean its uuid and time. */
  public async add(greenBean: IGreenBean): Promise<boolean> {
    return (await this.greenBeans.add(greenBean)) !== undefined;
  }

  /**
   * Writes the fields the form changed onto the green bean as it is stored
   * now, so a change made elsewhere since the form opened stays. The change
   * info stays the stored one and is counted up by the storage.
   */
  public edit(uuid: string, fields: Partial<IGreenBean>): Promise<boolean> {
    const changed = structuredClone(fields);
    delete changed.config;
    return this.greenBeans.update(uuid, (stored) => {
      Object.assign(stored, changed);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.greenBeans.update(uuid, (greenBean) => {
      greenBean.finished = true;
    });
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.greenBeans.update(uuid, (greenBean) => {
      greenBean.finished = false;
    });
  }
}
