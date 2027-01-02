import { IBean } from '../../../interfaces/bean/iBean';
import {
  bagKey,
  hasHeart,
  heartSet,
  packGroupKey,
  packGroups,
} from '../pack-group-rules';

type PackBean = Pick<IBean, 'config' | 'frozenGroupId' | 'packGroupId'>;

/** A bean as stored: `packGroupId` and `frozenGroupId` in any old form. */
function bean(
  uuid: string,
  packGroupId?: unknown,
  frozenGroupId: unknown = '',
): PackBean {
  return {
    config: { uuid, unix_timestamp: 0 },
    frozenGroupId,
    ...(packGroupId === undefined ? {} : { packGroupId }),
  } as PackBean;
}

/** The groups as uuids per bag. */
function groupsOf(beans: readonly PackBean[]) {
  return [...packGroups(beans)].map(([key, bags]) => [
    key,
    bags.map((bag) => bag.map(({ config }) => config.uuid)),
  ]);
}

describe('pack-group-rules', () => {
  describe('bagKey', () => {
    it('is the same for all portions of one bag', () => {
      const portions = ['a', 'b', 'c'].map((uuid) => bean(uuid, '', 'bag'));

      expect(portions.map(bagKey)).toEqual(['bag', 'bag', 'bag']);
    });

    it('is the bean itself without a group of portions', () => {
      expect(bagKey(bean('a'))).toBe('a');
      expect(bagKey(bean('a', '', null))).toBe('a');
      expect(bagKey(bean('a', '', 12))).toBe('12');
    });
  });

  describe('packGroupKey', () => {
    it('is the group, else the bag, else the bean', () => {
      expect(packGroupKey(bean('a', 'group', 'bag'))).toBe('group');
      expect(packGroupKey(bean('a', '', 'bag'))).toBe('bag');
      expect(packGroupKey(bean('a'))).toBe('a');
      expect(packGroupKey(bean('a', null))).toBe('a');
      expect(packGroupKey(bean('a', 7))).toBe('7');
    });

    it('is the first group stored in the bag when its beans differ', () => {
      const bag = [
        bean('a', '', 'bag'),
        bean('b', 'first', 'bag'),
        bean('c', 'second', 'bag'),
      ];

      expect(bag.map((portion) => packGroupKey(portion, bag))).toEqual([
        'first',
        'first',
        'first',
      ]);
    });
  });

  describe('the one heart of all bags', () => {
    const marked = (
      uuid: string,
      fields: Partial<IBean>,
      frozenGroupId?: string,
    ) => ({ ...bean(uuid, 'group', frozenGroupId), ...fields }) as IBean;
    const set = (
      beans: readonly IBean[],
      uuid: string,
      favourite: boolean,
    ): string[] | undefined =>
      heartSet(beans, uuid, favourite)?.map(
        ({ config, favourite: now }) => `${config.uuid} ${now}`,
      );

    it('is full with one favourite in stock, and with an archived one only once all are archived', () => {
      const archived = marked('old', { finished: true, favourite: true });
      const plain = marked('plain', {});

      expect(hasHeart([plain, marked('a', { favourite: true })])).toBeTrue();
      expect(hasHeart([plain, archived])).toBeFalse();
      expect(hasHeart([marked('b', { finished: true }), archived])).toBeTrue();
    });

    it('goes to all bags and portions in stock and leaves the archived as they are', () => {
      const beans = [
        marked('a', { favourite: true }),
        marked('b', {}),
        marked('p1', {}, 'bag'),
        marked('p2', {}, 'bag'),
        marked('old', { finished: true, favourite: true }),
        { ...marked('else', {}), packGroupId: '' },
      ];

      expect(set(beans, 'old', true)).toEqual(['b true', 'p1 true', 'p2 true']);
      expect(set(beans, 'p1', false)).toEqual(['a false']);
    });

    it('goes to every portion of a bag without a group, to all where all are archived, to the bean alone else', () => {
      const portions = ['p1', 'p2'].map((uuid) => ({
        ...marked(uuid, { finished: true }, 'bag'),
        packGroupId: '',
      }));
      const alone = { ...marked('alone', {}), packGroupId: null };

      expect(set(portions, 'p2', true)).toEqual(['p1 true', 'p2 true']);
      expect(set([...portions, alone], 'alone', true)).toEqual(['alone true']);
      expect(set(portions, 'gone', true)).toBeUndefined();
    });
  });

  describe('packGroups', () => {
    it('counts bags, so two portions of one bag are no group', () => {
      expect(
        groupsOf([bean('a', 'group', 'bag'), bean('b', 'group', 'bag')]),
      ).toEqual([]);
    });

    it('joins two bags with all their portions, in stored order', () => {
      expect(
        groupsOf([
          bean('a', 'group', 'bag'),
          bean('alone'),
          bean('b', 'group'),
          bean('other', 'gone'),
          bean('c', 'group', 'bag'),
        ]),
      ).toEqual([['group', [['a', 'c'], ['b']]]]);
    });

    it('reads a number as text and null as no group', () => {
      expect(
        groupsOf([bean('a', 7), bean('b', '7'), bean('c', null), bean('d')]),
      ).toEqual([['7', [['a'], ['b']]]]);
    });

    it('puts a bag whose portions differ into the first group stored', () => {
      expect(
        groupsOf([
          bean('a', '', 'bag'),
          bean('b', 'first', 'bag'),
          bean('c', 'second', 'bag'),
          bean('d', 'first'),
          bean('e', 'second'),
        ]),
      ).toEqual([['first', [['a', 'b', 'c'], ['d']]]]);
    });

    it('goes through 1,000 beans once', () => {
      let reads = 0;
      const beans = Array.from({ length: 1000 }, (_, i) => ({
        config: { uuid: `bean-${i}`, unix_timestamp: i },
        packGroupId: `group-${i % 250}`,
        get frozenGroupId() {
          reads++;
          return '';
        },
      }));

      const groups = packGroups(beans);

      expect(groups.size).toBe(250);
      expect(
        [...groups.values()].every((bags) => bags.length === 4),
      ).toBeTrue();
      expect(reads).toBe(1000);
    });
  });
});
