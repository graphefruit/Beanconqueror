import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { createBean } from '../../../test-utils/bean-test-helpers';
import { DeepReadonly } from '../../core/read-only';
import {
  bagHoldsMore,
  firstSize,
  freezeEnd,
  FreezeFields,
  freezeRest,
  freezeTotals,
  nextSize,
  portionsBlocked,
  portionsFreezePlan,
  spelledId,
  undoFreezeChanges,
  wholeFreezePlan,
} from '../bean-freeze-rules';
import { ingestBean } from '../bean.store';

function stored(overrides: Partial<IBean> = {}): DeepReadonly<IBean> {
  const bean = createBean({ name: 'Kiambu AA', weight: 250, cost: 15 });
  bean.config.uuid = 'kiambu';
  Object.assign(bean, overrides);
  return ingestBean(JSON.stringify(bean));
}

const FIELDS: FreezeFields = {
  date: '2026-12-17T09:00:00.000Z',
  storage: BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
  note: 'Freezer in the cellar',
};

function counter(prefix: string): () => string {
  let next = 0;
  return () => `${prefix}${++next}`;
}

const IDS = () => ({ id: counter('id'), group: () => 'group' });

describe('bean-freeze-rules', () => {
  describe('freezeRest', () => {
    it('is the weight less what was brewed, to one digit', () => {
      expect(freezeRest(250, 36.55)).toBe(213.5);
    });

    it('counts a weight stored as text, null or nothing', () => {
      expect(freezeRest('250', 50)).toBe(200);
      expect(freezeRest(null, 0)).toBe(0);
      expect(freezeRest(undefined, 10)).toBe(0);
    });

    it('is never below 0', () => {
      expect(freezeRest(250, 300)).toBe(0);
    });
  });

  describe('portionsBlocked', () => {
    it('needs a weight of the bag', () => {
      expect(portionsBlocked(0, 0)).toBe('noWeight');
      expect(portionsBlocked('', 0)).toBe('noWeight');
    });

    it('needs something left in the bag', () => {
      expect(portionsBlocked(250, 0)).toBe('empty');
      expect(portionsBlocked(250, 0.5)).toBeUndefined();
    });
  });

  describe('freezeTotals', () => {
    it('adds up the portions of all sizes and what stays', () => {
      expect(
        freezeTotals(
          [
            { count: 4, grams: 25 },
            { count: 1, grams: 42 },
          ],
          200,
        ),
      ).toEqual({ count: 5, grams: 142, left: 58 });
    });

    it('goes below 0 when the portions take more than is left', () => {
      expect(freezeTotals([{ count: 3, grams: 42.5 }], 100).left).toBe(-27.5);
    });
  });

  describe('sizes', () => {
    it('start with four portions of 25 g, fewer when the bag is small', () => {
      expect(firstSize(200)).toEqual({ count: 4, grams: 25 });
      expect(firstSize(60)).toEqual({ count: 2, grams: 25 });
      expect(firstSize(13.5)).toEqual({ count: 1, grams: 13.5 });
    });

    it('add one portion of the last weight, or of what is left', () => {
      expect(nextSize([{ count: 4, grams: 25 }], 200)).toEqual({
        count: 1,
        grams: 25,
      });
      expect(nextSize([{ count: 7, grams: 25 }], 190)).toEqual({
        count: 1,
        grams: 15,
      });
      expect(nextSize([{ count: 8, grams: 25 }], 200)).toEqual({
        count: 1,
        grams: 25,
      });
      expect(nextSize([{ count: 1, grams: 18.5 }], 19)).toEqual({
        count: 1,
        grams: 0.5,
      });
    });
  });

  describe('freezeEnd', () => {
    it('keeps a bag with a rest', () => {
      expect(freezeEnd(0.1, 0, false)).toBe('rest');
    });

    it('archives a used up bag with brews', () => {
      expect(freezeEnd(0, 9, true)).toBe('archive');
    });

    it('keeps an empty bag only with photos or a code', () => {
      expect(freezeEnd(0, 0, true)).toBe('emptied');
      expect(freezeEnd(0, 0, false)).toBe('gone');
    });

    it('counts photos, the roaster code and the own code as more', () => {
      expect(bagHoldsMore(stored())).toBeFalse();
      expect(bagHoldsMore(stored({ attachments: ['a.jpg'] }))).toBeTrue();
      expect(bagHoldsMore(stored({ qr_code: 'roaster' }))).toBeTrue();
      expect(bagHoldsMore(stored({ internal_share_code: 'own' }))).toBeTrue();
    });
  });

  describe('wholeFreezePlan', () => {
    it('freezes the bean itself with weight, cost and brews', () => {
      const bean = stored({ unfrozenDate: '2026-01-01' });
      const plan = wholeFreezePlan(bean, FIELDS, () => 'new');
      expect(plan.add).toEqual([]);
      expect(plan.end).toBe('whole');
      expect(plan.update).toEqual({
        ...(bean as IBean),
        frozenId: 'new',
        frozenDate: FIELDS.date,
        unfrozenDate: '',
        frozenStorageType: BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
        frozenNote: FIELDS.note,
      });
    });

    it('keeps the id a bean frozen before has', () => {
      const plan = wholeFreezePlan(stored({ frozenId: 'old' }), FIELDS, () => {
        throw new Error('no new id');
      });
      expect(plan.update?.frozenId).toBe('old');
    });
  });

  describe('portionsFreezePlan', () => {
    const sizes = [
      { count: 4, grams: 25 },
      { count: 1, grams: 42 },
    ];

    it('takes the portions out of the bag and leaves it the brewed part and the rest', () => {
      const bean = stored({ attachments: ['bag.jpg'] });
      const plan = portionsFreezePlan(
        bean,
        { sizes, fields: FIELDS, brewedGrams: 50, brews: 9 },
        IDS(),
      );
      expect(plan.end).toBe('rest');
      expect(plan.add.map((portion) => portion.weight)).toEqual([
        25, 25, 25, 25, 42,
      ]);
      expect(plan.add.map((portion) => portion.frozenId)).toEqual([
        'id1',
        'id2',
        'id3',
        'id4',
        'id5',
      ]);
      expect(plan.update?.weight).toBe(108);
      expect(plan.update?.frozenGroupId).toBe('group');
      expect(plan.remove).toBeUndefined();
    });

    it('keeps half grams in the portions and in the bag', () => {
      const plan = portionsFreezePlan(
        stored({ weight: 200 }),
        {
          sizes: [
            { count: 2, grams: 18.5 },
            { count: 1, grams: 40 },
          ],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.add.map((portion) => portion.weight)).toEqual([
        18.5, 18.5, 40,
      ]);
      expect(plan.update?.weight).toBe(123);
    });

    it('gives each portion the storage of its size, else that of all', () => {
      const plan = portionsFreezePlan(
        stored(),
        {
          sizes: [
            { count: 2, grams: 25 },
            {
              count: 1,
              grams: 40,
              storage: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
            },
          ],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.add.map((portion) => portion.frozenStorageType)).toEqual([
        BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
        BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
        BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
      ]);
      expect(plan.update?.frozenStorageType).toBe(stored().frozenStorageType);
    });

    it('loses no gram and no cent', () => {
      const plan = portionsFreezePlan(
        stored({ weight: 250, cost: 10 }),
        {
          sizes: [{ count: 3, grams: 33.3 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      const all = [...plan.add, plan.update];
      const sum = (key: 'weight' | 'cost') =>
        Math.round(all.reduce((total, bean) => total + bean[key], 0) * 100) /
        100;
      expect(sum('weight')).toBe(250);
      expect(sum('cost')).toBe(10);
    });

    it('makes each portion a frozen bean of its own without the codes of the bag', () => {
      const bean = stored({
        qr_code: 'roaster',
        internal_share_code: 'own',
        shared: true,
        attachments: ['bag.jpg'],
        unfrozenDate: '2026-01-01',
      });
      const [portion] = portionsFreezePlan(
        bean,
        {
          sizes: [{ count: 1, grams: 25 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
          photos: [['copy.jpg']],
        },
        IDS(),
      ).add;
      expect(portion).toEqual(
        jasmine.objectContaining({
          name: 'Kiambu AA',
          config: { uuid: '', unix_timestamp: 0 },
          frozenDate: FIELDS.date,
          unfrozenDate: '',
          frozenStorageType: BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
          frozenNote: FIELDS.note,
          frozenGroupId: 'group',
          attachments: ['copy.jpg'],
          qr_code: '',
          internal_share_code: '',
          shared: false,
          cost: 1.5,
        }),
      );
    });

    it('keeps the group of bags on the portions and on the bag', () => {
      const plan = portionsFreezePlan(
        stored({ packGroupId: 'group' }),
        { sizes, fields: FIELDS, brewedGrams: 0, brews: 0 },
        IDS(),
      );

      expect(plan.add.every((p) => p.packGroupId === 'group')).toBeTrue();
      expect(plan.update?.packGroupId).toBe('group');
    });

    it('keeps the group of a bag frozen in portions before', () => {
      const plan = portionsFreezePlan(
        stored({ frozenGroupId: 'earlier' }),
        { sizes, fields: FIELDS, brewedGrams: 0, brews: 0 },
        {
          id: counter('id'),
          group: () => {
            throw new Error('no new group');
          },
        },
      );
      expect(plan.add.every((p) => p.frozenGroupId === 'earlier')).toBeTrue();
    });

    it('splits the green bean weight of a roasted bean', () => {
      const bean = stored({
        bean_roast_information: {
          ...stored().bean_roast_information,
          green_bean_weight: 300,
        },
      });
      const plan = portionsFreezePlan(
        bean,
        {
          sizes: [{ count: 1, grams: 50 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.add[0].bean_roast_information.green_bean_weight).toBe(60);
      expect(plan.update?.bean_roast_information.green_bean_weight).toBe(240);
    });

    it('reads the weights of older data stored as text', () => {
      const bean = {
        ...stored(),
        weight: '250',
        cost: '15',
      } as unknown as DeepReadonly<IBean>;
      const plan = portionsFreezePlan(
        bean,
        {
          sizes: [{ count: 2, grams: 50 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.add.map((p) => [p.weight, p.cost])).toEqual([
        [50, 3],
        [50, 3],
      ]);
      expect([plan.update?.weight, plan.update?.cost]).toEqual([150, 9]);
    });

    it('sends a used up bag with brews to the archive', () => {
      const plan = portionsFreezePlan(
        stored(),
        {
          sizes: [{ count: 8, grams: 25 }],
          fields: FIELDS,
          brewedGrams: 50,
          brews: 9,
        },
        IDS(),
      );
      expect(plan.end).toBe('archive');
      expect(plan.update?.weight).toBe(50);
    });

    it('lets a used up bag without brews go, its cost with the portions', () => {
      const plan = portionsFreezePlan(
        stored(),
        {
          sizes: [{ count: 10, grams: 25 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.end).toBe('gone');
      expect(plan.remove).toBe('kiambu');
      expect(plan.update).toBeUndefined();
      expect(plan.add.reduce((sum, p) => sum + p.cost, 0)).toBe(15);
    });

    it('keeps a used up bag with photos at 0 g and 0 €', () => {
      const plan = portionsFreezePlan(
        stored({ attachments: ['bag.jpg'] }),
        {
          sizes: [{ count: 10, grams: 25 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.end).toBe('emptied');
      expect([plan.update?.weight, plan.update?.cost]).toEqual([0, 0]);
    });

    it('keeps no trace of a gram in a used up bag with photos', () => {
      const plan = portionsFreezePlan(
        stored({ weight: 18.24, cost: 10, attachments: ['bag.jpg'] }),
        {
          sizes: [{ count: 1, grams: 18.2 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.end).toBe('emptied');
      expect([plan.update?.weight, plan.update?.cost]).toEqual([0, 0]);
      expect(plan.add[0].weight).toBe(18.24);
    });

    it('freezes no more than the brews left, to the hundredth', () => {
      const plan = portionsFreezePlan(
        stored(),
        {
          sizes: [{ count: 1, grams: 18.3 }],
          fields: FIELDS,
          brewedGrams: 231.75,
          brews: 12,
        },
        IDS(),
      );
      expect(plan.end).toBe('archive');
      expect(plan.add[0].weight).toBe(18.25);
      expect(plan.update?.weight).toBe(231.75);
    });

    it('freezes nothing that is not in the bag', () => {
      const over = { sizes: [{ count: 9, grams: 25 }], fields: FIELDS };
      expect(
        portionsFreezePlan(
          stored(),
          { ...over, brewedGrams: 50, brews: 9 },
          IDS(),
        ),
      ).toBeUndefined();
      expect(
        portionsFreezePlan(
          stored(),
          { sizes: [], fields: FIELDS, brewedGrams: 0, brews: 0 },
          IDS(),
        ),
      ).toBeUndefined();
      expect(
        portionsFreezePlan(
          stored({ weight: 0 }),
          {
            sizes: [{ count: 1, grams: 1 }],
            fields: FIELDS,
            brewedGrams: 0,
            brews: 0,
          },
          IDS(),
        ),
      ).toBeUndefined();
    });

    it('makes 60 portions in one plan', () => {
      const plan = portionsFreezePlan(
        stored({ weight: 1000 }),
        {
          sizes: [{ count: 60, grams: 15 }],
          fields: FIELDS,
          brewedGrams: 0,
          brews: 0,
        },
        IDS(),
      );
      expect(plan.add.length).toBe(60);
      expect(new Set(plan.add.map((p) => p.frozenId)).size).toBe(60);
      expect(plan.update?.weight).toBe(100);
    });
  });

  describe('undoFreezeChanges', () => {
    const before = stored({ attachments: ['bag.jpg'] });
    const after = stored({
      attachments: ['bag.jpg'],
      weight: 108,
      cost: 6.48,
      frozenGroupId: 'group',
    });

    it('removes the portions and gives the bag back weight, cost and group', () => {
      const undo = undoFreezeChanges(
        { before, after, portions: ['p1', 'p2'] },
        [after, stored({ config: { uuid: 'p1' } as IBean['config'] })],
        () => false,
      );
      expect(undo.remove).toEqual(['p1']);
      expect(undo.update).toEqual(jasmine.objectContaining({ weight: 250 }));
      expect(undo.update?.cost).toBe(15);
      expect(undo.update?.frozenGroupId).toBe('');
    });

    it('keeps what was changed since', () => {
      const changed = { ...after, cost: 20, name: 'Renamed' };
      const undo = undoFreezeChanges(
        { before, after, portions: [] },
        [changed],
        () => false,
      );
      expect(undo.update?.cost).toBe(20);
      expect(undo.update?.name).toBe('Renamed');
      expect(undo.update?.weight).toBe(250);
    });

    it('takes the archiving back as well', () => {
      const archived = { ...after, finished: true };
      const undo = undoFreezeChanges(
        { before, after: archived, portions: [] },
        [archived],
        () => false,
      );
      expect(undo.update?.finished).toBeFalse();
    });

    it('takes back the freezing of a whole bag', () => {
      const frozen = wholeFreezePlan(before, FIELDS, () => 'new').update;
      const undo = undoFreezeChanges(
        { before, after: frozen, portions: [] },
        [frozen],
        () => false,
      );
      expect(undo.update).toEqual(before as IBean);
    });

    it('brings back a bag that went as it was, with its uuid', () => {
      const undo = undoFreezeChanges(
        { before, portions: ['p1'] },
        [stored({ config: { uuid: 'p1' } as IBean['config'] })],
        () => false,
      );
      expect(undo.remove).toEqual(['p1']);
      expect(undo.restore).toEqual(before as IBean);
    });

    it('brings a bag that went back into the group its portions joined since', () => {
      const portion = (uuid: string) =>
        stored({
          config: { uuid } as IBean['config'],
          packGroupId: 'packs',
          favourite: true,
        });
      const undo = undoFreezeChanges(
        { before, portions: ['p1', 'p2'] },
        [portion('p1'), portion('p2')],
        () => false,
      );
      expect(undo.restore).toEqual({
        ...(before as IBean),
        packGroupId: 'packs',
        favourite: true,
      });
    });

    it('gives back the green bean weight unless changed since', () => {
      const roast = (grams: number) => ({
        ...stored().bean_roast_information,
        green_bean_weight: grams,
      });
      const undo = undoFreezeChanges(
        {
          before: stored({ bean_roast_information: roast(300) }),
          after: stored({ bean_roast_information: roast(240) }),
          portions: [],
        },
        [stored({ bean_roast_information: roast(240) })],
        () => false,
      );
      expect(undo.update?.bean_roast_information.green_bean_weight).toBe(300);
    });

    it('takes nothing back once a portion was brewed with', () => {
      expect(
        undoFreezeChanges(
          { before, after, portions: ['p1'] },
          [after],
          (uuid) => uuid === 'p1',
        ),
      ).toBeUndefined();
    });

    it('only removes the portions when the bag was deleted since', () => {
      expect(
        undoFreezeChanges({ before, after, portions: ['p1'] }, [], () => false),
      ).toEqual({ remove: [] });
    });
  });

  it('spells a frozen id', () => {
    expect(spelledId('b8i2d4')).toBe('b 8 i 2 d 4');
  });
});
