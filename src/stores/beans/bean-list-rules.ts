import { Bean } from '../../classes/bean/bean';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { DeepReadonly } from '../core/read-only';
import { isFrozen } from './bean-rules';

/** The tabs of the bean list and of the bean chooser. */
export type BeanSegment = 'open' | 'archive' | 'frozen';

export function perSegment<T>(create: () => T): Record<BeanSegment, T> {
  return { open: create(), archive: create(), frozen: create() };
}

export function segmentOf(
  bean: Pick<DeepReadonly<IBean>, 'finished' | 'frozenDate' | 'unfrozenDate'>,
): BeanSegment {
  if (bean.finished) {
    return 'archive';
  }
  return isFrozen(bean) ? 'frozen' : 'open';
}

/**
 * An available bean: neither archived nor frozen. The bean list, the widget
 * and the statistics count by this one rule.
 */
export function isActiveBean(
  bean: Pick<DeepReadonly<IBean>, 'finished' | 'frozenDate' | 'unfrozenDate'>,
): boolean {
  return segmentOf(bean) === 'open';
}

/**
 * The stored beans as `Bean`s by name, for the sort helper. Each is only to
 * be read: its nested values are those of the entry and are not frozen in
 * production, so a change would alter the store. The sort helper copies the
 * beans before a view gets them.
 */
export function beansByName(entries: readonly DeepReadonly<IBean>[]): Bean[] {
  return entries
    .map((entry) => {
      const bean = new Bean();
      bean.initializeByObject(entry as IBean);
      return bean;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function countBySegment(
  beans: readonly Pick<
    DeepReadonly<IBean>,
    'finished' | 'frozenDate' | 'unfrozenDate'
  >[],
): Record<BeanSegment, number> {
  const count = perSegment(() => 0);
  for (const bean of beans) {
    count[segmentOf(bean)]++;
  }
  return count;
}

/** The states of a bean the list shows besides those in stock (V5-11 b). */
export type BeanState = 'frozen' | 'archive';

/** What the list shows of the beans that pass the filters. */
export interface BeanListView {
  readonly query: string;
  /** The states ticked under "Filter": only these show; none shows the stock. */
  readonly states: readonly BeanState[];
}

type ListBean = Pick<
  DeepReadonly<IBean>,
  'finished' | 'frozenDate' | 'unfrozenDate' | 'frozenGroupId'
> & { readonly config: { readonly uuid: string } };

/** A card of the list: one bean, or the frozen portions of one bag. */
export interface BeanRow<T> {
  readonly key: string;
  /** The bean of the card; of a bag its first portion. */
  readonly bean: T;
  /** The portions of a bag, the bean among them; empty for one bean. */
  readonly portions: readonly T[];
}

export interface BeanListResult<T> {
  readonly rows: BeanRow<T>[];
  /** The beans on the cards. */
  readonly shown: number;
  /** The beans passing the filters, per state. */
  readonly counts: Record<BeanSegment, number>;
  /** Archived beans passing the filters that the list does not show. */
  readonly archived: number;
}

/**
 * The cards of the bean list (V5 T3) from `beans`, which passed search and
 * filters in their order: a search finds over all states, otherwise only
 * the states ticked show, the beans in stock without one. The portions of
 * a frozen bag share the card of the first of them.
 */
export function beanListRows<T extends ListBean>(
  beans: readonly T[],
  view: BeanListView,
): BeanListResult<T> {
  const searching = view.query.trim() !== '';
  const showing = new Set<BeanSegment>(
    searching
      ? ['open', 'frozen', 'archive']
      : view.states.length > 0
        ? view.states
        : ['open'],
  );
  const counts = countBySegment(beans);
  const shown = beans.filter((bean) => showing.has(segmentOf(bean)));
  return {
    rows: frozenBags(shown),
    shown: shown.length,
    counts,
    archived: showing.has('archive') ? 0 : counts.archive,
  };
}

/** One row per bean; the frozen portions of a bag in the row of the first. */
function frozenBags<T extends ListBean>(beans: readonly T[]): BeanRow<T>[] {
  const bags = new Map<string, T[]>();
  for (const bean of beans) {
    const bag = bean.frozenGroupId;
    if (bag && segmentOf(bean) === 'frozen') {
      bags.set(bag, [...(bags.get(bag) ?? []), bean]);
    }
  }
  const rows: BeanRow<T>[] = [];
  const done = new Set<string>();
  for (const bean of beans) {
    const portions = bean.frozenGroupId
      ? bags.get(bean.frozenGroupId)
      : undefined;
    // The bag the portions came from and thawed or archived portions keep
    // the group id, but each has a card of its own.
    if (!portions || portions.length < 2 || segmentOf(bean) !== 'frozen') {
      rows.push({ key: bean.config.uuid, bean, portions: [] });
    } else if (!done.has(bean.frozenGroupId)) {
      done.add(bean.frozenGroupId);
      rows.push({ key: `group-${bean.frozenGroupId}`, bean, portions });
    }
  }
  return rows;
}

/**
 * The filters set (V5 T3): favourites, each state ticked, and each property
 * that differs from the start `none`; the sort is no filter.
 */
export function beanFilterCount(
  filter: IBeanPageFilter,
  none: IBeanPageFilter,
  states: readonly BeanState[],
): number {
  const differs = (a: unknown, b: unknown) =>
    JSON.stringify(a) !== JSON.stringify(b);
  return (
    [
      filter.favourite,
      differs(filter.rating, none.rating),
      differs(filter.roast_range, none.roast_range),
      (filter.bean_roasting_type ?? []).length > 0,
      (filter.bean_roaster ?? []).length > 0,
      !!filter.roastingDateStart,
      !!filter.roastingDateEnd,
    ].filter(Boolean).length + states.length
  );
}
