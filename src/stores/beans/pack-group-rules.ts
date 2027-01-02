import { IBean } from '../../interfaces/bean/iBean';
import { groupedBy } from '../core/grouped-by';
import { DeepReadonly } from '../core/read-only';
import { storedText } from './bean-page-rules';
import { isSelfRoasted } from './bean-rules';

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
  return groupOfBag(bag) || bagKey(bean);
}

/** The group a bag was put into, '' for none. */
export function groupOfBag(
  bag: readonly Pick<PackBean, 'packGroupId'>[],
): string {
  for (const { packGroupId } of bag) {
    const group = storedText(packGroupId);
    if (group) {
      return group;
    }
  }
  return '';
}

/** The bags of each group by its key, each bag with its beans. */
export type PackGroups<T = DeepReadonly<IBean>> = ReadonlyMap<
  string,
  readonly (readonly T[])[]
>;

/**
 * The groups of at least two bags by their key, each with the beans of its
 * bags, all in stored order. A group left with one bag is none.
 */
export function packGroups<T extends PackBean>(
  beans: readonly T[],
): PackGroups<T> {
  const bags = groupedBy(beans, bagKey);
  const groups = groupedBy([...bags.values()], (bag) =>
    packGroupKey(bag[0], bag),
  );
  return new Map([...groups].filter(([, joined]) => joined.length > 1));
}

/** The bags of the group the bean `uuid` is in; undefined without a group. */
export function packsOf<T extends PackBean>(
  beans: readonly T[],
  uuid: string,
): readonly (readonly T[])[] | undefined {
  return [...packGroups(beans).values()].find((bags) =>
    bags.some((bag) => holds(bag, uuid)),
  );
}

/** The bean `uuid` with the other portions of its bag; empty when it is gone. */
export function bagOf<T extends PackBean>(
  beans: readonly T[],
  uuid: string,
): readonly T[] {
  const bean = beans.find(({ config }) => config.uuid === uuid);
  return bean ? beans.filter((other) => bagKey(other) === bagKey(bean)) : [];
}

function holds(bag: readonly PackBean[], uuid: string): boolean {
  return bag.some(({ config }) => config.uuid === uuid);
}

type StoredBean = DeepReadonly<IBean>;

/** The two fields that joining and separating bags write. */
interface PackFields {
  readonly packGroupId: string;
  readonly favourite: boolean;
}

function packFields(
  bean: Pick<StoredBean, 'packGroupId' | 'favourite'>,
): PackFields {
  return {
    packGroupId: storedText(bean.packGroupId),
    favourite: !!bean.favourite,
  };
}

/**
 * Copies of the beans whose fields change. Of several with one uuid only the
 * first is written: the storage would put the last one in its place.
 */
function rewritten(
  beans: readonly StoredBean[],
  fieldsOf: (bean: StoredBean, now: PackFields) => PackFields,
): IBean[] {
  const seen = new Set<string>();
  return beans.flatMap((bean) => {
    if (seen.has(bean.config.uuid)) {
      return [];
    }
    seen.add(bean.config.uuid);
    const now = packFields(bean);
    const next = fieldsOf(bean, now);
    return next.packGroupId === now.packGroupId &&
      next.favourite === now.favourite
      ? []
      : [{ ...(structuredClone(bean) as IBean), ...next }];
  });
}

/** In one group; a heart one of them has goes to all that are in stock. */
function grouped(
  beans: readonly StoredBean[],
  packGroupId: string,
  heart: boolean,
): IBean[] {
  return rewritten(beans, (bean, now) => ({
    packGroupId,
    favourite: now.favourite || (heart && !bean.finished),
  }));
}

function ungrouped(beans: readonly StoredBean[]): IBean[] {
  return rewritten(beans, (_bean, now) => ({ ...now, packGroupId: '' }));
}

/** Those of `beans` their one heart stands for: not archived, or all once all of them are. */
function heartScope<T extends Pick<StoredBean, 'finished'>>(
  beans: readonly T[],
): readonly T[] {
  const inStock = beans.filter((bean) => !bean.finished);
  return inStock.length ? inStock : beans;
}

/**
 * Whether the heart of one card for these beans is full: one in stock is a
 * favourite, or one of all when none is in stock.
 */
export function hasHeart(
  beans: readonly Pick<StoredBean, 'finished' | 'favourite'>[],
): boolean {
  return heartScope(beans).some((bean) => bean.favourite);
}

/**
 * The beans that change when the heart of the bean `uuid` is set or taken
 * away: one heart for all bags of its group, else for all portions of its
 * bag. Undefined when it is gone.
 */
export function heartSet(
  beans: readonly StoredBean[],
  uuid: string,
  favourite: boolean,
): readonly IBean[] | undefined {
  const bag = bagOf(beans, uuid);
  return bag.length
    ? rewritten(
        heartScope(packsOf(beans, uuid)?.flat() ?? bag),
        (_bean, now) => ({ ...now, favourite }),
      )
    : undefined;
}

