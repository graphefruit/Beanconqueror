import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { bagKey } from './pack-group-rules';

/** Which bags the app no longer suggests to join, as the settings store them. */

type BagBean = Pick<DeepReadonly<IBean>, 'config' | 'frozenGroupId'>;

const BAG = 'bag:';

/** The entry that declines suggestions for the bag of `bean`. */
export function declinedBagEntry(bean: BagBean): string {
  return BAG + bagKey(bean);
}

/**
 * The entries of `declined` that name the bag of one of the `beans`: by its
 * group of portions or by one of its beans, as splitting a bag gives it a new
 * group.
 */
export function declinedOfBags(
  declined: readonly string[],
  beans: readonly BagBean[],
): readonly string[] {
  const names = new Set(
    beans.flatMap((bean) => [declinedBagEntry(bean), BAG + bean.config.uuid]),
  );
  return declined.filter((entry) => names.has(entry));
}

/** Entries to put into the declined suggestions and to take out of them. */
export interface DeclinedChange {
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** `declined` after the change; bags of which no bean is stored drop out. */
export function declinedAfter(
  declined: readonly string[],
  { added, removed }: DeclinedChange,
  beans: readonly BagBean[],
): string[] {
  const wanted = [...new Set([...declined, ...added])].filter(
    (entry) => !removed.includes(entry),
  );
  const known = new Set(declinedOfBags(wanted, beans));
  return wanted.filter((entry) => !entry.startsWith(BAG) || known.has(entry));
}
