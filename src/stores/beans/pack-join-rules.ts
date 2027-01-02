import { IBean } from '../../interfaces/bean/iBean';
import { groupedBy } from '../core/grouped-by';
import { spelledKey } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';
import { storedText } from './bean-page-rules';
import { isSelfRoasted, storedTime } from './bean-rules';
import { bagKey, packGroupKey } from './pack-group-rules';

/** Which bags can be joined, as the sheets for it list them. */

type StoredBean = DeepReadonly<IBean>;

/** A bag as it is ticked. */
export interface JoinBag {
  readonly key: string;
  /** What is ticked with it: the bags on one card go together. */
  readonly unit: string;
  readonly beans: readonly StoredBean[];
}

/** The beans by their bags, in stored order. */
export function joinBags(beans: readonly StoredBean[]): JoinBag[] {
  return [...groupedBy(beans, bagKey)].map(([key, bag]) => ({
    key,
    unit: packGroupKey(bag[0], bag),
    beans: bag,
  }));
}

/** The latest roast first; a bag without a date comes last. */
export function byLatestRoast(a: JoinBag, b: JoinBag): number {
  const roasted = ({ beans }: JoinBag) =>
    storedTime(beans[0].roastingDate) ?? -Infinity;
  const [first, second] = [roasted(a), roasted(b)];
  return first === second ? 0 : second - first;
}

/**
 * The bags that those of `own` can be joined with: all others that the user has not roasted,
 * those of the same roaster first, then by name.
 */
export function bagsToJoin(
  beans: readonly StoredBean[],
  own: readonly StoredBean[],
): JoinBag[] {
  const units = new Set(joinBags(own).map(({ unit }) => unit));
  const roasterOf = (bean: StoredBean | undefined) =>
    spelledKey(storedText(bean?.roaster));
  const roaster = roasterOf(own[0]);
  return joinBags(beans)
    .filter((bag) => !units.has(bag.unit) && !bag.beans.some(isSelfRoasted))
    .map((bag) => ({
      bag,
      isElsewhere: roaster === '' || roasterOf(bag.beans[0]) !== roaster,
      name: storedText(bag.beans[0].name).trim(),
    }))
    .sort(
      (a, b) =>
        Number(a.isElsewhere) - Number(b.isElsewhere) ||
        a.name.localeCompare(b.name) ||
        byLatestRoast(a.bag, b.bag),
    )
    .map(({ bag }) => bag);
}

/** Whether `own` can be joined with any other bag. */
export function canJoin(
  beans: readonly StoredBean[],
  own: readonly StoredBean[],
): boolean {
  const ownUuids = new Set(own.map(({ config }) => config.uuid));
  return (
    !own.some(isSelfRoasted) &&
    beans.some(
      (bean) => !ownUuids.has(bean.config.uuid) && !isSelfRoasted(bean),
    )
  );
}
