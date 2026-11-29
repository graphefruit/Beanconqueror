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
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage.
   */
  public edit(greenBean: IGreenBean): Promise<boolean> {
    const fields: Partial<IGreenBean> = JSON.parse(
      JSON.stringify(greenBean),
    ) as IGreenBean;
    delete fields.config;
    return this.greenBeans.update(greenBean.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.greenBeans.update(uuid, (greenBean) => {
      greenBean.finished = true;
    });
  }
}
