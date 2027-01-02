import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import { beanCardValue } from '../bean-card-rules';
import { beanListRows, BeanListView } from '../bean-list-rules';
import { BeanUsage, NO_USAGE } from '../bean-usage.store';
import {
  bagCostsDiffer,
  openPackFor,
  orderedPacks,
  packCount,
  packsAsOne,
  packsDiffer,
  packsNote,
  packState,
  packSum,
} from '../pack-card-rules';
import { packGroups } from '../pack-group-rules';

const FROZEN = '2026-01-10T10:00:00.000Z';
const THAWED = '2026-02-10T10:00:00.000Z';

function bag(uuid: string, fields: Record<string, unknown> = {}): IBean {
  const bean = Object.assign(new Bean(), { name: 'Kiambu', weight: 250 });
  Object.assign(bean, { packGroupId: 'kiambu' }, fields);
  bean.config.uuid = uuid;
  bean.config.unix_timestamp = 1;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

/** Brews of each bag: how many, their grams and when the last was. */
function used(brews: Record<string, [number, number, number]>) {
  return (uuid: string): BeanUsage => {
    const [count, grams, lastBrewAt] = brews[uuid] ?? [];
    return count ? { brews: count, grams, lastBrewAt } : NO_USAGE;
  };
}

const uuids = (beans: readonly IBean[]) => beans.map((one) => one.config.uuid);

describe('pack-card-rules', () => {
  it('puts opened bags first, then the oldest roast, empty ones last', () => {
    const beans = [
      bag('empty'),
      bag('undated'),
      bag('young', { roastingDate: '2026-02-20' }),
      bag('old', { roastingDate: '2026-02-01' }),
      bag('opened'),
      bag('unweighed', { weight: null }),
    ];
    const usage = used({
      empty: [9, 250, 90],
      opened: [2, 36, 50],
      unweighed: [1, 18, 70],
    });

    expect(uuids(orderedPacks(beans, usage))).toEqual([
      'unweighed',
      'opened',
      'old',
      'young',
      'undated',
      'empty',
    ]);
  });

  it('finds the bag to brew with in place of an archived one', () => {
    const past = bag('past', { finished: true });
    const beans = [
      past,
      bag('frozen', { frozenDate: FROZEN, roastingDate: '2026-01-01' }),
      bag('full', { roastingDate: '2026-02-01' }),
      bag('opened'),
      bag('else', { packGroupId: '' }),
    ];
    const open = (from: readonly IBean[], uuid = 'past') =>
      openPackFor(from, uuid, used({ opened: [2, 36, 50] }))?.config.uuid;

    expect(open(beans)).toBe('opened');
    expect(open(beans.filter((bean) => bean.config.uuid !== 'opened'))).toBe(
      'full',
    );
    expect(open(beans.slice(0, 2))).toBeUndefined();
    expect(open(beans, 'else')).toBeUndefined();
    expect(open(beans, 'gone')).toBeUndefined();
  });

  it('puts the archived bag roasted last first', () => {
    const beans = [
      bag('undated', { finished: true }),
      bag('old', { finished: true, roastingDate: '2026-01-01' }),
      bag('young', { finished: true, roastingDate: '2026-02-01' }),
    ];

    expect(uuids(orderedPacks(beans, used({})))).toEqual([
      'young',
      'old',
      'undated',
    ]);
  });

  it('names a bag opened, full or empty, and nothing without weight and brews', () => {
    const usage = used({ a: [1, 18, 1], b: [3, 250, 1], n: [1, 18, 1] });
    const state = (uuid: string, weight: unknown = 250) =>
      packState(bag(uuid, { weight }), usage);

    expect([state('a'), state('b'), state('c')]).toEqual([
      'opened',
      'empty',
      'full',
    ]);
    expect([state('n', 0), state('x', null), state('x', '250')]).toEqual([
      'opened',
      undefined,
      undefined,
    ]);
  });

  it('counts a bag in three portions once and each thawed portion on its own', () => {
    const portion = (uuid: string, fields = {}) =>
      bag(uuid, { frozenGroupId: 'bag', frozenDate: FROZEN, ...fields });

    expect(packCount(['1', '2', '3'].map((id) => portion(id)))).toEqual({
      packs: 1,
      portions: 0,
    });
    expect(
      packCount([
        bag('other'),
        bag('source', { frozenGroupId: 'bag' }),
        portion('1', { unfrozenDate: THAWED }),
        portion('2', { unfrozenDate: THAWED }),
      ]),
    ).toEqual({ packs: 2, portions: 2 });
  });

  it('sums what is left only where every bag has a weight', () => {
    const usage = used({ a: [1, 18.1, 1] });

    expect(packSum([bag('a'), bag('b')], usage)).toBe(481.9);
    expect(packSum([bag('a'), bag('b', { weight: null })], usage)).toBe(
      undefined,
    );
  });

  describe('packsAsOne', () => {
    it('keeps what all filled bags share and drops what they hold differently', () => {
      const one = packsAsOne([
        bag('a', {
          roaster: '',
          roast_range: 2,
          aromatics: 'Berry',
          frozenDate: FROZEN,
          unfrozenDate: THAWED,
          bean_information: [{ country: '', region: 'Nyeri' }],
        }),
        bag('b', {
          roaster: 'North',
          roast_range: 3,
          aromatics: 'Berry',
          bean_information: [{ country: 'Kenya', region: 'Kiambu' }],
        }),
        bag('c', { roaster: null, bean_information: null }),
      ]);
      const value = (key: 'country' | 'region' | 'roast_range') =>
        beanCardValue(one, key);

      expect(one.config.uuid).toBe('a');
      expect([one.roaster, one.aromatics]).toEqual(['North', 'Berry']);
      expect(value('country')).toEqual({ text: 'Kenya' });
      expect([value('region'), value('roast_range')]).toEqual([
        undefined,
        undefined,
      ]);
      expect(one.frozenDate).toBe('');
    });

    it('takes decaffeinated in only some bags as a difference', () => {
      const yes = bag('a', { decaffeinated: true });

      expect(packsAsOne([yes, bag('b')]).decaffeinated).toBeFalse();
      expect(packsAsOne([yes, { ...yes }]).decaffeinated).toBeTrue();
    });

    it('shares a cost only for the same weight', () => {
      const paid = bag('a', { cost: 10 });

      expect(packsDiffer([paid, bag('b', { cost: 10 })], 'cost')).toBeFalse();
      expect(
        packsDiffer([paid, bag('b', { cost: 10, weight: 500 })], 'cost'),
      ).toBeTrue();
      expect(packsDiffer([paid, bag('b')], 'cost')).toBeFalse();
    });

    it('shares a note unless two bags have different ones', () => {
      const [none, sweet] = [{ note: null }, { note: 'Sweet ' }];

      expect(packsNote([none, sweet])).toBe('Sweet');
      expect(packsNote([none])).toBe('');
      expect(packsNote([sweet, { note: 'Sour' }])).toBeUndefined();
    });
  });

  it('compares what was paid for whole bags, to the cent', () => {
    const third = (cost: unknown) => ({ weight: 50, cost, frozenGroupId: 'i' });
    const whole = bag('a', { weight: 150, cost: '16,90' });
    const split = [5.63, 5.63, 5.64].map((cost, index) =>
      bag(`i${index}`, third(cost)),
    );
    expect(bagCostsDiffer([whole, ...split])).toBeFalse();
    expect(bagCostsDiffer([whole, ...split.slice(1)])).toBeTrue();
    expect(bagCostsDiffer([whole, bag('unpaid', third(0))])).toBeFalse();
  });

  describe('on the list', () => {
    const list = (
      stored: readonly IBean[],
      passed: readonly IBean[] = stored,
      view: Partial<BeanListView> = {},
    ) => {
      const groups = packGroups(stored);
      const groupOf = new Map(
        [...groups].flatMap(([key, bags]) =>
          bags.flat().map((one) => [one.config.uuid, key] as const),
        ),
      );
      return beanListRows(passed, {
        query: '',
        states: ['open'],
        packs: { groups, groupOf, usageOf: used({ b: [1, 18, 1] }) },
        ...view,
      });
    };
    const cards = (result: ReturnType<typeof list>) =>
      result.rows.map(({ bean, packs, portions }) =>
        packs ? uuids(packs.beans) : [bean.config.uuid, ...uuids(portions)],
      );

    it('puts the bags of a group on the card of the first one that passes', () => {
      const result = list([
        bag('x', { packGroupId: '' }),
        bag('a'),
        bag('y', { packGroupId: null }),
        bag('b'),
      ]);

      expect(cards(result)).toEqual([['x'], ['b', 'a'], ['y']]);
      expect(result.counts.open).toBe(3);
      expect(result.shown).toBe(4);
    });

    it('counts all seven bags and those a filter leaves out', () => {
      const seven = ['1', '2', '3', '4', '5', '6', '7'].map((id) => bag(id));
      const [row] = list(seven, seven.slice(0, 2)).rows;

      expect(row.packs.beans.length).toBe(2);
      expect(row.packs.total).toEqual({ packs: 7, portions: 0 });
      expect(list(seven).rows[0].packs.beans.length).toBe(7);
    });

    it('counts the other bags of the group, also those no list shows', () => {
      const ice = { frozenGroupId: 'split', frozenDate: FROZEN };
      const stored = [
        bag('a'),
        bag('b'),
        bag('p1', ice),
        bag('p2', { ...ice, finished: true }),
        bag('past', { finished: true }),
      ];
      const { bags, archived, past, frozen } = list(stored, stored.slice(0, 2))
        .rows[0].packs.others;

      expect([bags, archived, past]).toEqual([4, 2, 1]);
      expect(uuids(frozen as readonly IBean[])).toEqual(['p1']);
    });

    it('leaves the last bag of a group that passes a card of its own', () => {
      const stored = [bag('a'), bag('b')];

      expect(cards(list(stored, [stored[0]]))).toEqual([['a']]);
      expect(list(stored, [stored[0]]).rows[0].packs).toBeUndefined();
    });

    it('keeps stock, freezer and archive apart, the freezer by its bags', () => {
      const result = list(
        [
          bag('a'),
          bag('b'),
          bag('f', { frozenDate: FROZEN }),
          bag('p1', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
          bag('p2', { frozenDate: FROZEN, frozenGroupId: 'bag' }),
          bag('old1', { finished: true }),
          bag('old2', { finished: true }),
        ],
        undefined,
        { states: ['open', 'frozen', 'archive'] },
      );

      expect(cards(result)).toEqual([
        ['b', 'a'],
        ['f'],
        ['p1', 'p1', 'p2'],
        ['old1', 'old2'],
      ]);
      expect(result.rows.map(({ head }) => head?.count)).toEqual([
        1,
        2,
        undefined,
        1,
      ]);
    });

    it('is no group with the portions of one bag alone', () => {
      const portions = ['1', '2'].map((id) =>
        bag(id, { frozenDate: FROZEN, frozenGroupId: 'bag' }),
      );
      const result = list(portions, portions, { states: ['frozen'] });

      expect(result.rows.map(({ packs }) => packs)).toEqual([undefined]);
      expect(result.rows[0].portions.length).toBe(2);
    });

    it('puts the rest of a bag and its thawed portions on one card only within a group', () => {
      const ofBag = (packGroupId: string) => [
        bag('rest', { packGroupId, frozenGroupId: 'bag' }),
        ...['1', '2'].map((id) =>
          bag(id, {
            packGroupId,
            frozenGroupId: 'bag',
            frozenDate: FROZEN,
            unfrozenDate: THAWED,
          }),
        ),
      ];

      expect(cards(list(ofBag('')))).toEqual([['rest'], ['1', '1', '2']]);
      const joined = list([...ofBag('kiambu'), bag('new')]);
      expect(joined.rows.length).toBe(1);
      expect(joined.rows[0].packs.total).toEqual({ packs: 2, portions: 2 });
    });
  });
});
