import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanPageFilter } from '../../../interfaces/bean/iBeanPageFilter';
import {
  beanFilterCount,
  beanFilterValues,
  beanListRows,
  BeanListView,
  beanPickRows,
  beansByName,
  beanSearchTexts,
  beanSheetCounts,
  countBySegment,
  isActiveBean,
  offeredStates,
  perSegment,
  segmentOf,
  withoutBeanFilterValue,
} from '../bean-list-rules';
import { packGroups } from '../pack-group-rules';

const FROZEN_AT = '2026-01-10T10:00:00.000Z';
const THAWED_AT = '2026-02-10T10:00:00.000Z';

function origin(fields: Partial<IBeanInformation>): IBeanInformation {
  return fields as IBeanInformation;
}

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

  const heads = (result: {
    rows: { key: string; head?: { state: string; count: number } }[];
  }) => result.rows.map((row) => [row.key, row.head?.state, row.head?.count]);

  it('shows the beans in stock by default, also for an old empty choice', () => {
    for (const states of [['open'], []] as const) {
      const result = beanListRows(all, { query: '', states });

      expect(keys(result)).toEqual(['stock']);
      expect(result.shown).toBe(1);
      expect(result.counts).toEqual({ open: 1, frozen: 1, archive: 1 });
      expect(result.archived).toBe(1);
      expect(result.rows[0].head).toBeUndefined();
    }
  });

  it('shows the states ticked together, without a head for one state', () => {
    expect(keys(beanListRows(all, { query: '', states: ['frozen'] }))).toEqual([
      'frozen',
    ]);
    expect(
      beanListRows(all, { query: '', states: ['frozen'] }).rows[0].head,
    ).toBeUndefined();
    expect(
      heads(beanListRows(all, { query: '', states: ['open', 'frozen'] })),
    ).toEqual([
      ['stock', 'open', 1],
      ['frozen', 'frozen', 1],
    ]);
    expect(beanListRows(all, { query: '', states: ['archive'] }).archived).toBe(
      0,
    );
  });

  it('groups by state in the order in stock, frozen, archived, each sorted as passed', () => {
    const beans = [
      bean('a1', { finished: true }),
      bean('f1', { frozenDate: FROZEN }),
      bean('s1'),
      bean('a2', { finished: true }),
      bean('s2'),
    ];
    const result = beanListRows(beans, {
      query: '',
      states: ['archive', 'frozen', 'open'],
    });

    expect(heads(result)).toEqual([
      ['s1', 'open', 2],
      ['s2', undefined, undefined],
      ['f1', 'frozen', 1],
      ['a1', 'archive', 2],
      ['a2', undefined, undefined],
    ]);
  });

  it('counts the cards of a state in its head, a frozen bag as one', () => {
    const bag = { frozenDate: FROZEN, frozenGroupId: 'bag' };
    const beans = [
      stock,
      bean('p1', bag),
      bean('p2', bag),
      bean('p3', bag),
      bean('f2', { frozenDate: FROZEN }),
    ];
    const result = beanListRows(beans, {
      query: '',
      states: ['open', 'frozen'],
    });

    expect(heads(result)).toEqual([
      ['stock', 'open', 1],
      ['group-bag-frozen', 'frozen', 2],
      ['f2', undefined, undefined],
    ]);
    // The states are counted as the heads count them, also those not shown.
    expect(result.counts).toEqual({ open: 1, frozen: 2, archive: 0 });
    expect(
      beanListRows(beans, { query: '', states: ['open'] }).counts.frozen,
    ).toBe(2);
  });

  it('heads only the states that have beans', () => {
    expect(
      heads(beanListRows([stock], { query: '', states: ['open', 'frozen'] })),
    ).toEqual([['stock', undefined, undefined]]);
  });

  it('finds over all states while searching, grouped by state', () => {
    const result = beanListRows(all, { query: 'x', states: ['open'] });

    expect(heads(result)).toEqual([
      ['stock', 'open', 1],
      ['frozen', 'frozen', 1],
      ['archived', 'archive', 1],
    ]);
    expect(result.archived).toBe(0);
  });

  it('ignores a search of only spaces', () => {
    expect(keys(beanListRows(all, { query: '  ', states: ['open'] }))).toEqual([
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
      ['group-bag-frozen', 2],
      ['single', 0],
    ]);
    expect(result.rows[0].bean.config.uuid).toBe('p1');
    expect(result.shown).toBe(3);
  });

  it('keeps the bag the portions came from on a card of its own and groups the portions per state', () => {
    // Freezing gives the original bag the group id of its portions.
    const thawed = { frozenDate: FROZEN, unfrozenDate: FROZEN };
    const beans = [
      bean('original', { frozenGroupId: 'bag' }),
      bean('used', { ...thawed, finished: true, frozenGroupId: 'bag' }),
      bean('t1', { ...thawed, frozenGroupId: 'bag' }),
      bean('p1', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      bean('t2', { ...thawed, frozenGroupId: 'bag' }),
      bean('p2', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      bean('used2', {
        frozenDate: FROZEN,
        finished: true,
        frozenGroupId: 'bag',
      }),
    ];
    const result = beanListRows(beans, { query: 'x', states: ['open'] });

    expect(
      result.rows.map((row) => [
        row.key,
        row.bean.config.uuid,
        row.portions.map((portion) => portion.config.uuid),
      ]),
    ).toEqual([
      ['original', 'original', []],
      ['group-bag-open', 't1', ['t1', 't2']],
      ['group-bag-frozen', 'p1', ['p1', 'p2']],
      ['group-bag-archive', 'used', ['used', 'used2']],
    ]);
    expect(result.rows[0].head).toEqual({ state: 'open', count: 2 });
    expect(result.rows[2].head).toEqual({ state: 'frozen', count: 1 });
    expect(result.counts).toEqual({ open: 2, frozen: 1, archive: 1 });
    expect(result.shown).toBe(7);
    // The note under an empty list names archived beans, not cards.
    expect(beanListRows(beans, { query: '', states: ['open'] }).archived).toBe(
      2,
    );
  });

  it('shows a single portion of a state on a card of its own', () => {
    const beans = [
      bean('t1', {
        frozenDate: FROZEN,
        unfrozenDate: FROZEN,
        frozenGroupId: 'bag',
      }),
      bean('p1', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      bean('p2', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
    ];
    const result = beanListRows(beans, {
      query: '',
      states: ['open', 'frozen'],
    });

    expect(result.rows.map((row) => [row.key, row.portions.length])).toEqual([
      ['t1', 0],
      ['group-bag-frozen', 2],
    ]);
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
    expect(beanFilterCount(none, none, ['open'])).toBe(0);
    // A stored filter of an older version lacks the roasters.
    expect(
      beanFilterCount({ ...none, bean_roaster: undefined }, none, ['open']),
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
      self_roasted: true,
      rating: { upper: 5, lower: 3 },
      roast_range: { upper: 4, lower: 1 },
      bean_roasting_type: ['FILTER', 'OMNI'],
      roastingDateStart: '2026-01-01',
      roastingDateEnd: '2026-02-01',
      bean_roaster: ['The Barn', 'Bonanza', 'The Barn'],
    } as unknown as IBeanPageFilter;

    it('names the states only when they differ from the beans in stock', () => {
      expect(beanFilterValues(none, none, ['open'])).toEqual([]);
      expect(
        beanFilterValues(none, none, ['open', 'frozen']).map((one) => one.key),
      ).toEqual(['state:open', 'state:frozen']);
    });

    it('has none for a range that leaves nothing out, however it was stored', () => {
      const whole = {
        ...none,
        rating: { lower: 0, upper: 5 },
        roast_range: { lower: 0, upper: 5 },
      };

      expect(beanFilterValues(whole, none, ['open'])).toEqual([]);
    });

    it('names states, each type and roaster, ranges and dates', () => {
      expect(
        beanFilterValues(set, none, ['frozen']).map((one) => one.key),
      ).toEqual([
        'favourite',
        'self_roasted',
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
      expect(without('self_roasted').filter.self_roasted).toBeFalse();
      expect(without('self_roasted').filter.favourite).toBeTrue();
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
      const next = withoutBeanFilterValue(
        one,
        none,
        ['open'],
        'roaster:Bonanza',
      );
      expect('bean_roaster' in next.filter).toBeFalse();
      expect(one.bean_roaster).toEqual(['Bonanza']);
    });

    it('falls back to the beans in stock when the last state goes', () => {
      expect(
        withoutBeanFilterValue(none, none, ['frozen'], 'state:frozen').states,
      ).toEqual(['open']);
      expect(
        withoutBeanFilterValue(none, none, ['open', 'frozen'], 'state:open')
          .states,
      ).toEqual(['frozen']);
    });
  });
});

describe('bean sheet counts', () => {
  const beans = [
    entry('a', { roaster: 'Barn', favourite: true }),
    entry('b', { roaster: 'Barn', finished: true, favourite: true }),
    entry('c', { roaster: 'Coffee Collective', finished: true }),
    entry('d', {
      roaster: 'Barn',
      frozenDate: FROZEN_AT,
      favourite: true,
      bean_roast_information: { bean_uuid: 'green' } as never,
    }),
  ];
  const roasters = (view: BeanListView) => [
    ...beanSheetCounts(beans, view).roasters,
  ];

  it('counts only the beans in stock by default, as the result does', () => {
    expect(roasters({ query: '', states: ['open'] })).toEqual([['Barn', 1]]);
    expect(beanSheetCounts(beans, { query: '', states: ['open'] })).toEqual(
      jasmine.objectContaining({ favourite: 1, selfRoasted: 0 }),
    );
  });

  it('counts the states ticked, also together', () => {
    expect(roasters({ query: '', states: ['open', 'frozen'] })).toEqual([
      ['Barn', 2],
    ]);
    expect(roasters({ query: '', states: ['archive'] })).toEqual([
      ['Barn', 1],
      ['Coffee Collective', 1],
    ]);
    expect(
      beanSheetCounts(beans, { query: '', states: ['open', 'frozen'] }),
    ).toEqual(jasmine.objectContaining({ favourite: 2, selfRoasted: 1 }));
  });

  it('counts all states while searching', () => {
    expect(roasters({ query: 'x', states: ['open'] })).toEqual([
      ['Barn', 3],
      ['Coffee Collective', 1],
    ]);
    expect(beanSheetCounts(beans, { query: 'x', states: ['open'] })).toEqual(
      jasmine.objectContaining({ favourite: 3, selfRoasted: 1 }),
    );
  });

  it('counts as one filter per value would, for beans in every state', () => {
    const states: Partial<IBean>[] = [
      {},
      { finished: true },
      { frozenDate: FROZEN_AT },
      { frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT },
      { finished: true, frozenDate: FROZEN_AT },
      { frozenDate: FROZEN_AT, frozenGroupId: 'bag' },
    ];
    const many = Array.from({ length: 60 }, (_, at) =>
      entry(`bean ${at}`, {
        ...states[at % states.length],
        roaster: ['Barn', 'Bonanza', '', 'barn'][at % 4],
        favourite: at % 3 === 0,
        ...(at % 5 === 0
          ? { bean_roast_information: { bean_uuid: 'green' } as never }
          : {}),
      }),
    );
    const views: BeanListView[] = [
      { query: '', states: ['open'] },
      { query: '', states: [] },
      { query: '', states: ['frozen'] },
      { query: '', states: ['open', 'archive'] },
      { query: '', states: ['open', 'frozen', 'archive'] },
      { query: 'x', states: ['open'] },
    ];
    for (const view of views) {
      const shown = many.filter((bean) =>
        (view.query.trim() !== ''
          ? ['open', 'frozen', 'archive']
          : view.states.length > 0
            ? view.states
            : ['open']
        ).includes(segmentOf(bean)),
      );
      const counts = beanSheetCounts(many, view);
      expect(counts.favourite).toBe(shown.filter((b) => b.favourite).length);
      expect(counts.selfRoasted).toBe(
        shown.filter((b) => !!b.bean_roast_information?.bean_uuid).length,
      );
      for (const roaster of new Set(many.map((b) => b.roaster))) {
        expect(counts.roasters.get(roaster) ?? 0).toBe(
          shown.filter((b) => b.roaster === roaster).length,
        );
      }
    }
  });

  it('reads the state of each bean once for all its counts', () => {
    let reads = 0;
    const watched = beans.map((bean) => {
      const copy = { ...bean };
      Object.defineProperty(copy, 'finished', {
        get: () => {
          reads++;
          return bean.finished;
        },
      });
      return copy;
    });

    beanSheetCounts(watched, { query: '', states: ['open'] });

    expect(reads).toBe(beans.length);
  });
});

describe('offered states', () => {
  it('keeps the states chosen that the list offers, in the order of the groups', () => {
    expect(
      offeredStates(['archive', 'open'], ['open', 'frozen', 'archive']),
    ).toEqual(['open', 'archive']);
    expect(offeredStates(['frozen', 'open'], ['open', 'archive'])).toEqual([
      'open',
    ]);
  });

  it('shows the beans in stock when none chosen is offered', () => {
    expect(offeredStates(['frozen'], ['open'])).toEqual(['open']);
    expect(offeredStates([], ['open', 'frozen'])).toEqual(['open']);
  });
});

describe('bean search texts', () => {
  it('lists name, roaster, notes, aromatics, each origin, frozen id and EAN; numbers as text', () => {
    const bean = entry('Kenia', {
      roaster: 'Nord',
      note: 'note',
      aromatics: 'aroma',
      frozenId: 'K07',
      ean_article_number: '400',
      bean_information: [
        origin({
          country: 'Kenya',
          region: 'Nyeri',
          farm: 'Gatomboya',
          farmer: 'Coop',
          elevation: '1800',
          harvest_time: '2025',
          variety: 'SL28',
          processing: 'Washed',
        }),
      ],
    });
    expect(beanSearchTexts(bean)).toEqual([
      'note',
      'Kenia',
      'Nord',
      'aroma',
      'SL28',
      'Kenya',
      'Nyeri',
      'Gatomboya',
      'Coop',
      '2025',
      '1800',
      'Washed',
      'K07',
      '400',
    ]);
    expect(
      beanSearchTexts({ ...bean, name: 1910 as unknown as string }),
    ).toContain('1910');
  });
});

describe('bean pick rows', () => {
  const beans = [
    entry('Zeta', { roaster: 'Nord' }),
    entry('Alpha', { finished: true, roaster: 'Süd' }),
    entry('Beta', { frozenDate: FROZEN_AT, frozenGroupId: 'bag' }),
    entry('Beta', { frozenDate: FROZEN_AT, frozenGroupId: 'bag' }),
    entry('Ägypten', { roaster: 'Nord' }),
  ].map((bean, at) => ({
    ...bean,
    config: { ...bean.config, uuid: `b${at}` },
  }));
  const shown = (query: string) =>
    beanPickRows(beans, query).map(
      (row) =>
        `${row.head ? `[${row.head.state} ${row.head.count}] ` : ''}${row.bean.name}`,
    );

  it('offers every bean, each portion of a bag on its own, by name under the head of its state', () => {
    expect(shown('')).toEqual([
      '[open 2] Ägypten',
      'Zeta',
      '[frozen 2] Beta',
      'Beta',
      '[archive 1] Alpha',
    ]);
    expect(beanPickRows(beans, '').map((row) => row.key)).toEqual([
      'b4',
      'b0',
      'b2',
      'b3',
      'b1',
    ]);
  });

  it('puts the pinned first in their state, the rest by name', () => {
    const pinned = beanPickRows(beans, '', ['b0', 'b3', 'b1']).map(
      (row) => `${row.head ? `[${row.head.state}] ` : ''}${row.key}`,
    );
    expect(pinned).toEqual([
      '[open] b0',
      'b4',
      '[frozen] b3',
      'b2',
      '[archive] b1',
    ]);
  });

  it('puts the bags of one coffee together, with one box for all where none is left out', () => {
    const bag = (uuid: string, fields: Partial<IBean>) => {
      const bean = entry('Kiambu', { packGroupId: 'kiambu', ...fields });
      bean.config.uuid = uuid;
      return bean;
    };
    const coffee = [
      bag('old', { finished: true }),
      bag('ice', { frozenDate: FROZEN_AT, frozenId: 'K07' }),
      bag('new', {}),
    ];
    const other = bag('other', { packGroupId: '', frozenDate: FROZEN_AT });
    const all = [...coffee, other];
    const shownOf = (query: string, pinned: readonly string[] = []) =>
      beanPickRows(all, query, pinned, packGroups(all)).map((row) =>
        [
          row.head && `[${row.head.state} ${row.head.count}]`,
          row.all && `(${row.all.bags}: ${row.all.uuids.join()})`,
          row.key,
          row.packed && 'packed',
          row.archived && 'archived',
        ]
          .filter((part) => part)
          .join(' '),
      );

    expect(shownOf('')).toEqual([
      '[open 1] (3: new,ice,old) new packed',
      'ice packed',
      'old packed archived',
      '[frozen 2] other',
    ]);
    expect(shownOf('', ['old'])).toEqual(shownOf(''));
    // Only one of them has the frozen id.
    expect(shownOf('k07')).toEqual(['ice packed']);
  });

  it('finds by name or roaster, the heads counting the hits', () => {
    expect(shown('aegy')).toEqual(['Ägypten']);
    expect(shown('nord')).toEqual(['Ägypten', 'Zeta']);
    expect(shown('a')).toEqual(['[open 1] Ägypten', '[archive 1] Alpha']);
  });

  it('finds by what the bean list searches: frozen id, EAN, origin, notes and aromatics', () => {
    const more = [
      entry('Kenia', {
        frozenId: 'K07',
        ean_article_number: '4006381333931',
        note: 'Gift from Anna',
        aromatics: 'Blackcurrant',
        bean_information: [origin({ farm: 'Gatomboya', variety: 'SL28' })],
      }),
    ];
    const found = (query: string) =>
      beanPickRows(more, query).map((row) => row.bean.name);

    for (const query of ['k07', '400638', 'anna', 'blackc', 'gatom', 'sl28']) {
      expect(found(query)).withContext(query).toEqual(['Kenia']);
    }
    expect(found('xyz')).toEqual([]);
  });

  it('offers every bean without a search, also one without any text', () => {
    const blank = {
      ...entry(''),
      name: null as unknown as string,
      roaster: undefined as unknown as string,
    };
    expect(beanPickRows([blank], '').length).toBe(1);
  });
});
