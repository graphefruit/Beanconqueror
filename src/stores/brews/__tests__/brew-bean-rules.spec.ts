import { Brew } from '../../../classes/brew/brew';
import { usedBeanWeight } from '../../../services/beanUsage/used-bean-weight';
import { createLegacyData } from '../../../test-utils/legacy-data-fixture';
import { brewsAfterDeletedBeans } from '../../delete-rules';
import {
  beanPartsOfBrew,
  beanPartsProblems,
  beansArchiveMark,
  beansFromPreviousBrew,
  beanUuidsOfBrew,
  BrewBeanFields,
  doseOfBeanInBrew,
  normalizeBeanParts,
  partLabels,
  repeatBeansState,
} from '../brew-bean-rules';

/** A+B, 9 g each, as the form saves it. */
const mixed = (fields: Record<string, unknown> = {}) => ({
  config: { uuid: 'brew' },
  bean: 'A',
  grind_weight: 18,
  bean_weight_in: 0,
  bean_parts: [
    { bean: 'A', grind_weight: 9 },
    { bean: 'B', grind_weight: 9 },
  ],
  ...fields,
});

const REPEAT_ALL = {
  bean_type: true,
  grind_weight: true,
  bean_weight_in: true,
};

/** The stored brew after `beans` are written into it, as a save does. */
function saved(
  brew: Record<string, unknown>,
  beans: ReturnType<typeof normalizeBeanParts>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...brew, ...beans };
  if (!beans.bean_parts) {
    delete next.bean_parts;
  }
  return next;
}

