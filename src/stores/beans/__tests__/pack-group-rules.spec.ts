import { IBean } from '../../../interfaces/bean/iBean';
import { bagKey, packGroupKey, packGroups } from '../pack-group-rules';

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