/**
 * The beans that change when the bags of `uuids` are joined with the one of
 * `from`, all with their groups so far. The group of `from` stays, else the
 * first one of `uuids`. Undefined when `from` is gone, fewer than two bags
 * are left, one of them was roasted by the user or nothing would change.
 */
export function joined(
  beans: readonly StoredBean[],
  uuids: readonly string[],
  from: string | undefined,
  newId: () => string,
): readonly IBean[] | undefined {
  const named = (from === undefined ? uuids : [from, ...uuids]).map((uuid) =>
    bagOf(beans, uuid),
  );
  if (from !== undefined && !named[0].length) {
    return undefined;
  }
  const groups = named.map(groupOfBag).filter((group) => group !== '');
  const keys = new Set(named.flat().map(bagKey));
  const bags = [...groupedBy(beans, bagKey)]
    .filter(([key, bag]) => keys.has(key) || groups.includes(groupOfBag(bag)))
    .map(([, bag]) => bag);
  const all = bags.flat();
  if (bags.length < 2 || all.some(isSelfRoasted)) {
    return undefined;
  }
  const changed = grouped(all, groups[0] ?? newId(), hasHeart(all));
  return changed.length ? changed : undefined;
}

/**
 * The beans that change when the bag of the bean `uuid` leaves its group; a
 * bag left alone leaves it too. Undefined when it is in no group.
 */
export function takenOut(
  beans: readonly StoredBean[],
  uuid: string,
): readonly IBean[] | undefined {
  const bags = packsOf(beans, uuid);
  return (
    bags &&
    ungrouped(
      (bags.length === 2
        ? bags
        : bags.filter((bag) => holds(bag, uuid))
      ).flat(),
    )
  );
}

/** The beans that change when all bags of a group stand alone again. */
export function separated(
  beans: readonly StoredBean[],
  group: string,
): readonly IBean[] | undefined {
  const bags = packGroups(beans).get(group);
  return bags && ungrouped(bags.flat());
}

/**
 * What is stored when `bean` was bought again after the bean `from`: with
 * `join` both bags are in one group and the heart of the card stays one.
 * Undefined when `from` is gone, or a bag to join was roasted by the user.
 */
export function boughtAgain(
  beans: readonly StoredBean[],
  from: string,
  bean: IBean,
  join: boolean,
  newId: () => string,
): { readonly add: IBean; readonly update: readonly IBean[] } | undefined {
  const bag = bagOf(beans, from);
  if (!bag.length) {
    return undefined;
  }
  if (!join) {
    return { add: { ...bean, packGroupId: '' }, update: [] };
  }
  if ([...bag, bean].some(isSelfRoasted)) {
    return undefined;
  }
  const packs = packsOf(beans, from)?.flat() ?? bag;
  const packGroupId = groupOfBag(bag) || newId();
  const heart = hasHeart(packs);
  return {
    add: { ...bean, packGroupId, favourite: heart || !!bean.favourite },
    update: grouped(packs, packGroupId, heart),
  };
}

/** The fields of a bean before and after bags were joined or separated. */
export interface PackChange {
  readonly uuid: string;
  readonly before: PackFields;
  readonly after: PackFields;
}

/**
 * What writing `update` changes, to take it back: for every bean of the bags
 * concerned, also one that stays as it is.
 */
export function packChanges(
  beans: readonly StoredBean[],
  update: readonly IBean[],
): readonly PackChange[] {
  const keys = new Set(update.map(bagKey));
  const next = new Map(update.map((bean) => [bean.config.uuid, bean]));
  return beans
    .filter((bean) => keys.has(bagKey(bean)))
    .map((bean) => ({
      uuid: bean.config.uuid,
      before: packFields(bean),
      after: packFields(next.get(bean.config.uuid) ?? bean),
    }));
}

/**
 * The beans that change when `changes` are taken back. Each field returns
 * only where it still has the value of then, so a change made since stays.
 * A portion split off a bag since then goes with its bag.
 */
export function packChangesUndone(
  beans: readonly StoredBean[],
  changes: readonly PackChange[],
): readonly IBean[] {
  const own = new Map(changes.map((change) => [change.uuid, change]));
  const ofBag = new Map<string, PackChange>();
  for (const bean of beans) {
    const change = own.get(bean.config.uuid);
    if (change && !ofBag.has(bagKey(bean))) {
      ofBag.set(bagKey(bean), change);
    }
  }
  return rewritten(beans, (bean, now) => {
    const change = own.get(bean.config.uuid) ?? ofBag.get(bagKey(bean));
    if (!change) {
      return now;
    }
    const { before, after } = change;
    return {
      packGroupId:
        now.packGroupId === after.packGroupId
          ? before.packGroupId
          : now.packGroupId,
      favourite:
        now.favourite === after.favourite ? before.favourite : now.favourite,
    };
  });
}
