import { beansWithout, keepsSwap } from '../brew-beans-undo-rules';
import type { BrewDraft, DraftChange, DraftValues } from '../brew-draft';

const brewOf = (...beans: readonly (readonly [string, number, number?])[]) =>
  ({
    bean: beans[0][0],
    grind_weight: beans.reduce((sum, [, grams]) => sum + grams, 0),
    bean_weight_in: beans.reduce((sum, [, , grams = 0]) => sum + grams, 0),
    bean_parts: beans.map(([bean, grind_weight, bean_weight_in]) => ({
      bean,
      grind_weight,
      ...(bean_weight_in !== undefined && { bean_weight_in }),
    })),
  }) as unknown as DraftValues;
const single = (bean: string, grind_weight: number) =>
  ({ bean, grind_weight, bean_weight_in: 0 }) as unknown as DraftValues;
const changeOf = (
  values: DraftValues,
  changes: Partial<DraftChange> = {},
): DraftChange => ({
  of: 'bean_type',
  before: { values } as BrewDraft,
  entered: ['bean_type'],
  fields: [{ field: 'grind_weight' }] as unknown as DraftChange['fields'],
  ...changes,
});
const doses = (before: DraftValues, now: DraftValues) =>
  beansWithout(changeOf(before), now)?.bean_parts?.map(
    ({ bean, grind_weight }) => `${bean} ${grind_weight}`,
  );

describe('the undo of a choice among several beans', () => {
  const BEFORE = brewOf(['kenya', 16], ['brazil', 6]);

  it('puts only the swapped bean back, whatever was typed or added since', () => {
    const now = brewOf(['kenya', 17], ['peru', 7], ['sidamo', 3]);
    expect(doses(BEFORE, now)).toEqual(['kenya 17', 'brazil 7', 'sidamo 3']);
    expect(beansWithout(changeOf(BEFORE), now).grind_weight).toBe(27);
  });

  it('brings the first one back to lead', () => {
    const now = brewOf(['peru', 16], ['brazil', 6]);
    expect(beansWithout(changeOf(BEFORE), now).bean).toBe('kenya');
  });

  it('puts one that was taken out back in its place, with its weight', () => {
    const three = brewOf(['kenya', 10], ['peru', 5], ['brazil', 3]);
    const now = brewOf(['kenya', 11], ['brazil', 3]);
    expect(doses(three, now)).toEqual(['kenya 11', 'peru 5', 'brazil 3']);
    // The last but one leaves a single bean.
    expect(doses(BEFORE, single('brazil', 6.5))).toEqual([
      'kenya 16',
      'brazil 6.5',
    ]);
  });

  it('keeps the weights before grinding', () => {
    const before = brewOf(['kenya', 12, 13.3], ['brazil', 6, 6.7]);
    const now = brewOf(['kenya', 12, 13.3], ['peru', 6, 7]);
    expect(beansWithout(changeOf(before), now).bean_parts[1]).toEqual({
      bean: 'brazil',
      grind_weight: 6,
      bean_weight_in: 7,
    });
  });

  it('has nothing to do where nothing was typed, or two places have become one', () => {
    const swapped = brewOf(['kenya', 16], ['peru', 6]);
    expect(
      beansWithout(changeOf(BEFORE, { entered: [] }), swapped),
    ).toBeUndefined();
    expect(
      beansWithout(changeOf(BEFORE, { fields: [] }), single('kenya', 23)),
    ).toBeUndefined();
  });

  it('is not for a brew with one bean', () => {
    expect(
      beansWithout(changeOf(single('kenya', 18)), single('peru', 18)),
    ).toBe(undefined);
  });

  it('stays on offer with one more bean, unless that is the one that had gone', () => {
    const swapped = brewOf(['kenya', 16], ['peru', 6]);
    expect(keepsSwap(BEFORE, swapped, 'sidamo')).toBeTrue();
    expect(keepsSwap(BEFORE, swapped, 'brazil')).toBeFalse();
    expect(keepsSwap(BEFORE, single('kenya', 16), 'sidamo')).toBeFalse();
  });
});
