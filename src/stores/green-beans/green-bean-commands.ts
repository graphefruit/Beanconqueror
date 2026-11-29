import { inject, Service } from '@angular/core';

import { GreenBeanStore } from './green-bean.store';

/**
 * The writes of the green bean list; deleting is DeleteCommands'. Each
 * resolves whether it was saved; when not, the stored green bean is as it
 * was. Asking, toasts and tracking stay with the caller.
 */
@Service()
export class GreenBeanCommands {
  private readonly greenBeans = inject(GreenBeanStore);

  public archive(uuid: string): Promise<boolean> {
    return this.greenBeans.update(uuid, (greenBean) => {
      greenBean.finished = true;
    });
  }
}
