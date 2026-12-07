import { Bean } from '../../classes/bean/bean';
import { IBean } from '../../interfaces/bean/iBean';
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
