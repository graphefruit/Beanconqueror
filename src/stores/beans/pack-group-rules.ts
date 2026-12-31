import { IBean } from '../../interfaces/bean/iBean';
import { groupedBy } from '../core/grouped-by';
import { DeepReadonly } from '../core/read-only';
import { storedText } from './bean-page-rules';

/**
 * Which bags are the same coffee, bought several times. A bag is one bean, or
 * all portions of one that was frozen in parts. Bags are counted, never beans.
 */

type PackBean = Pick<
  DeepReadonly<IBean>,
  'config' | 'frozenGroupId' | 'packGroupId'
>;

/** The bag of a bean: its group of portions, else the bean itself. */
export function bagKey(
  bean: Pick<PackBean, 'config' | 'frozenGroupId'>,
): string {
  return storedText(bean.frozenGroupId) || storedText(bean.config?.uuid);
}

/**
 * The group of bags of a bean, else its bag. The portions of a bag can differ
 * in their group when only some of them were changed elsewhere: with all beans
 * of the `bag`, in stored order, the first group counts for each of them.
 */
export function packGroupKey(
  bean: PackBean,
  bag: readonly PackBean[] = [bean],
): string {
  for (const { packGroupId } of bag) {
    const group = storedText(packGroupId);
    if (group) {
      return group;
    }
  }
  return bagKey(bean);
}

/**
 * The groups of at least two bags by their key, each with the beans of its
 * bags, all in stored order. A group left with one bag is none.
 */
export function packGroups<T extends PackBean>(
  beans: readonly T[],
): ReadonlyMap<string, readonly (readonly T[])[]> {
  const bags = groupedBy(beans, bagKey);
  const groups = groupedBy([...bags.values()], (bag) =>
    packGroupKey(bag[0], bag),
  );
  return new Map([...groups].filter(([, joined]) => joined.length > 1));
}
