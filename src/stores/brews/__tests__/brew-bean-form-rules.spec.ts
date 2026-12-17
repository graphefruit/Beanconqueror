import { Brew } from '../../../classes/brew/brew';
import { IBrew } from '../../../interfaces/brew/iBrew';
import {
  beanPartsPlace,
  formBeansOfParts,
  gramsOfText,
  partsHaveBeanWeightIn,
  reconcileFormBeans,
  startBeanParts,
  withAddedPart,
  withoutPart,
  withPartBean,
  withPartWeight,
  writeBeansToSave,
  writeBrewBeans,
} from '../brew-bean-form-rules';
import { BrewBeans } from '../brew-bean-rules';

const AB = [
  { bean: 'A', grind_weight: 9 },
  { bean: 'B', grind_weight: 9 },
];

function formBrew(fields: Partial<BrewBeans> = {}): BrewBeans {
  return { bean: 'A', grind_weight: 18, bean_weight_in: 0, ...fields };
}

describe('brew bean form rules', () => {
  describe('grams typed in', () => {
    it('reads a decimal comma or point and rounds to the hundredth', () => {
      expect(gramsOfText('9,5')).toBe(9.5);
      expect(gramsOfText('9.125')).toBe(9.13);
      expect(gramsOfText(17.999999)).toBe(18);
    });

    it('reads the grouping of the app language', () => {
      expect(gramsOfText('1.234,5', 'de')).toBe(1234.5);
      expect(gramsOfText('1,234.5', 'en')).toBe(1234.5);
      expect(gramsOfText('1.234,5')).toBe(0);
    });

    it('reads an empty field and anything else than a positive number as 0', () => {
      expect(gramsOfText('')).toBe(0);
      expect(gramsOfText(null)).toBe(0);
      expect(gramsOfText(undefined)).toBe(0);
      expect(gramsOfText('abc')).toBe(0);
      expect(gramsOfText('-3')).toBe(0);
    });
  });

  describe('using a second bean', () => {
    it('keeps the dose so far with the first bean and adds the second without one', () => {
      expect(startBeanParts(formBrew(), 'B', false)).toEqual([
        { bean: 'A', grind_weight: 18 },
        { bean: 'B', grind_weight: 0 },
      ]);
    });

    it('reads a dose the form still holds as typed text', () => {
      expect(
        startBeanParts({ bean: 'A', grind_weight: '18,5' }, 'B', false),
      ).toEqual([
        { bean: 'A', grind_weight: 18.5 },
        { bean: 'B', grind_weight: 0 },
      ]);
    });

    it('gives every part a bean weight when it is shown', () => {
      expect(startBeanParts(formBrew(), 'B', true)).toEqual([
        { bean: 'A', grind_weight: 18, bean_weight_in: 0 },
        { bean: 'B', grind_weight: 0, bean_weight_in: 0 },
      ]);
    });

    it('keeps a bean weight entered before, also when it is hidden', () => {
      const parts = startBeanParts(
        formBrew({ bean_weight_in: 18.4 }),
        'B',
        false,
      );

      expect(parts).toEqual([
        { bean: 'A', grind_weight: 18, bean_weight_in: 18.4 },
        { bean: 'B', grind_weight: 0, bean_weight_in: 0 },
      ]);
      expect(partsHaveBeanWeightIn(parts)).toBeTrue();
    });

    it('starts with an empty place when the brew has no bean yet', () => {
      expect(startBeanParts({}, 'B', false)).toEqual([
        { bean: '', grind_weight: 0 },
        { bean: 'B', grind_weight: 0 },
      ]);
    });
  });

  describe('editing the parts', () => {
    it('gives a new list each time and leaves the old one', () => {
      const parts = AB.map((_part) => ({ ..._part }));

      const added = withAddedPart(parts, 'C');
      const changedBean = withPartBean(parts, 1, 'D');
      const weighed = withPartWeight(parts, 0, 'grind_weight', 10);
      const removed = withoutPart(parts, 0);

      expect(parts).toEqual(AB);
      expect(added).toEqual([...AB, { bean: 'C', grind_weight: 0 }]);
      expect(added[0]).not.toBe(parts[0]);
      expect(changedBean[1].bean).toBe('D');
      expect(weighed[0].grind_weight).toBe(10);
      expect(removed).toEqual([{ bean: 'B', grind_weight: 9 }]);
      expect(removed[0]).not.toBe(parts[1]);
    });

    it('adds a part with a bean weight when the others have one', () => {
      expect(
        withAddedPart([{ bean: 'A', grind_weight: 9, bean_weight_in: 9 }], 'B'),
      ).toEqual([
        { bean: 'A', grind_weight: 9, bean_weight_in: 9 },
        { bean: 'B', grind_weight: 0, bean_weight_in: 0 },
      ]);
    });

    it('takes no negative or broken weight', () => {
      expect(withPartWeight(AB, 1, 'bean_weight_in', NaN)[1]).toEqual({
        bean: 'B',
        grind_weight: 9,
        bean_weight_in: 0,
      });
      expect(withPartWeight(AB, 1, 'grind_weight', -2)[1].grind_weight).toBe(0);
    });
  });

  describe('what the form holds', () => {
    it('takes the first part as the bean and the sums as the totals', () => {
      expect(
        formBeansOfParts([
          { bean: 'A', grind_weight: 9.1, bean_weight_in: 9.3 },
          { bean: 'B', grind_weight: 8.9, bean_weight_in: 9 },
        ]),
      ).toEqual({
        bean: 'A',
        grind_weight: 18,
        bean_weight_in: 18.3,
        bean_parts: [
          { bean: 'A', grind_weight: 9.1, bean_weight_in: 9.3 },
          { bean: 'B', grind_weight: 8.9, bean_weight_in: 9 },
        ],
      });
    });

    it('keeps an empty first place where the user sees it until saving', () => {
      expect(
        formBeansOfParts([
          { bean: '', grind_weight: 9 },
          { bean: 'B', grind_weight: 9 },
        ]).bean,
      ).toBe('');
    });

    it('is a single bean again with the dose of the last part', () => {
      expect(formBeansOfParts([{ bean: 'B', grind_weight: 9 }])).toEqual({
        bean: 'B',
        grind_weight: 9,
        bean_weight_in: 0,
      });
    });

    it('writes the parts into the brew, and removes the field for one bean', () => {
      const brew = formBrew();
      writeBrewBeans(brew, formBeansOfParts(AB));
      expect(brew.bean_parts).toEqual(AB);

      writeBrewBeans(brew, formBeansOfParts([AB[1]]));
      expect(brew).toEqual({ bean: 'B', grind_weight: 9, bean_weight_in: 0 });
      expect('bean_parts' in brew).toBeFalse();
    });
  });

  describe('saving', () => {
    it('moves the first real bean first and adds up the same bean', () => {
      const brew = formBrew({
        bean: '',
        bean_parts: [
          { bean: '', grind_weight: 3 },
          { bean: 'B', grind_weight: 9 },
          { bean: 'B', grind_weight: 6 },
        ],
      });

      writeBeansToSave(brew);

      expect(brew).toEqual({
        bean: 'B',
        grind_weight: 18,
        bean_weight_in: 0,
        bean_parts: [
          { bean: 'B', grind_weight: 15 },
          { bean: '', grind_weight: 3 },
        ],
      });
    });

    it('saves a single part left as a single bean', () => {
      const brew = formBrew({
        bean_parts: [
          { bean: 'A', grind_weight: 9 },
          { bean: 'A', grind_weight: 9 },
        ],
      });

      writeBeansToSave(brew);

      expect(brew).toEqual({ bean: 'A', grind_weight: 18, bean_weight_in: 0 });
    });

    it('leaves a brew without parts exactly as it is', () => {
      const brew = formBrew({ grind_weight: 17.999999 });

      writeBeansToSave(brew);

      expect(brew).toEqual(formBrew({ grind_weight: 17.999999 }));
    });
  });

  describe('a brew an older version changed', () => {
    /** Made with A and B, then an older version chose C with 20 g. */
    function changedBean(): IBrew {
      return {
        bean: 'C',
        grind_weight: 20,
        bean_weight_in: 0,
        bean_parts: AB.map((_part) => ({ ..._part })),
      } as unknown as IBrew;
    }

    function editAndSave(stored: IBrew): Brew {
      const form = new Brew();
      form.initializeByObject(stored);
      reconcileFormBeans(form);
      return form;
    }

    it('opens with the bean and the dose the older version chose', () => {
      const form = editAndSave(changedBean());

      expect(form.bean).toBe('C');
      expect(form.grind_weight).toBe(20);
      expect(form.bean_parts).toBeUndefined();
    });

    it('keeps that bean and dose when saved', () => {
      const form = editAndSave(changedBean());
      form.note = 'tastes fine';

      writeBeansToSave(form);

      expect(form.bean).toBe('C');
      expect(form.grind_weight).toBe(20);
      expect(form.bean_parts).toBeUndefined();
    });

    it('keeps that bean and dose when saved without opening the form', () => {
      const brew = changedBean() as unknown as BrewBeans;

      writeBeansToSave(brew);

      expect(brew).toEqual({ bean: 'C', grind_weight: 20, bean_weight_in: 0 });
    });

    it('spreads a dose changed by an older version over the parts', () => {
      const stored = {
        bean: 'A',
        grind_weight: 20,
        bean_weight_in: 0,
        bean_parts: AB.map((_part) => ({ ..._part })),
      } as unknown as IBrew;
      const form = editAndSave(stored);

      expect(form.grind_weight).toBe(20);
      expect(form.bean_parts).toEqual([
        { bean: 'A', grind_weight: 10 },
        { bean: 'B', grind_weight: 10 },
      ]);

      writeBeansToSave(form);

      expect(form.grind_weight).toBe(20);
      expect(form.bean_parts).toEqual([
        { bean: 'A', grind_weight: 10 },
        { bean: 'B', grind_weight: 10 },
      ]);
    });

    it('leaves a single bean and consistent parts as they are', () => {
      const single = formBrew({ grind_weight: 17.999999 });
      reconcileFormBeans(single);
      expect(single).toEqual(formBrew({ grind_weight: 17.999999 }));

      const parts = formBrew({ bean_parts: AB.map((_part) => ({ ..._part })) });
      reconcileFormBeans(parts);
      expect(parts).toEqual(formBrew({ bean_parts: AB }));
    });
  });

  describe('cancelling an edit', () => {
    it('leaves the stored brew unchanged when the form changed the parts', () => {
      const stored = {
        bean: 'A',
        grind_weight: 18,
        bean_weight_in: 0,
        bean_parts: AB.map((_part) => ({ ..._part })),
      } as unknown as IBrew;
      const before = JSON.stringify(stored);
      const form = new Brew();
      form.initializeByObject(stored);

      writeBrewBeans(
        form,
        formBeansOfParts(
          withPartWeight(form.bean_parts, 1, 'grind_weight', 12),
        ),
      );
      form.bean_parts[0].grind_weight = 1;
      writeBeansToSave(form);

      expect(JSON.stringify(stored)).toBe(before);
    });
  });

  describe('where the parts are edited', () => {
    it('is the bean, or the first weight shown when the bean is hidden', () => {
      expect(beanPartsPlace(['grind_weight', 'bean_type'])).toBe('bean_type');
      expect(beanPartsPlace(['bean_weight_in', 'grind_weight'])).toBe(
        'grind_weight',
      );
      expect(beanPartsPlace(['mill', 'bean_weight_in'])).toBe('bean_weight_in');
      expect(beanPartsPlace(['mill'])).toBeUndefined();
    });
  });
});
