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

  /** The key of the group of each bean that is in one, by its uuid. */
  public readonly groupOf = computed(
    (): ReadonlyMap<string, string> =>
      new Map(
        [...this.groups()].flatMap(([group, bags]) =>
          bags.flat().map((bean) => [bean.config.uuid, group] as const),
        ),
      ),
  );
}
