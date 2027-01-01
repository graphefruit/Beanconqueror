import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { BeanRow } from './bean-list-rules';

type StoredBean = Pick<DeepReadonly<IBean>, 'finished'> & {
  readonly config: { readonly uuid: string };
};

/** The cards of the list and every stored bean by its uuid. */
export interface BesideList<T> {
  readonly rows: readonly BeanRow<T>[];
  readonly stored: ReadonlyMap<string, T>;
}

/** The bean that stood beside the list, and the list as it was then. */
export interface ShownBeside<T> {
  readonly uuid: string;
  readonly list: BesideList<T>;
}

/** The beans a card stands for: several bags, the portions of one, or the one bean. */
function beansOf<T>(row: BeanRow<T>): readonly T[] {
  return (
    row.packs?.beans ?? (row.portions.length > 1 ? row.portions : [row.bean])
  );
}

/** Whether `row` is the card of the bean `uuid`, also as a portion of a bag or one of several bags. */
export function rowHolds(
  row: BeanRow<Pick<StoredBean, 'config'>>,
  uuid: string,
): boolean {
  return beansOf(row).some((bean) => bean.config.uuid === uuid);
}

/**
 * The bean a wide screen shows beside the list: at first the one of the first card, then
 * the one shown before. It stays while only the search or the filters hide its card; once
 * it is deleted, or archived where the archive does not show, the one after it follows,
 * else the one before.
 */
export function beanBeside<T extends StoredBean>(
  list: BesideList<T>,
  before: ShownBeside<T> | undefined,
): string | undefined {
  const first = list.rows[0]?.bean.config.uuid;
  if (!before) {
    return first;
  }
  const { uuid, list: then } = before;
  const now = list.stored.get(uuid);
  const justArchived =
    now?.finished === true && then.stored.get(uuid)?.finished !== true;
  if (now && !(justArchived && !list.rows.some((row) => rowHolds(row, uuid)))) {
    return uuid;
  }
  const beans = then.rows.flatMap(beansOf).map((bean) => bean.config.uuid);
  const at = beans.indexOf(uuid);
  return (
    [...beans.slice(at + 1), ...beans.slice(0, Math.max(at, 0)).reverse()].find(
      (other) => list.rows.some((row) => rowHolds(row, other)),
    ) ?? first
  );
}
