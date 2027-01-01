import { IBean } from '../../../interfaces/bean/iBean';
import { createBean } from '../../../test-utils/bean-test-helpers';
import { DeepReadonly } from '../../core/read-only';
import { undoFreezeChanges } from '../bean-freeze-rules';
import {
  frozenBagmates,
  thawAge,
  thawFigures,
  thawPartFits,
  thawPlan,
  thawsWhole,
} from '../bean-thaw-rules';
import { ingestBean } from '../bean.store';

const FROZEN_AT = '2026-08-20T09:00:00.000Z';
const NOW = Date.parse('2026-12-17T09:00:00.000Z');
const DATE = new Date(NOW).toISOString();

function stored(overrides: Partial<IBean> = {}): DeepReadonly<IBean> {
  const bean = createBean({
    name: 'Gesha',
    weight: 60,
    cost: 6,
    roastingDate: '2026-08-10T09:00:00.000Z',
    frozenDate: FROZEN_AT,
    frozenId: 'e04ja7',
    frozenGroupId: 'bag',
  });
  bean.config.uuid = 'gesha';
  bean.attachments = ['bag.jpg'];
  bean.qr_code = 'roaster';
  Object.assign(bean, overrides);
  return ingestBean(JSON.stringify(bean));
}

const IDS = { id: () => 'b8i2d4', group: () => 'new-group' };

