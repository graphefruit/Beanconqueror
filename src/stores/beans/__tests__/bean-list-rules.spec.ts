import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import {
  beansByName,
  countBySegment,
  isActiveBean,
  perSegment,
  segmentOf,
} from '../bean-list-rules';

const FROZEN_AT = '2026-01-10T10:00:00.000Z';
const THAWED_AT = '2026-02-10T10:00:00.000Z';

function entry(name: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), { name }, fields);
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('bean list rules', () => {
  it('puts a bean in the tab of the bean list', () => {
    expect(segmentOf(entry('a'))).toBe('open');
    expect(segmentOf(entry('a', { frozenDate: FROZEN_AT }))).toBe('frozen');
    expect(
      segmentOf(entry('a', { frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT })),
    ).toBe('open');
    expect(
      segmentOf(entry('a', { finished: true, frozenDate: FROZEN_AT })),
    ).toBe('archive');
  });

  it('gives the same tab as the bean methods', () => {
    for (const fields of [
      {},
      { frozenDate: FROZEN_AT },
      { unfrozenDate: THAWED_AT },
      { frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT },
    ]) {
      const bean = Object.assign(new Bean(), fields);
      expect(segmentOf(bean) === 'frozen').toBe(bean.isFrozen());
    }
  });

  it('takes a bean as available that is neither archived nor frozen, as the list does', () => {
    expect(isActiveBean(entry('a'))).toBeTrue();
    expect(
      isActiveBean(
        entry('a', { frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT }),
      ),
    ).toBeTrue();
    expect(isActiveBean(entry('a', { frozenDate: FROZEN_AT }))).toBeFalse();
    expect(isActiveBean(entry('a', { finished: true }))).toBeFalse();
  });

  it('counts the beans of each tab', () => {
    expect(
      countBySegment([
        entry('a'),
        entry('b'),
        entry('c', { frozenDate: FROZEN_AT }),
        entry('d', { finished: true }),
      ]),
    ).toEqual({ open: 2, frozen: 1, archive: 1 });
    expect(countBySegment([])).toEqual({ open: 0, frozen: 0, archive: 0 });
  });

  it('sorts the stored beans by name as beans', () => {
    const beans = beansByName([entry('Kenya'), entry('brazil'), entry('Peru')]);

    expect(beans.map((bean) => bean.name)).toEqual(['brazil', 'Kenya', 'Peru']);
    expect(beans[0]).toBeInstanceOf(Bean);
    expect(beans[0].isFrozen()).toBeFalse();
  });

  it('makes one value for each tab', () => {
    const lists = perSegment(() => [] as string[]);

    lists.open.push('a');

    expect(lists).toEqual({ open: ['a'], archive: [], frozen: [] });
  });
});
