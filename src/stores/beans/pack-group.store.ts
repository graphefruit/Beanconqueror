import { computed, inject, Service } from '@angular/core';

import { BeanStore } from './bean.store';
import { packGroups } from './pack-group-rules';

/**
 * The bags bought of the same coffee, grouped once per change of the beans,
 * so no card goes through every bean.
 */
@Service()
export class PackGroupStore {
  private readonly beans = inject(BeanStore);

  /** The groups by their key, see `packGroups`. */
  public readonly groups = computed(() => packGroups(this.beans.entries()));
}