describe('brew bean rules', () => {
  describe('reading', () => {
    it('reads a brew without parts as its bean with the whole dose', () => {
      const brew = { bean: 'A', grind_weight: 18, bean_weight_in: 18.4 };

      expect(beanPartsOfBrew(brew)).toEqual([
        { bean: 'A', grind_weight: 18, bean_weight_in: 18.4 },
      ]);
      expect(beanUuidsOfBrew(brew)).toEqual(['A']);
      expect(doseOfBeanInBrew(brew, 'A')).toBe(18.4);
      expect(doseOfBeanInBrew(brew, 'B')).toBe(0);
      expect(beanPartsProblems(brew)).toEqual([]);
    });

    it('reads a brew without a bean as one without beans', () => {
      expect(beanUuidsOfBrew({ bean: '', grind_weight: 18 })).toEqual([]);
      expect(beanUuidsOfBrew({})).toEqual([]);
      expect(doseOfBeanInBrew({ bean: '', grind_weight: 18 }, '')).toBe(0);
    });

    it('reads the beans of a brew in their order, each with its share', () => {
      const brew = mixed();

      expect(beanUuidsOfBrew(brew)).toEqual(['A', 'B']);
      expect(doseOfBeanInBrew(brew, 'A')).toBe(9);
      expect(doseOfBeanInBrew(brew, 'B')).toBe(9);
      expect(beanPartsProblems(brew)).toEqual([]);
    });

    it('reads one stored part, or junk around it, as a single bean', () => {
      const one = mixed({ bean_parts: [{ bean: 'A', grind_weight: 9 }] });
      const junk = mixed({
        bean_parts: [null, { bean: 'A', grind_weight: 9 }, 'B'],
      });
      const noArray = mixed({ bean_parts: { A: 9, B: 9 } });

      for (const brew of [one, junk, noArray]) {
        expect(beanPartsOfBrew(brew)).toEqual([
          { bean: 'A', grind_weight: 18 },
        ]);
      }
      expect(beanUuidsOfBrew(one)).toEqual(['A']);
      expect(beanPartsProblems(one)).toEqual([
        'single-part',
        'grind-weight-sum',
      ]);
    });

    // 8.8 knows no parts: choosing bean C there leaves them as they were.
    it('reads the brew as a single bean when 8.8 changed its bean', () => {
      const brew = mixed({ bean: 'C' });

      expect(beanPartsOfBrew(brew)).toEqual([{ bean: 'C', grind_weight: 18 }]);
      expect(beanUuidsOfBrew(brew)).toEqual(['C']);
      expect(doseOfBeanInBrew(brew, 'C')).toBe(18);
      expect(doseOfBeanInBrew(brew, 'A')).toBe(0);
      expect(beanPartsProblems(brew)).toEqual(['first-is-not-bean']);
    });

    it('puts the bean of the brew first when the parts have it later', () => {
      const brew = mixed({ bean: 'B' });

      expect(beanUuidsOfBrew(brew)).toEqual(['B', 'A']);
    });

    it('reads a bean that is not stored as a part without a bean', () => {
      const known = new Set(['A']);
      const brew = mixed();

      expect(beanPartsOfBrew(brew, known)).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: '', grind_weight: 9 },
      ]);
      expect(beanUuidsOfBrew(brew, known)).toEqual(['A']);
      expect(beanUuidsOfBrew({ bean: 'B' }, known)).toEqual([]);
      expect(beanPartsOfBrew({ bean: 'B', grind_weight: 18 }, known)).toEqual([
        { bean: '', grind_weight: 18 },
      ]);
      // Both gone, as after deleting them in 8.8: the grams stay.
      expect(beanPartsOfBrew(brew, new Set())).toEqual([
        { bean: '', grind_weight: 18 },
      ]);
    });

    it('scales the parts to the total when 8.8 changed the dose', () => {
      const brew = mixed({ grind_weight: 20 });

      expect(doseOfBeanInBrew(brew, 'A')).toBe(10);
      expect(doseOfBeanInBrew(brew, 'B')).toBe(10);
      expect(beanPartsProblems(brew)).toEqual(['grind-weight-sum']);
    });

    it('gives the whole dose to the first bean when total or parts are 0', () => {
      const noTotal = mixed({ grind_weight: 0 });
      const noParts = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 0 },
          { bean: 'B', grind_weight: 0 },
        ],
      });

      expect(beanPartsOfBrew(noTotal).map((_p) => _p.grind_weight)).toEqual([
        0, 0,
      ]);
      expect(beanPartsOfBrew(noParts).map((_p) => _p.grind_weight)).toEqual([
        18, 0,
      ]);
      expect(beanUuidsOfBrew(noParts)).toEqual(['A', 'B']);
    });

    for (const bad of [NaN, -9, '9', null, undefined, Infinity]) {
      it(`reads a weight of ${String(bad)} as 0 without NaN`, () => {
        const inPart = mixed({
          bean_parts: [
            { bean: 'A', grind_weight: bad },
            { bean: 'B', grind_weight: 9 },
          ],
        });
        const inTotal = mixed({ grind_weight: bad, bean_weight_in: bad });

        expect(beanPartsOfBrew(inPart).map((_p) => _p.grind_weight)).toEqual([
          0, 18,
        ]);
        expect(beanPartsOfBrew(inTotal).map((_p) => _p.grind_weight)).toEqual([
          0, 0,
        ]);
        for (const brew of [inPart, inTotal]) {
          for (const part of beanPartsOfBrew(brew)) {
            expect(Number.isFinite(part.grind_weight)).toBeTrue();
          }
        }
        if (bad !== undefined) {
          expect(beanPartsProblems(inPart)).toContain('invalid-weight');
        }
      });
    }

    it('reads a bean uuid that is no string as a part without a bean', () => {
      const brew = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 9 },
          { bean: 42, grind_weight: 9 },
        ],
      });

      expect(beanPartsOfBrew(brew)[1].bean).toBe('');
      expect(beanUuidsOfBrew(brew)).toEqual(['A']);
    });

    it('splits bean_weight_in by the parts, or by the grams when parts lack it', () => {
      const all = mixed({
        bean_weight_in: 20,
        bean_parts: [
          { bean: 'A', grind_weight: 9, bean_weight_in: 12 },
          { bean: 'B', grind_weight: 9, bean_weight_in: 8 },
        ],
      });
      const some = mixed({
        bean_weight_in: 20,
        bean_parts: [
          { bean: 'A', grind_weight: 12, bean_weight_in: 15 },
          { bean: 'B', grind_weight: 6 },
        ],
      });
      const none = mixed({ bean_weight_in: 0 });

      expect(beanPartsOfBrew(all).map((_p) => _p.bean_weight_in)).toEqual([
        12, 8,
      ]);
      expect(doseOfBeanInBrew(all, 'A')).toBe(12);
      expect(beanPartsOfBrew(some).map((_p) => _p.bean_weight_in)).toEqual([
        13.33, 6.67,
      ]);
      expect(beanPartsProblems(some)).toEqual([
        'mixed-bean-weight-in',
        'bean-weight-in-sum',
      ]);
      expect(beanPartsOfBrew(none)[0].bean_weight_in).toBeUndefined();
      // A dose without bean_weight_in counts the ground weight, per part.
      expect(doseOfBeanInBrew(none, 'B')).toBe(9);
    });

    it('adds up the parts of a bean that comes twice', () => {
      const brew = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 5 },
          { bean: 'B', grind_weight: 9 },
          { bean: 'A', grind_weight: 4 },
        ],
      });
      const onlyA = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 5 },
          { bean: 'A', grind_weight: 13 },
        ],
      });

      expect(beanPartsOfBrew(brew)).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
      expect(beanPartsProblems(brew)).toEqual(['duplicate-bean']);
      expect(beanPartsOfBrew(onlyA)).toEqual([{ bean: 'A', grind_weight: 18 }]);
    });

    it('rounds the shares to the hundredth and keeps the total', () => {
      const thirds = mixed({
        grind_weight: 20,
        bean_parts: [
          { bean: 'A', grind_weight: 1 },
          { bean: 'B', grind_weight: 1 },
          { bean: 'C', grind_weight: 1 },
        ],
      });
      const almost = mixed({
        grind_weight: 17.999999,
        bean_parts: [
          { bean: 'A', grind_weight: 8.999999 },
          { bean: 'B', grind_weight: 9 },
        ],
      });

      const shares = beanPartsOfBrew(thirds).map((_p) => _p.grind_weight);
      expect(shares).toEqual([6.66, 6.67, 6.67]);
      expect(beanPartsOfBrew(almost).map((_p) => _p.grind_weight)).toEqual([
        9, 9,
      ]);
      expect(beanPartsProblems(almost)).toEqual([]);
    });

    // A brew of 8.8 has no parts: every rule reads it as before.
    it('reads every brew of the legacy data as its bean with its dose', () => {
      const brews = (createLegacyData({ brews: 200 }).BREWS as Brew[]).concat(
        Object.assign(new Brew(), {
          bean: 'x',
          grind_weight: 16.5,
          bean_weight_in: 17.2,
        }),
      );
      for (const brew of brews) {
        expect(brew.bean_parts).toBeUndefined();
        expect(beanUuidsOfBrew(brew)).toEqual(brew.bean ? [brew.bean] : []);
        expect(beanPartsOfBrew(brew).length).toBe(1);
        if (brew.bean) {
          expect(doseOfBeanInBrew(brew, brew.bean)).toBe(usedBeanWeight(brew));
        }
        expect(beanPartsProblems(brew)).toEqual([]);
      }
    });
  });

  describe('saving', () => {
    it('keeps parts without a bean and of 0 g, with the sums as totals', () => {
      expect(
        normalizeBeanParts([
          { bean: 'A', grind_weight: 9 },
          { bean: '', grind_weight: 9 },
          { bean: 'B', grind_weight: 0 },
        ]),
      ).toEqual({
        bean: 'A',
        grind_weight: 18,
        bean_weight_in: 0,
        bean_parts: [
          { bean: 'A', grind_weight: 9 },
          { bean: '', grind_weight: 9 },
          { bean: 'B', grind_weight: 0 },
        ],
      });
    });

    it('puts the first real bean first', () => {
      const beans = normalizeBeanParts([
        { bean: '', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);

      expect(beans.bean).toBe('B');
      expect(beans.bean_parts?.map((_p) => _p.bean)).toEqual(['B', '']);
    });

    it('makes the brew a single bean when one part is left', () => {
      expect(normalizeBeanParts([{ bean: 'A', grind_weight: 18 }])).toEqual({
        bean: 'A',
        grind_weight: 18,
        bean_weight_in: 0,
      });
      expect(
        normalizeBeanParts([
          { bean: 'A', grind_weight: 9 },
          { bean: 'A', grind_weight: 9.004 },
        ]),
      ).toEqual({ bean: 'A', grind_weight: 18, bean_weight_in: 0 });
    });

    it('leaves a brew without any real bean to the caller', () => {
      expect(normalizeBeanParts([])).toEqual({
        bean: '',
        grind_weight: 0,
        bean_weight_in: 0,
      });
      expect(
        normalizeBeanParts([
          { bean: '', grind_weight: 9 },
          { bean: '', grind_weight: 9 },
        ]).bean,
      ).toBe('');
    });

    it('cleans weights that are no number, negative or not rounded', () => {
      const beans = normalizeBeanParts([
        { bean: 'A', grind_weight: 8.999999 },
        { bean: 'B', grind_weight: '9' },
        { bean: 'C', grind_weight: -3 },
        { bean: 'D', grind_weight: NaN },
        { bean: 42, grind_weight: null },
      ]);

      expect(beans.grind_weight).toBe(9);
      expect(beans.bean_parts?.map((_p) => _p.grind_weight)).toEqual([
        9, 0, 0, 0, 0,
      ]);
      expect(beans.bean_parts?.[4].bean).toBe('');
    });

    it('gives every part bean_weight_in once one has it', () => {
      const beans = normalizeBeanParts([
        { bean: 'A', grind_weight: 9, bean_weight_in: 9.4 },
        { bean: 'B', grind_weight: 9 },
        { bean: 'C', grind_weight: 1, bean_weight_in: 0 },
      ]);
      const none = normalizeBeanParts([
        { bean: 'A', grind_weight: 9, bean_weight_in: 0 },
        { bean: 'B', grind_weight: 9 },
      ]);

      expect(beans.bean_parts?.map((_p) => _p.bean_weight_in)).toEqual([
        9.4, 9, 0,
      ]);
      expect(beans.bean_weight_in).toBe(18.4);
      expect(none.bean_weight_in).toBe(0);
      expect(none.bean_parts?.some((_p) => 'bean_weight_in' in _p)).toBeFalse();
    });

    it('saves parts that the reading rules take as they are', () => {
      const beans = normalizeBeanParts([
        { bean: 'A', grind_weight: 6.666 },
        { bean: 'B', grind_weight: 6.666, bean_weight_in: 7 },
        { bean: 'A', grind_weight: 1.001 },
        { bean: '', grind_weight: 4 },
      ]);
      const brew = saved({ config: { uuid: 'x' } }, beans);

      expect(beanPartsProblems(brew)).toEqual([]);
      expect(beanPartsOfBrew(brew)).toEqual(beans.bean_parts ?? []);
    });
  });

  describe('deleting beans', () => {
    const run = (
      brews: readonly (Record<string, unknown> | null)[],
      deleted: string[],
      stored: readonly string[] = ['A', 'B', 'C'],
    ) => brewsAfterDeletedBeans(brews, deleted, new Set(stored));

    /** The stored brews after the deletion is applied. */
    function apply(
      brews: Record<string, unknown>[],
      deleted: string[],
      stored?: readonly string[],
    ) {
      const { deleteBrews, rewriteBrews } = run(brews, deleted, stored);
      return brews
        .filter(
          (_b) => !deleteBrews.includes((_b.config as { uuid: string }).uuid),
        )
        .map((_b) => {
          const rewrite = rewriteBrews.find(
            (_r) => _r.uuid === (_b.config as { uuid: string }).uuid,
          );
          return rewrite ? saved(_b, rewrite.beans) : _b;
        });
    }

    it('keeps the 18 g of A+B after deleting B, through edit, repeat and save', () => {
      const [afterDelete] = apply([mixed()], ['B']);

      expect(afterDelete.grind_weight).toBe(18);
      expect(beanUuidsOfBrew(afterDelete)).toEqual(['A']);
      expect(doseOfBeanInBrew(afterDelete, 'A')).toBe(9);

      // Edit and save without changes: the form starts from the parts.
      const edited = saved(
        afterDelete,
        normalizeBeanParts(beanPartsOfBrew(afterDelete)),
      );
      expect(edited.grind_weight).toBe(18);
      expect(edited.bean).toBe('A');

      // Repeat: the gone bean cannot be guessed, A comes alone.
      expect(beansFromPreviousBrew(edited, REPEAT_ALL, () => true)).toEqual({
        bean: 'A',
      });
    });

    it('deletes the brew once A and then B are deleted', () => {
      const afterA = apply([mixed()], ['A']);
      expect(afterA.length).toBe(1);
      expect(run(afterA, ['B']).deleteBrews).toEqual(['brew']);
      expect(apply(afterA, ['B'])).toEqual([]);
    });

    it('deletes the brew when its other bean is already missing from the stored beans', () => {
      // B was deleted by an older version, which keeps the brew of A.
      expect(run([mixed()], ['A'], ['A'])).toEqual({
        deleteBrews: ['brew'],
        rewriteBrews: [],
      });
    });

    it('never moves a missing bean up into the main bean', () => {
      const brew = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 6 },
          { bean: 'B', grind_weight: 6 },
          { bean: 'C', grind_weight: 6 },
        ],
      });
      const [after] = apply([brew], ['A'], ['A', 'C']);

      expect(after.bean).toBe('C');
      expect(after.grind_weight).toBe(18);
      expect(beanUuidsOfBrew(after)).toEqual(['C']);
    });

    it('deletes a single bean brew with its bean, as always', () => {
      const single = {
        config: { uuid: 'single' },
        bean: 'A',
        grind_weight: 18,
      };

      expect(
        run(
          [
            single,
            mixed({
              config: { uuid: 'other' },
              bean: 'C',
              bean_parts: undefined,
            }),
          ],
          ['A'],
        ),
      ).toEqual({
        deleteBrews: ['single'],
        rewriteBrews: [],
      });
    });

    it('moves the next real bean up when the first bean is deleted', () => {
      const brew = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 6 },
          { bean: 'B', grind_weight: 6 },
          { bean: 'C', grind_weight: 6 },
        ],
      });
      const [after] = apply([brew], ['A']);

      expect(after.bean).toBe('B');
      expect(after.grind_weight).toBe(18);
      expect(beanUuidsOfBrew(after)).toEqual(['B', 'C']);
      expect(
        (after.bean_parts as { bean: string }[]).map((_p) => _p.bean),
      ).toEqual(['B', '', 'C']);
      expect(beanPartsProblems(after)).toEqual([]);
    });

    it('deletes along a green bean only the brews of its roasts alone', () => {
      // B is roasted from the green bean, A is bought.
      const both = mixed();
      const onlyB = { config: { uuid: 'onlyB' }, bean: 'B', grind_weight: 15 };
      const result = run([both, onlyB, null], ['B', 'B2']);

      expect(result.deleteBrews).toEqual(['onlyB']);
      expect(result.rewriteBrews.map((_r) => _r.uuid)).toEqual(['brew']);
    });

    it('skips brews without a uuid and brews of other beans', () => {
      expect(
        run(
          [
            { bean: 'A', grind_weight: 18 },
            mixed({ bean: 'C', bean_parts: [] }),
          ],
          ['A'],
        ),
      ).toEqual({ deleteBrews: [], rewriteBrews: [] });
    });
  });

  describe('taking over the beans of a previous brew', () => {
    const open =
      (..._open: string[]) =>
      (_uuid: string) =>
        _open.includes(_uuid);
    const threeBeans = mixed({
      grind_weight: 18,
      bean_weight_in: 19,
      bean_parts: [
        { bean: 'A', grind_weight: 6, bean_weight_in: 6.5 },
        { bean: 'B', grind_weight: 6, bean_weight_in: 6 },
        { bean: 'C', grind_weight: 6, bean_weight_in: 6.5 },
      ],
    });

    it('takes every bean with its weights when all are open', () => {
      expect(
        beansFromPreviousBrew(threeBeans, REPEAT_ALL, open('A', 'B', 'C')),
      ).toEqual({
        bean: 'A',
        parts: [
          { bean: 'A', grind_weight: 6, bean_weight_in: 6.5 },
          { bean: 'B', grind_weight: 6, bean_weight_in: 6 },
          { bean: 'C', grind_weight: 6, bean_weight_in: 6.5 },
        ],
      });
    });

    it('takes every bean at 0 g for the weights not taken over', () => {
      const parts = beansFromPreviousBrew(
        threeBeans,
        { bean_type: true, grind_weight: false, bean_weight_in: false },
        open('A', 'B', 'C'),
      )?.parts;

      expect(parts).toEqual([
        { bean: 'A', grind_weight: 0 },
        { bean: 'B', grind_weight: 0 },
        { bean: 'C', grind_weight: 0 },
      ]);
      expect(
        beansFromPreviousBrew(
          threeBeans,
          { bean_type: true, grind_weight: false, bean_weight_in: true },
          open('A', 'B', 'C'),
        )?.parts,
      ).toEqual([
        { bean: 'A', grind_weight: 0, bean_weight_in: 6.5 },
        { bean: 'B', grind_weight: 0, bean_weight_in: 6 },
        { bean: 'C', grind_weight: 0, bean_weight_in: 6.5 },
      ]);
    });

    it('keeps the weight before grinding on all parts or on none', () => {
      const parts = beansFromPreviousBrew(
        mixed(),
        REPEAT_ALL,
        open('A', 'B'),
      )?.parts;

      expect(parts).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
      expect(normalizeBeanParts(parts ?? []).bean_weight_in).toBe(0);
      expect(
        beansFromPreviousBrew(
          threeBeans,
          { ...REPEAT_ALL, bean_weight_in: false },
          open('A', 'B', 'C'),
        )?.parts?.some((_part) => 'bean_weight_in' in _part),
      ).toBeFalse();
    });

    it('takes only the first open bean when another one is archived', () => {
      expect(
        beansFromPreviousBrew(threeBeans, REPEAT_ALL, open('A', 'B')),
      ).toEqual({ bean: 'A' });
      expect(
        beansFromPreviousBrew(threeBeans, REPEAT_ALL, open('B', 'C')),
      ).toEqual({ bean: 'B' });
      expect(beansFromPreviousBrew(threeBeans, REPEAT_ALL, open('C'))).toEqual({
        bean: 'C',
      });
    });

    it('takes no bean when none is open', () => {
      expect(beansFromPreviousBrew(threeBeans, REPEAT_ALL, open())).toEqual({
        bean: '',
      });
    });

    it('takes the next bean when one was deleted', () => {
      const brew = mixed({
        bean_parts: [
          { bean: 'A', grind_weight: 9 },
          { bean: '', grind_weight: 9 },
        ],
      });

      expect(beansFromPreviousBrew(brew, REPEAT_ALL, () => true)).toEqual({
        bean: 'A',
      });
      expect(
        beansFromPreviousBrew(threeBeans, REPEAT_ALL, open('A', 'C')),
      ).toEqual({ bean: 'A' });
    });

    it('takes a single bean while it is open', () => {
      const single = { bean: 'A', grind_weight: 18 };

      expect(beansFromPreviousBrew(single, REPEAT_ALL, open('A'))).toEqual({
        bean: 'A',
      });
      expect(beansFromPreviousBrew(single, REPEAT_ALL, open())).toEqual({
        bean: '',
      });
    });

    it('takes nothing when the bean is not taken over', () => {
      expect(
        beansFromPreviousBrew(
          threeBeans,
          { ...REPEAT_ALL, bean_type: false },
          () => true,
        ),
      ).toBeUndefined();
    });

    it('copies the parts instead of sharing them', () => {
      const brew = mixed();
      const parts = beansFromPreviousBrew(brew, REPEAT_ALL, () => true)?.parts;
      parts?.forEach((_part) => (_part.grind_weight = 1));

      expect(brew.bean_parts[0].grind_weight).toBe(9);
    });
  });

  describe('repeating as it is', () => {
    const beanOf =
      (_beans: Record<string, boolean>) =>
      (_uuid: string): { finished: boolean } | undefined =>
        _uuid in _beans ? { finished: _beans[_uuid] } : undefined;

    it('repeats when every bean is open', () => {
      expect(repeatBeansState(mixed(), beanOf({ A: false, B: false }))).toBe(
        'open',
      );
      expect(
        repeatBeansState({ bean: 'A', grind_weight: 18 }, beanOf({ A: false })),
      ).toBe('open');
    });

    it('stops when the first, another or the single bean is archived', () => {
      expect(repeatBeansState(mixed(), beanOf({ A: true, B: false }))).toBe(
        'archived',
      );
      expect(repeatBeansState(mixed(), beanOf({ A: false, B: true }))).toBe(
        'archived',
      );
      expect(
        repeatBeansState({ bean: 'A', grind_weight: 18 }, beanOf({ A: true })),
      ).toBe('archived');
    });

    it('stops as missing data when a bean is deleted, also before an archived one', () => {
      expect(repeatBeansState(mixed(), beanOf({ A: false }))).toBe('gone');
      expect(repeatBeansState(mixed(), beanOf({ B: true }))).toBe('gone');
    });

    it('stops as archived at an empty place or a brew without a bean, as older repeats left them', () => {
      expect(
        repeatBeansState(
          mixed({
            bean_parts: [
              { bean: 'A', grind_weight: 9 },
              { bean: '', grind_weight: 9 },
            ],
          }),
          beanOf({ A: false }),
        ),
      ).toBe('archived');
      expect(repeatBeansState({ grind_weight: 18 }, beanOf({}))).toBe(
        'archived',
      );
    });

    it('reads a mark kept as text as the list of the beans does', () => {
      const state = (finished: unknown) =>
        repeatBeansState({ bean: 'A', grind_weight: 18 }, () => ({ finished }));

      for (const no of ['no', 'Nein', 0, null, 'x']) {
        expect(state(no)).withContext(String(no)).toBe('open');
      }
      for (const yes of ['yes', 'ja', 1]) {
        expect(state(yes)).withContext(String(yes)).toBe('archived');
      }
    });
  });

  describe('archive', () => {
    const marks: Record<string, unknown> = {
      open: false,
      done: true,
      damaged: 'x',
    };
    const finishedOf = (_uuid: string) =>
      _uuid in marks ? marks[_uuid] : false;

    it('archives a brew only when all of its beans are', () => {
      expect(beansArchiveMark(['done'], finishedOf)).toBeTrue();
      expect(beansArchiveMark(['open'], finishedOf)).toBeFalse();
      expect(beansArchiveMark(['done', 'open'], finishedOf)).toBeFalse();
      expect(beansArchiveMark(['done', 'done'], finishedOf)).toBeTrue();
    });

    it('passes on a damaged mark and asks for a brew without bean', () => {
      expect(beansArchiveMark(['damaged'], finishedOf)).toBe('x');
      expect(beansArchiveMark(['done', 'damaged'], finishedOf)).toBe('x');
      expect(beansArchiveMark(['damaged', 'open'], finishedOf)).toBeFalse();
      const asked: string[] = [];
      beansArchiveMark([], (_uuid) => asked.push(_uuid) && false);
      expect(asked).toEqual(['']);
    });
  });

  describe('labels', () => {
    const beans: Record<string, { name: string; roastingDate?: string }> = {
      A: { name: 'Ethiopia', roastingDate: '2026-11-01' },
      B: { name: 'Brazil' },
      C: { name: 'Ethiopia', roastingDate: '2026-11-20' },
      D: { name: 'Ethiopia', roastingDate: '2026-11-20' },
      E: { name: 'Kenya' },
      F: { name: 'Kenya' },
    };
    const beanOf = (_uuid: string) => beans[_uuid];
    const parts = (...uuids: string[]) =>
      uuids.map((_bean) => ({ bean: _bean, grind_weight: 1 }));

    it('names each part by its bean, or as gone', () => {
      expect(partLabels(parts('A', 'B', '', 'X'), beanOf)).toEqual([
        { name: 'Ethiopia' },
        { name: 'Brazil' },
        { name: '' },
        { name: '' },
      ]);
    });

    it('tells beans of the same name apart by roast date, then by position', () => {
      expect(partLabels(parts('A', 'C', 'D', 'E', 'F'), beanOf)).toEqual([
        { name: 'Ethiopia', roastingDate: '2026-11-01' },
        { name: 'Ethiopia', roastingDate: '2026-11-20', number: 2 },
        { name: 'Ethiopia', roastingDate: '2026-11-20', number: 3 },
        { name: 'Kenya', number: 4 },
        { name: 'Kenya', number: 5 },
      ]);
    });
  });

  it('accepts a Brew, a store entry and stored data alike', () => {
    const brew = new Brew();
    brew.initializeByObject(mixed() as unknown as Brew);
    const inputs: BrewBeanFields[] = [brew, Object.freeze(mixed()), mixed()];
    for (const input of inputs) {
      expect(beanUuidsOfBrew(input)).toEqual(['A', 'B']);
    }
  });
});
