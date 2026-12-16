import {
  BrewBeanNameTexts,
  brewBeansView,
  NamedBean,
  partTitles,
  shareOfBean,
} from '../brew-bean-names';

const BEANS: Record<string, NamedBean> = {
  A: { name: 'Ethiopia', roaster: 'Roastery', roastingDate: '2026-11-01' },
  B: { name: 'Brazil', roaster: 'Roastery' },
  C: { name: 'Ethiopia', roaster: 'Other', roastingDate: '2026-11-20' },
  D: { name: 'Ethiopia', roastingDate: '2026-11-20' },
  E: { name: 'Kenya' },
};
const beanOf = (uuid: string) => BEANS[uuid];

const TEXTS: BrewBeanNameTexts = {
  none: () => 'Bean not available',
  numbered: (number) => `Bean ${number}`,
  date: (date) => date.slice(5),
  andMore: (bean, count) => `${bean} + ${count} more`,
  grams: (grams) => `${grams} g`,
};

/** A brew of `beans`, `grams` each. */
function brew(beans: string[], grams = 9, beanWeightIn?: number) {
  return {
    bean: beans[0],
    grind_weight: grams * beans.length,
    bean_weight_in: beanWeightIn === undefined ? 0 : beanWeightIn,
    bean_parts: beans.map((bean) => ({
      bean,
      grind_weight: grams,
      ...(beanWeightIn === undefined
        ? {}
        : { bean_weight_in: beanWeightIn / beans.length }),
    })),
  };
}

describe('brew bean names', () => {
  it('names a single bean as before, without shares', () => {
    const view = brewBeansView({ bean: 'A', grind_weight: 18 }, beanOf, TEXTS);

    expect(view).toEqual({
      name: 'Ethiopia',
      fullName: 'Ethiopia',
      roaster: 'Roastery',
      shares: [],
      sharesText: '',
      beanWeightInText: '',
    });
  });

  it('leaves the name of a single bean that is gone empty', () => {
    expect(brewBeansView({ bean: 'X' }, beanOf, TEXTS).name).toBe('');
    expect(brewBeansView({ bean: '' }, beanOf, TEXTS).name).toBe('');
  });

  it('names two beans "A + B" with the share of each', () => {
    const view = brewBeansView(brew(['A', 'B']), beanOf, TEXTS);

    expect(view.name).toBe('Ethiopia + Brazil');
    expect(view.fullName).toBe('Ethiopia + Brazil');
    expect(view.shares).toEqual([
      { bean: 'A', label: 'Ethiopia', grindWeight: 9 },
      { bean: 'B', label: 'Brazil', grindWeight: 9 },
    ]);
    expect(view.sharesText).toBe('Ethiopia 9 g, Brazil 9 g');
    expect(view.beanWeightInText).toBe('');
  });

  it('shortens three beans and more for a title, not for a screen reader', () => {
    const view = brewBeansView(brew(['A', 'B', 'E']), beanOf, TEXTS);

    expect(view.name).toBe('Ethiopia + 2 more');
    expect(view.fullName).toBe('Ethiopia + Brazil + Kenya');
  });

  it('tells beans of the same name apart by roast date, then by position', () => {
    expect(brewBeansView(brew(['A', 'C']), beanOf, TEXTS).name).toBe(
      'Ethiopia (11-01) + Ethiopia (11-20)',
    );
    expect(brewBeansView(brew(['C', 'D']), beanOf, TEXTS).fullName).toBe(
      'Ethiopia (11-20, Bean 1) + Ethiopia (11-20, Bean 2)',
    );
  });

  it('gives the name and what tells a bean apart in two pieces', () => {
    expect(
      partTitles(brew(['A', 'C', 'B', 'X']).bean_parts, beanOf, TEXTS),
    ).toEqual([
      { name: 'Ethiopia', apart: '11-01' },
      { name: 'Ethiopia', apart: '11-20' },
      { name: 'Brazil', apart: '' },
      { name: 'Bean not available', apart: '' },
    ]);
  });

  it('names a part whose bean is gone and keeps its grams', () => {
    const view = brewBeansView(brew(['A', 'X']), beanOf, TEXTS);

    expect(view.name).toBe('Ethiopia + Bean not available');
    expect(view.shares[1]).toEqual({
      bean: '',
      label: 'Bean not available',
      grindWeight: 9,
    });
  });

  it('shows the roaster only when all beans have the same one', () => {
    expect(brewBeansView(brew(['A', 'B']), beanOf, TEXTS).roaster).toBe(
      'Roastery',
    );
    expect(brewBeansView(brew(['A', 'C']), beanOf, TEXTS).roaster).toBe('');
    expect(brewBeansView(brew(['A', 'E']), beanOf, TEXTS).roaster).toBe('');
    expect(brewBeansView(brew(['A', 'X']), beanOf, TEXTS).roaster).toBe('');
  });

  it('gives the share of the bean weight when the brew has one', () => {
    const view = brewBeansView(brew(['A', 'B'], 9, 19), beanOf, TEXTS);

    expect(view.shares.map((share) => share.beanWeightIn)).toEqual([9.5, 9.5]);
    expect(view.beanWeightInText).toBe('Ethiopia 9.5 g, Brazil 9.5 g');
  });

  it('reads stale parts of a brew whose bean was changed as that bean', () => {
    const changed = { ...brew(['A', 'B']), bean: 'E' };

    const view = brewBeansView(changed, beanOf, TEXTS);

    expect(view.name).toBe('Kenya');
    expect(view.shares).toEqual([]);
  });

  it('finds the share of a bean, none for a single bean or an empty place', () => {
    const view = brewBeansView(brew(['A', 'X']), beanOf, TEXTS);

    expect(shareOfBean(view, 'A')?.grindWeight).toBe(9);
    expect(shareOfBean(view, '')).toBeUndefined();
    expect(shareOfBean(view, 'B')).toBeUndefined();
    expect(
      shareOfBean(brewBeansView({ bean: 'A' }, beanOf, TEXTS), 'A'),
    ).toBeUndefined();
  });
});
