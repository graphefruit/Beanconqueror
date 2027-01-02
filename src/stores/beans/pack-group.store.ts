import { computed, inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import { groupedBy } from '../core/grouped-by';
import { DeepReadonly } from '../core/read-only';
import { BeanStore } from './bean.store';
import { bagKey, groupOfBag, hasHeart, packGroups } from './pack-group-rules';
import type { PackPlace } from './pack-page-rules';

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

  /** The bags in portions, each with all its beans. */
  private readonly bags = computed(
    () =>
      new Map(
        [...groupedBy(this.beans.entries(), bagKey)].filter(
          ([, beans]) => beans.length > 1,
        ),
      ),
  );

  /** The key of the page a bean is shown on with others: of its group, else of its bag; undefined for one alone. */
  public keyOf(uuid: string): string | undefined {
    const group = this.groupOf().get(uuid);
    if (group) {
      return group;
    }
    const bean = this.beans.byUuid().get(uuid);
    const key = bean && bagKey(bean);
    return this.bags().has(key) ? key : undefined;
  }

  /**
   * What the page `key` shows; undefined once fewer than two are left. A bag that was put
   * into a group since shows its group.
   */
  public place(key: string): PackPlace | undefined {
    const bag = this.bags().get(key);
    const group = this.groups().has(key) ? key : groupOfBag(bag ?? []);
    const bags = this.groups().get(group);
    return bags ? { group, beans: bags.flat() } : bag && { beans: bag };
  }

  /** This bean with the other bags of its coffee, else with the other portions of its bag. */
  public together(bean: DeepReadonly<IBean>): readonly DeepReadonly<IBean>[] {
    const key = this.groupOf().get(bean.config.uuid) ?? bagKey(bean);
    return this.place(key)?.beans ?? [bean];
  }

  /** Whether the heart of this bean is full, which it shares with these. */
  public isFavourite(bean: DeepReadonly<IBean>): boolean {
    return hasHeart(this.together(bean));
  }
}
