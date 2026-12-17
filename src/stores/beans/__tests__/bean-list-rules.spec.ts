import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../../interfaces/bean/iBeanPageFilter';
import {
  beanFilterCount,
  beanFilterValues,
  beanListRows,
  beansByName,
  countBySegment,
  isActiveBean,
  perSegment,
  roasterCounts,
  segmentOf,
  withoutBeanFilterValue,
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

  it('sorts the stored beans by name into a new list', () => {
    const entries = [entry('Kenya'), entry('brazil'), entry('Peru')];

    const beans = beansByName(entries);

    expect(beans.map((bean) => bean.name)).toEqual(['brazil', 'Kenya', 'Peru']);
    expect(entries.map((bean) => bean.name)).toEqual([
      'Kenya',
      'brazil',
      'Peru',
    ]);
  });

  it('makes one value for each tab', () => {
    const lists = perSegment(() => [] as string[]);

    lists.open.push('a');

    expect(lists).toEqual({ open: ['a'], archive: [], frozen: [] });
  });
});

describe('bean list view', () => {
  const FROZEN = '2026-01-10T10:00:00.000Z';
  const bean = (
    uuid: string,
    fields: Partial<{
      finished: boolean;
      frozenDate: string;
      unfrozenDate: string;
      frozenGroupId: string;
    }> = {},
  ) => ({
    config: { uuid },
    finished: false,
    frozenDate: '',
    unfrozenDate: '',
    frozenGroupId: '',
    ...fields,
  });
  const stock = bean('stock');
  const frozen = bean('frozen', { frozenDate: FROZEN });
  const archived = bean('archived', { finished: true });
  const all = [stock, frozen, archived];

  const keys = (result: { rows: { key: string }[] }) =>
    result.rows.map((row) => row.key);

  it('shows the beans in stock unless a state is ticked', () => {
    const result = beanListRows(all, { query: '', states: [] });

    expect(keys(result)).toEqual(['stock']);
    expect(result.shown).toBe(1);
    expect(result.counts).toEqual({ open: 1, frozen: 1, archive: 1 });
    expect(result.archived).toBe(1);
  });

  it('shows only the states ticked, in the order given', () => {
    expect(keys(beanListRows(all, { query: '', states: ['frozen'] }))).toEqual([
      'frozen',
    ]);
    expect(
      keys(beanListRows(all, { query: '', states: ['archive', 'frozen'] })),
    ).toEqual(['frozen', 'archived']);
    expect(beanListRows(all, { query: '', states: ['archive'] }).archived).toBe(
      0,
    );
  });

  it('finds over all states while searching', () => {
    const result = beanListRows(all, { query: 'x', states: [] });

    expect(keys(result)).toEqual(['stock', 'frozen', 'archived']);
    expect(result.archived).toBe(0);
  });

  it('ignores a search of only spaces', () => {
    expect(keys(beanListRows(all, { query: '  ', states: [] }))).toEqual([
      'stock',
    ]);
  });

  it('puts the frozen portions of one bag in one row at the first of them', () => {
    const portions = [
      bean('p1', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      stock,
      bean('p2', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      bean('single', { frozenDate: FROZEN, frozenGroupId: 'other' }),
    ];
    const result = beanListRows(portions, { query: '', states: ['frozen'] });

    expect(result.rows.map((row) => [row.key, row.portions.length])).toEqual([
      ['group-bag', 2],
      ['single', 0],
    ]);
    expect(result.rows[0].bean.config.uuid).toBe('p1');
    expect(result.shown).toBe(3);
  });

  it('keeps the bag the portions came from, and archived portions, on cards of their own', () => {
    // Freezing gives the original bag the group id of its portions.
    const beans = [
      bean('original', { frozenGroupId: 'bag' }),
      bean('used', {
        finished: true,
        frozenDate: FROZEN,
        frozenGroupId: 'bag',
      }),
      bean('p1', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      bean('p2', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
    ];
    const result = beanListRows(beans, { query: 'x', states: [] });

    expect(result.rows.map((row) => [row.key, row.portions.length])).toEqual([
      ['original', 0],
      ['used', 0],
      ['group-bag', 2],
    ]);
    expect(result.rows[2].bean.config.uuid).toBe('p1');
  });

  it('counts the filters set: favourites, states and each property', () => {
    const none: IBeanPageFilter = {
      favourite: false,
      rating: { upper: 5, lower: 0 },
      roast_range: { upper: 5, lower: 0 },
      bean_roasting_type: [],
      roastingDateStart: '',
      roastingDateEnd: '',
      bean_roaster: [],
    };
    expect(beanFilterCount(none, none, [])).toBe(0);
    // A stored filter of an older version lacks the roasters.
    expect(
      beanFilterCount({ ...none, bean_roaster: undefined }, none, []),
    ).toBe(0);
    expect(
      beanFilterCount(
        {
          ...none,
          favourite: true,
          rating: { upper: 5, lower: 3 },
          roast_range: { upper: 4, lower: 0 },
          bean_roasting_type: ['FILTER', 'OMNI'],
          roastingDateStart: '2026-01-01',
          roastingDateEnd: '2026-02-01',
          bean_roaster: ['The Barn'],
        } as unknown as IBeanPageFilter,
        none,
        ['frozen', 'archive'],
      ),
    ).toBe(10);
  });

  describe('a chip for each filter value', () => {
    const none: IBeanPageFilter = {
      favourite: false,
      rating: { upper: 5, lower: 0 },
      roast_range: { upper: 5, lower: 0 },
      bean_roasting_type: [],
      roastingDateStart: '',
      roastingDateEnd: '',
      bean_roaster: undefined,
    };
    const set = {
      ...none,
      favourite: true,
      rating: { upper: 5, lower: 3 },
      roast_range: { upper: 4, lower: 1 },
      bean_roasting_type: ['FILTER', 'OMNI'],
      roastingDateStart: '2026-01-01',
      roastingDateEnd: '2026-02-01',
      bean_roaster: ['The Barn', 'Bonanza', 'The Barn'],
    } as unknown as IBeanPageFilter;

    it('names states, each type and roaster, ranges and dates', () => {
      expect(beanFilterValues(none, none, [])).toEqual([]);
      expect(
        beanFilterValues(set, none, ['frozen']).map((one) => one.key),
      ).toEqual([
        'favourite',
        'state:frozen',
        'type:FILTER',
        'type:OMNI',
        'roaster:The Barn',
        'roaster:Bonanza',
        'rating',
        'roast',
        'from:2026-01-01',
        'to:2026-02-01',
      ]);
    });

    it('removes only the value of the chip', () => {
      const without = (key: string) =>
        withoutBeanFilterValue(set, none, ['frozen', 'archive'], key);
      expect(without('roaster:The Barn').filter.bean_roaster).toEqual([
        'Bonanza',
      ]);
      expect(without('type:OMNI').filter.bean_roasting_type).toEqual(
        set.bean_roasting_type.slice(0, 1),
      );
      expect(without('state:frozen')).toEqual({
        filter: set,
        states: ['archive'],
      });
      expect(without('favourite').filter.favourite).toBeFalse();
      expect(without('rating').filter.rating).toEqual(none.rating);
      expect(without('roast').filter.roast_range).toEqual(none.roast_range);
      expect(without('from:2026-01-01').filter.roastingDateStart).toBe('');
      expect(without('to:2026-02-01').filter.roastingDateEnd).toBe('');
      expect(without('unknown')).toEqual({
        filter: set,
        states: ['frozen', 'archive'],
      });
    });

    it('drops the roasters with the last one, which would let no bean pass', () => {
      const one = { ...none, bean_roaster: ['Bonanza'] };
      const next = withoutBeanFilterValue(one, none, [], 'roaster:Bonanza');
      expect('bean_roaster' in next.filter).toBeFalse();
      expect(one.bean_roaster).toEqual(['Bonanza']);
    });
  });
});

describe('roaster counts', () => {
  const beans = [
    entry('a', { roaster: 'Barn' }),
    entry('b', { roaster: 'Barn', finished: true }),
    entry('c', { roaster: 'Coffee Collective', finished: true }),
    entry('d', { roaster: 'Barn', frozenDate: FROZEN_AT }),
  ];

  it('counts only the beans in stock while no state is ticked, as the result does', () => {
    expect([...roasterCounts(beans, { query: '', states: [] })]).toEqual([
      ['Barn', 1],
    ]);
  });

  it('counts the states ticked', () => {
    expect([
      ...roasterCounts(beans, { query: '', states: ['archive'] }),
    ]).toEqual([
      ['Barn', 1],
      ['Coffee Collective', 1],
    ]);
  });

  it('counts all states while searching', () => {
    expect([...roasterCounts(beans, { query: 'x', states: [] })]).toEqual([
      ['Barn', 3],
      ['Coffee Collective', 1],
    ]);
  });
});