describe('bean-thaw-rules', () => {
  describe('thawsWhole', () => {
    it('thaws the bean itself for all, or a part as large as what is left', () => {
      expect(thawsWhole({ mode: 'whole', grams: 0 }, 60)).toBeTrue();
      expect(thawsWhole({ mode: 'part', grams: 60 }, 60)).toBeTrue();
      expect(thawsWhole({ mode: 'part', grams: 20 }, 60)).toBeFalse();
      expect(thawsWhole({ mode: 'part', grams: 0 }, 0)).toBeFalse();
    });
  });

  describe('thawPartFits', () => {
    it('needs some grams, and no more than are left', () => {
      expect(thawPartFits(20, 60)).toBeTrue();
      expect(thawPartFits(60, 60)).toBeTrue();
      expect(thawPartFits(60.04, 60)).toBeTrue();
      expect(thawPartFits(75, 60)).toBeFalse();
      expect(thawPartFits(0, 60)).toBeFalse();
    });
  });

  describe('thawPlan', () => {
    it('thaws the whole bean as it is, with its weight and cost', () => {
      const plan = thawPlan(
        stored(),
        { mode: 'whole', grams: 0, date: DATE },
        0,
        IDS,
      );
      expect(plan.mode).toBe('whole');
      expect(plan.add).toBeUndefined();
      expect(plan.update).toEqual({
        ...(stored() as IBean),
        unfrozenDate: DATE,
      });
    });

    it('keeps the group of bags on the part and on the rest', () => {
      const plan = thawPlan(
        stored({ packGroupId: 'group' }),
        { mode: 'part', grams: 20, date: DATE },
        0,
        IDS,
      );

      expect(plan.add?.packGroupId).toBe('group');
      expect(plan.update.packGroupId).toBe('group');
    });

    it('takes a part off as a bean of its own in the same bag', () => {
      const plan = thawPlan(
        stored(),
        { mode: 'part', grams: 20, date: DATE, photos: ['copy.jpg'] },
        0,
        IDS,
      );
      expect(plan.mode).toBe('part');
      expect(plan.update).toEqual(
        jasmine.objectContaining({ weight: 40, cost: 4, unfrozenDate: '' }),
      );
      expect(plan.update.frozenId).toBe('e04ja7');
      expect(plan.add).toEqual(
        jasmine.objectContaining({
          weight: 20,
          cost: 2,
          frozenId: 'b8i2d4',
          frozenGroupId: 'bag',
          frozenDate: FROZEN_AT,
          unfrozenDate: DATE,
          attachments: ['copy.jpg'],
          qr_code: '',
          internal_share_code: '',
        }),
      );
      expect(plan.add.config.uuid).toBe('');
    });

    it('keeps half grams in the part and in the rest', () => {
      const plan = thawPlan(
        stored(),
        { mode: 'part', grams: 18.5, date: DATE },
        0,
        IDS,
      );
      expect([plan.add?.weight, plan.update.weight]).toEqual([18.5, 41.5]);
    });

    it('puts a bean frozen whole into a bag of its own once a part is thawed', () => {
      const plan = thawPlan(
        stored({ frozenGroupId: '' }),
        { mode: 'part', grams: 20, date: DATE },
        0,
        IDS,
      );
      expect(plan.update.frozenGroupId).toBe('new-group');
      expect(plan.add.frozenGroupId).toBe('new-group');
      expect(plan.add.attachments).toEqual([]);
    });

    it('shares the green bean weight as well', () => {
      const bean = createBean({ weight: 60, frozenDate: FROZEN_AT });
      bean.bean_roast_information.green_bean_weight = 72;
      const plan = thawPlan(
        ingestBean(JSON.stringify(bean)),
        { mode: 'part', grams: 20, date: DATE },
        0,
        IDS,
      );
      expect(plan.add.bean_roast_information.green_bean_weight).toBe(24);
      expect(plan.update.bean_roast_information.green_bean_weight).toBe(48);
    });

    it('counts only what is left after the brews', () => {
      const request = { mode: 'part' as const, grams: 45, date: DATE };
      expect(thawPlan(stored(), request, 20, IDS)).toBeUndefined();
      expect(thawPlan(stored(), { ...request, grams: 40 }, 20, IDS).mode).toBe(
        'whole',
      );
    });

    it('reads old entries with the weight as text or no cost', () => {
      const plan = thawPlan(
        stored({ weight: '60' as unknown as number, cost: null }),
        { mode: 'part', grams: 15, date: DATE },
        0,
        IDS,
      );
      expect(plan.add).toEqual(
        jasmine.objectContaining({ weight: 15, cost: 0 }),
      );
      expect(plan.update).toEqual(
        jasmine.objectContaining({ weight: 45, cost: 0 }),
      );
    });

    it('thaws an old bean without a weight whole', () => {
      const plan = thawPlan(
        stored({ weight: 0, frozenId: '' }),
        { mode: 'whole', grams: 0, date: DATE },
        0,
        IDS,
      );
      expect(plan.update).toEqual(
        jasmine.objectContaining({ weight: 0, unfrozenDate: DATE }),
      );
    });

    it('thaws nothing that is not frozen', () => {
      expect(
        thawPlan(
          stored({ unfrozenDate: DATE }),
          { mode: 'whole', grams: 0, date: DATE },
          0,
          IDS,
        ),
      ).toBeUndefined();
    });
  });

  describe('undo of a thawing', () => {
    it('removes the part and gives the frozen bean its weight back', () => {
      const before = stored();
      const plan = thawPlan(
        before,
        { mode: 'part', grams: 20, date: DATE },
        0,
        IDS,
      );
      const undo = undoFreezeChanges(
        { before, after: plan.update, portions: ['part'] },
        [plan.update, { ...plan.add, config: { uuid: 'part' } } as IBean],
        () => false,
      );
      expect(undo.remove).toEqual(['part']);
      expect(undo.update).toEqual(jasmine.objectContaining({ weight: 60 }));
    });

    it('freezes the whole bean again unless it was changed since', () => {
      const before = stored();
      const plan = thawPlan(
        before,
        { mode: 'whole', grams: 0, date: DATE },
        0,
        IDS,
      );
      const undo = undoFreezeChanges(
        { before, after: plan.update, portions: [] },
        [plan.update],
        () => false,
      );
      expect(undo.update?.unfrozenDate).toBe('');
      const frozenAgain = { ...plan.update, unfrozenDate: '' };
      const later = undoFreezeChanges(
        { before, after: plan.update, portions: [] },
        [{ ...frozenAgain, unfrozenDate: '2026-12-18T09:00:00.000Z' }],
        () => false,
      );
      expect(later.update?.unfrozenDate).toBe('2026-12-18T09:00:00.000Z');
    });

    it('is refused once the part has been brewed with', () => {
      const before = stored();
      const plan = thawPlan(
        before,
        { mode: 'part', grams: 20, date: DATE },
        0,
        IDS,
      );
      expect(
        undoFreezeChanges(
          { before, after: plan.update, portions: ['part'] },
          [plan.update],
          (uuid) => uuid === 'part',
        ),
      ).toBeUndefined();
    });
  });

  describe('thawFigures', () => {
    it('keeps the rest frozen and takes the share of the cost along', () => {
      expect(thawFigures(stored(), { mode: 'part', grams: 20 }, 60)).toEqual({
        staysFrozen: 40,
        cost: 2,
      });
    });

    it('takes the whole cost along for all', () => {
      expect(thawFigures(stored(), { mode: 'whole', grams: 20 }, 60)).toEqual({
        staysFrozen: 0,
        cost: 6,
      });
    });

    it('counts a cost of old entries as 0 and keeps no less than nothing', () => {
      expect(
        thawFigures(
          stored({ cost: undefined }),
          { mode: 'part', grams: 75 },
          60,
        ),
      ).toEqual({ staysFrozen: 0, cost: 0 });
    });
  });

  describe('thawAge', () => {
    it('counts 90 days in the freezer as one', () => {
      // 10 days until it was frozen, 119 in the freezer.
      expect(thawAge(stored(), NOW)).toEqual({
        days: 11,
        frozenDays: 119,
        counted: 1,
      });
    });

    it('has none without a roast date', () => {
      expect(thawAge(stored({ roastingDate: '' }), NOW)).toBeUndefined();
    });

    it('has none for a bean frozen before its roast date', () => {
      const roastingDate = '2026-08-25T09:00:00.000Z';
      expect(thawAge(stored({ roastingDate }), NOW)).toBeUndefined();
    });
  });

  describe('frozenBagmates', () => {
    const portion = (uuid: string, fields: Partial<IBean> = {}) =>
      stored({ config: { uuid } as IBean['config'], ...fields });

    it('are the other frozen portions of the bag in the same state', () => {
      const entries = [
        portion('gesha'),
        portion('p1'),
        portion('p2', { unfrozenDate: DATE }),
        portion('p3', { finished: true }),
        portion('p4', { frozenGroupId: 'other' }),
        portion('bag', { frozenDate: '' }),
      ];
      expect(
        frozenBagmates(entries[0], entries).map((one) => one.config.uuid),
      ).toEqual(['p1']);
    });

    it('are none for a bean frozen whole', () => {
      const bean = portion('gesha', { frozenGroupId: '' });
      expect(frozenBagmates(bean, [bean, portion('p1')])).toEqual([]);
    });
  });
});
