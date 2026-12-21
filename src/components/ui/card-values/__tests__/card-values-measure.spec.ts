import {
  clearCardValuesWidthCache,
  columnWidthOf,
  measuredKey,
  observeCardValuesGrid,
  planCardValues,
} from '../card-values-measure';

describe('card-values-measure', () => {
  beforeEach(() => {
    clearCardValuesWidthCache();
  });

  it('computes column width for two- and three-column grids', () => {
    expect(columnWidthOf(326, 12)).toBe(157);
    expect(columnWidthOf(520, 12)).toBeCloseTo((520 - 24) / 3, 5);
    expect(columnWidthOf(560, 12)).toBeCloseTo((560 - 24) / 3, 5);
  });

  it('builds fast cache keys and skips flavor lists', () => {
    expect(
      measuredKey('2|16px|16px|', {
        key: 'flavors',
        label: 'Aromen',
        shown: 'Beere',
        flavors: [{ name: 'Beere' }],
      }),
    ).toBeUndefined();

    const a = measuredKey('2|16px|16px|', {
      key: 'dose',
      label: 'Dosis',
      shown: '18 g',
      figure: { number: '18', unit: 'g' },
    });
    const b = measuredKey('2|16px|16px|', {
      key: 'dose',
      label: 'Dosis',
      shown: '18 g',
    });
    expect(a).toBeDefined();
    expect(a).not.toBe(b);
  });

  it('returns empty cut for non-positive width and FitMeasure on cache miss', () => {
    const metrics = { gap: 12, fontSize: '16px', rootFontSize: '16px' };
    expect(
      planCardValues(
        [{ key: 'dose', label: 'Dosis', shown: '18 g' }],
        0,
        metrics,
      ),
    ).toEqual({ cut: new Set() });

    const plan = planCardValues(
      [{ key: 'dose', label: 'Dosis', shown: '18 g' }],
      326,
      metrics,
    );
    expect('column' in plan).toBeTrue();
    if ('column' in plan) {
      expect(plan.column).toBe(157);
    }
  });

  it('observes and unobserves a grid through the shared ResizeObserver', async () => {
    const grid = document.createElement('dl');
    grid.style.width = '300px';
    grid.style.height = '40px';
    document.body.appendChild(grid);
    const widths: number[] = [];
    const stop = observeCardValuesGrid(grid, {
      listed: () => true,
      values: () => [],
      onWidth: (w) => widths.push(w),
      apply: () => undefined,
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(widths.at(-1)).toBeCloseTo(300, 0);
    } finally {
      stop();
      grid.remove();
    }
  });
});
