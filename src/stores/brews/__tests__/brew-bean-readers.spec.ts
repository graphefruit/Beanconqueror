import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { Brew, BrewInstanceHelper } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { buildBeanUsage } from '../../beans/bean-usage.store';
import { brewsDeletedWith, deleteBeanQuestion } from '../../delete-rules';
import { hasBeanParts } from '../brew-bean-rules';
import { brewReferences, segmentOf, toListRows } from '../brew-list-rules';
import { buildBrewsByRef, buildEquipmentUsage } from '../brew-usage.store';

type StoredEntry = Record<string, unknown> & {
  config: { uuid: string; unix_timestamp: number };
};

/** A + B, 9 g each: the rest of an old bag brewed with a new one. */
function twoBeans(
  uuid: string,
  fields: Record<string, unknown> = {},
): StoredEntry {
  return {
    config: { uuid, unix_timestamp: 100 },
    bean: 'A',
    grind_weight: 18,
    bean_weight_in: 0,
    mill: 'mill',
    method_of_preparation: 'prep',
    bean_parts: [
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 9 },
    ],
    ...fields,
  };
}

function single(uuid: string, bean: string, grams: number): StoredEntry {
  return {
    config: { uuid, unix_timestamp: 50 },
    bean,
    grind_weight: grams,
    bean_weight_in: 0,
    mill: 'mill',
  };
}

