import { computed, inject, Service } from '@angular/core';

import { BeanStore } from '../beans/bean.store';
import { roastIndex } from './roast-history-rules';

/**
 * The roasts of all green beans and machines, built once per change of the
 * beans: lists, details and sheets count from it instead of going through
 * every bean for each row.
 */
@Service()
export class RoastIndexStore {
  private readonly beans = inject(BeanStore);

  public readonly index = computed(() => roastIndex(this.beans.entries()));
}
