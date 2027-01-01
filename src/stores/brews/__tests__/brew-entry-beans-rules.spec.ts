import type { DraftValues } from '../brew-draft';
import { changeBean, enterValue } from '../brew-draft-change-rules';
import {
  withAnotherBean,
  withBeanAt,
  withBeanWeight,
  withoutBean,
  type ChooseBeans,
} from '../brew-entry-beans-rules';
import { prefillIndex } from '../brew-prefill-index';
import { draftWith, TAKEN } from './played-brew';

/** What the rules leave of the beans and their weights. */
function beansOf({
  bean,
  bean_parts,
  grind_weight,
  bean_weight_in,
}: Readonly<DraftValues>) {
  return { bean, bean_parts, grind_weight, bean_weight_in };
}

/** 10 g of Kenya and 8 g of Brazil. */
const BLEND = {
  bean: 'kenya',
  grind_weight: 18,
  bean_parts: [
    { bean: 'kenya', grind_weight: 10 },
    { bean: 'brazil', grind_weight: 8 },
  ],
};

const chooseIn =
  (draft: ReturnType<typeof draftWith>): ChooseBeans =>
  (beans) =>
    changeBean(draft, beans, {
      index: () => prefillIndex([]),
      openMill: () => undefined,
      shows: () => true,
      fills: () => true,
    });
const never = (): never => {
  throw new Error('The first bean is still the same');
};

describe('the beans of a brew in its form', () => {
  it('are two once another one is added, which has no dose yet', () => {
    const draft = draftWith(
      { bean: 'kenya', grind_weight: 18 },
      { bean_type: TAKEN, grind_weight: TAKEN },
    );

    const { values, origins, change } = withAnotherBean(draft, 'brazil', false);

    expect(beansOf(values)).toEqual({
      bean: 'kenya',
      bean_parts: [
        { bean: 'kenya', grind_weight: 18 },
        { bean: 'brazil', grind_weight: 0 },
      ],
      grind_weight: 18,
      bean_weight_in: 0,
    });
    // Somebody has chosen it, but nothing follows a second bean.
    expect(origins.bean_type).toEqual({ kind: 'own' });
    expect(change).toBeUndefined();
  });

  it('are three with one more, each with its weight before grinding where that is entered', () => {
    const { values } = withAnotherBean(draftWith(BLEND), 'peru', true);

    expect(values.bean_parts).toEqual([
      ...BLEND.bean_parts,
      { bean: 'peru', grind_weight: 0 },
    ]);
    expect(
      withAnotherBean(
        draftWith({ bean: 'kenya', bean_weight_in: 18.4, grind_weight: 18 }),
        'brazil',
        true,
      ).values.bean_parts,
    ).toEqual([
      { bean: 'kenya', grind_weight: 18, bean_weight_in: 18.4 },
      { bean: 'brazil', grind_weight: 0, bean_weight_in: 0 },
    ]);
  });

  it('have another one in a place with the weights of the one before', () => {
    const draft = draftWith(BLEND);

    const second = withBeanAt(draft, 1, 'peru', chooseIn(draft));

    expect(beansOf(second.values)).toEqual({
      ...beansOf(draft.values),
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'peru', grind_weight: 8 },
      ],
    });
    // The one that leads is the same, so nothing else goes with it.
    expect(second.change).toEqual({
      of: 'bean_type',
      fields: [],
      entered: [],
      before: draft,
    });

    const first = withBeanAt(draft, 0, 'peru', chooseIn(draft));

    expect(first.values.bean).toBe('peru');
    expect(first.values.bean_parts.map(({ bean }) => bean)).toEqual([
      'peru',
      'brazil',
    ]);
    // The grind size goes by the first one.
    expect(first.change.of).toBe('bean_type');
    expect(first.change.entered).toEqual([]);
  });

  it('are one with both weights where the same is chosen twice', () => {
    const draft = draftWith(BLEND);

    expect(
      beansOf(withBeanAt(draft, 1, 'kenya', chooseIn(draft)).values),
    ).toEqual({
      bean: 'kenya',
      bean_parts: undefined,
      grind_weight: 18,
      bean_weight_in: 0,
    });
  });

  it('is another one alone where there was one', () => {
    const draft = draftWith({ bean: 'kenya', grind_weight: 18 });

    const { values } = withBeanAt(draft, 0, 'brazil', chooseIn(draft));

    expect(beansOf(values)).toEqual({
      bean: 'brazil',
      bean_parts: undefined,
      grind_weight: 18,
      bean_weight_in: 0,
    });
  });

  it('are less with one that is taken out, and its dose goes along with the choice', () => {
    for (const [at, bean, grams] of [
      [1, 'kenya', 10],
      [0, 'brazil', 8],
    ] as const) {
      const draft = draftWith(BLEND, { grind_weight: TAKEN });

      const next = withoutBean(draft, at, chooseIn(draft));

      expect(beansOf(next.values)).toEqual({
        bean,
        bean_parts: undefined,
        grind_weight: grams,
        bean_weight_in: 0,
      });
      expect(next.change).toEqual({
        of: 'bean_type',
        fields: [
          {
            field: 'grind_weight',
            became: 'changed',
            before: { grind_weight: 18 },
            after: { grind_weight: grams },
          },
        ],
        entered: [],
        before: draft,
      });
      expect(next.origins.grind_weight).toEqual({ kind: 'own' });
    }
    // A brew does not go without any.
    const single = draftWith({ bean: 'kenya' });
    expect(withoutBean(single, 0, never)).toBe(single);
  });

  it('have a dose each, which add up to that of the brew', () => {
    const { values, origins } = withBeanWeight(
      draftWith(BLEND),
      1,
      'grind_weight',
      9.25,
    );

    expect(values.grind_weight).toBe(19.25);
    expect(values.bean_parts[1].grind_weight).toBe(9.25);
    expect(origins.grind_weight).toEqual({ kind: 'own' });
  });

  it('keep what else was entered in the brew', () => {
    const draft = enterValue(
      draftWith({ bean: 'kenya', grind_weight: 18 }),
      'note',
      { note: 'fruity' },
      'own',
    );

    expect(withAnotherBean(draft, 'brazil', false).values.note).toBe('fruity');
  });
});