describe('readers of brews with more than one bean', () => {
  it('knows a brew of several beans by its parts', () => {
    expect(hasBeanParts(twoBeans('x'))).toBeTrue();
    expect(hasBeanParts(single('y', 'A', 18))).toBeFalse();
    expect(hasBeanParts({ bean_parts: [{ bean: 'A' }] })).toBeFalse();
    expect(hasBeanParts(null)).toBeFalse();
  });

  describe('bean usage', () => {
    it('takes 9 g from each bean of A 9 g + B 9 g and counts the brew for both', () => {
      const usage = buildBeanUsage([twoBeans('x'), single('y', 'A', 20)]);

      expect(usage.get('A')).toEqual({
        brews: 2,
        grams: 29,
        lastBrewAt: 100,
      });
      expect(usage.get('B')).toEqual({ brews: 1, grams: 9, lastBrewAt: 100 });
    });

    it('takes the share of the dose before grinding when the brew has one', () => {
      const usage = buildBeanUsage([
        twoBeans('x', {
          bean_weight_in: 20,
          bean_parts: [
            { bean: 'A', grind_weight: 9, bean_weight_in: 12 },
            { bean: 'B', grind_weight: 9, bean_weight_in: 8 },
          ],
        }),
      ]);

      expect(usage.get('A')?.grams).toBe(12);
      expect(usage.get('B')?.grams).toBe(8);
    });

    it('charges nobody for the part of a bean that is gone', () => {
      const usage = buildBeanUsage([
        twoBeans('x', {
          bean_parts: [
            { bean: 'A', grind_weight: 9 },
            { bean: '', grind_weight: 9 },
          ],
        }),
      ]);

      expect(usage.get('A')?.grams).toBe(9);
      expect(usage.has('')).toBeFalse();
    });

    it('charges the whole dose to the bean when 8.8 changed the bean of the brew', () => {
      const usage = buildBeanUsage([twoBeans('x', { bean: 'C' })]);

      expect(usage.get('C')?.grams).toBe(18);
      expect(usage.has('A')).toBeFalse();
      expect(usage.has('B')).toBeFalse();
    });
  });

  describe('brews of a bean', () => {
    it('lists a brew of A and B under both beans, once each', () => {
      const brews = [single('y', 'A', 18), twoBeans('x')];
      const byBean = buildBrewsByRef(brews, 'bean');

      expect(byBean.get('A')).toEqual([brews[0], brews[1]]);
      expect(byBean.get('B')).toEqual([brews[1]]);
    });

    it('lists the brew under its grinder only once', () => {
      const brews = [twoBeans('x')];

      expect(buildBrewsByRef(brews, 'mill').get('mill')).toEqual(brews);
    });

    it('counts both beans for the grinder', () => {
      const usage = buildEquipmentUsage(
        [twoBeans('x'), single('y', 'C', 18)],
        'mill',
      ).get('mill');

      expect([...usage.beans]).toEqual(['A', 'B', 'C']);
      expect(usage.grindWeight).toBe(36);
      expect(usage.brews).toBe(2);
    });
  });

  describe('archive', () => {
    const references = (archived: readonly string[]) =>
      brewReferences(
        ['A', 'B'].map((_uuid) => ({
          config: { uuid: _uuid },
          finished: archived.includes(_uuid),
        })),
        [{ config: { uuid: 'mill' }, finished: false }],
        [{ config: { uuid: 'prep' }, finished: false }],
      );
    const [row] = toListRows([twoBeans('x')]);

    it('keeps the beans of the row only for a brew of several', () => {
      expect(row.beans).toEqual(['A', 'B']);
      expect(toListRows([single('y', 'A', 18)])[0].beans).toBeUndefined();
    });

    it('keeps a brew current while one of its bags is open', () => {
      expect(segmentOf(row, references(['A']))).toBe('open');
      expect(segmentOf(row, references(['B']))).toBe('open');
    });

    it('archives it once all of its bags are', () => {
      expect(segmentOf(row, references(['A', 'B']))).toBe('archive');
      expect(segmentOf(row, references([]))).toBe('open');
    });

    describe('of a brew instance', () => {
      let finished: Record<string, boolean>;

      beforeEach(() => {
        finished = {};
        BrewInstanceHelper.setEntryAmountBackToZero();
        spyOn(UIBeanStorage, 'getInstance').and.returnValue({
          getByUUID: (_uuid: string) =>
            _uuid in finished
              ? { config: { uuid: _uuid }, finished: finished[_uuid] }
              : undefined,
        } as unknown as UIBeanStorage);
      });

      function brewOf(stored: StoredEntry): Brew {
        const brew = new Brew();
        brew.initializeByObject(stored as unknown as IBrew);
        spyOn(brew, 'getMill').and.returnValue(new Mill());
        spyOn(brew, 'getPreparation').and.returnValue(new Preparation());
        return brew;
      }

      it('is archived only when all of its beans are', () => {
        const brew = brewOf(twoBeans('x'));

        finished = { A: true, B: false };
        expect(brew.isArchived()).toBeFalse();
        finished = { A: true, B: true };
        // As a change of the beans does.
        BrewInstanceHelper.setEntryAmountBackToZero();
        expect(brew.isArchived()).toBeTrue();
      });

      it('is current with a damaged mark of its grinder or method, as in the list', () => {
        finished = { A: false, B: false };
        const brew = brewOf(twoBeans('x'));
        brew.getMill().finished = 'true' as unknown as boolean;
        brew.getPreparation().finished = 1 as unknown as boolean;

        expect(brew.isArchived()).toBeFalse();
        brew.getMill().finished = true;
        expect(brew.isArchived()).toBeTrue();
      });

      it('counts a bean that is gone as open, like a single one', () => {
        finished = { A: true };

        expect(brewOf(twoBeans('x')).isArchived()).toBeFalse();
      });
    });
  });

  describe('deleting a bean', () => {
    const beans = [
      { config: { uuid: 'A' } },
      { config: { uuid: 'B' }, bean_roast_information: { bean_uuid: 'green' } },
    ];
    const brews = [twoBeans('x'), single('y', 'B', 18)];

    it('takes along only the brews it leaves without a bean', () => {
      expect(brewsDeletedWith('bean', 'B', { beans, brews })).toEqual(['y']);
      expect(brewsDeletedWith('bean', 'A', { beans, brews })).toEqual([]);
    });

    it('takes along with a green bean only the brews of its roasts alone', () => {
      expect(brewsDeletedWith('greenBean', 'green', { beans, brews })).toEqual([
        'y',
      ]);
    });

    it('asks with both numbers when brews keep their other beans', () => {
      expect(
        deleteBeanQuestion(
          'DELETE_BEAN_QUESTION',
          { deleted: 1, kept: 1 },
          'en',
        ),
      ).toEqual([
        { key: 'DELETE_BEAN_QUESTION_ONE', params: { count: 1 } },
        { key: 'DELETE_BEAN_KEEPS_BREWS_ONE', params: { count: 1 } },
      ]);
      expect(
        deleteBeanQuestion(
          'DELETE_BEAN_QUESTION',
          { deleted: 0, kept: 2 },
          'en',
        ),
      ).toEqual([
        { key: 'DELETE_BEAN_QUESTION_NONE', params: { count: 0 } },
        { key: 'DELETE_BEAN_KEEPS_BREWS_OTHER', params: { count: 2 } },
      ]);
    });

    for (const [language, texts] of [
      ['en', en],
      ['de', de],
    ] as const) {
      it(`names the number of kept brews in ${language}, not as a blend`, () => {
        for (const form of ['ONE', 'OTHER'] as const) {
          const text = texts[`DELETE_BEAN_KEEPS_BREWS_${form}`];
          expect(text).toContain('{{count}}');
          expect(text).not.toMatch(/blend|mix|mischung/i);
        }
      });
    }

    it('asks as before when no brew keeps other beans', () => {
      expect(
        deleteBeanQuestion(
          'DELETE_BEAN_QUESTION',
          { deleted: 3, kept: 0 },
          'en',
        ),
      ).toEqual([{ key: 'DELETE_BEAN_QUESTION_OTHER', params: { count: 3 } }]);
    });
  });
});
