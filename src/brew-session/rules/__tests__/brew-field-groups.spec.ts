import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { newInstallBrewOrder } from '../../../stores/brews/brew-field-order-rules';
import {
  aroundBlockGroups,
  BREW_FORM_FIELDS,
  brewFieldGroups,
  BrewFieldKey,
  brewFieldLayout,
  firstFields,
} from '../brewFieldLayout';

function pourOver(): Preparation {
  const preparation = new Preparation();
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  return preparation;
}

describe('brewFieldGroups', () => {
  it('puts ground coffee, water and brew temperature in a grid with the ratio after the water', () => {
    expect(
      brewFieldGroups([
        'bean_type',
        'grind_weight',
        'brew_quantity',
        'brew_temperature',
        'water',
      ]),
    ).toEqual([
      { kind: 'rows', keys: ['bean_type'] },
      {
        kind: 'grid',
        keys: [
          'grind_weight',
          'brew_quantity',
          'brew_ratio',
          'brew_temperature',
        ],
      },
      { kind: 'rows', keys: ['water'] },
    ]);
  });

  it('places the ratio after the later of ground coffee and water', () => {
    expect(
      brewFieldGroups(['brew_quantity', 'brew_temperature', 'grind_weight']),
    ).toEqual([
      {
        kind: 'grid',
        keys: [
          'brew_quantity',
          'brew_temperature',
          'grind_weight',
          'brew_ratio',
        ],
      },
    ]);
  });

  it('makes a grid of two without the ratio when water is not in it', () => {
    // Espresso has no water; the brew temperature follows the ground coffee.
    expect(brewFieldGroups(['grind_weight', 'brew_temperature'])).toEqual([
      { kind: 'grid', keys: ['grind_weight', 'brew_temperature'] },
    ]);
  });

  it('keeps a single value a row, where the ratio of the details stays', () => {
    // The stored order of an installation before the redesign keeps the
    // water among the measured values (nothing is rewritten).
    const layout: BrewFieldKey[] = [
      'bean_type',
      'brew_ratio',
      'grind_weight',
      'mill',
      'blocks',
      'brew_time',
      'brew_quantity',
    ];
    expect(brewFieldGroups(layout)).toEqual([
      {
        kind: 'rows',
        keys: ['bean_type', 'brew_ratio', 'grind_weight', 'mill'],
      },
      { kind: 'blocks', keys: ['blocks'] },
      { kind: 'rows', keys: ['brew_time', 'brew_quantity'] },
    ]);
  });

  it('shows the ratio of the details only once, in the grid', () => {
    expect(
      brewFieldGroups([
        'bean_type',
        'brew_ratio',
        'grind_weight',
        'brew_quantity',
      ]),
    ).toEqual([
      { kind: 'rows', keys: ['bean_type'] },
      { kind: 'grid', keys: ['grind_weight', 'brew_quantity', 'brew_ratio'] },
    ]);
  });

  it('starts a new grid after the blocks and drops an emptied card', () => {
    expect(
      brewFieldGroups(['brew_ratio', 'grind_weight', 'brew_quantity']),
    ).toEqual([
      { kind: 'grid', keys: ['grind_weight', 'brew_quantity', 'brew_ratio'] },
    ]);
  });

  it('splits the groups around the blocks', () => {
    const groups = brewFieldGroups(['note', 'blocks', 'tds']);
    expect(aroundBlockGroups(groups)).toEqual({
      before: [{ kind: 'rows', keys: ['note'] }],
      after: [{ kind: 'rows', keys: ['tds'] }],
    });
    expect(aroundBlockGroups(brewFieldGroups(['note']))).toEqual({
      before: [{ kind: 'rows', keys: ['note'] }],
      after: [],
    });
  });

  it('shows ground coffee and water side by side in a new installation, the stored order as it is', () => {
    const settings = new Settings();
    const stored = brewFieldGroups(
      brewFieldLayout(BREW_FORM_FIELDS, settings, pourOver()),
    );
    expect(stored.some((group) => group.kind === 'grid')).toBeFalse();

    Object.assign(settings.brew_order, newInstallBrewOrder());
    const grids = brewFieldGroups(
      brewFieldLayout(BREW_FORM_FIELDS, settings, pourOver()),
    ).filter((group) => group.kind === 'grid');
    expect(grids).toEqual([
      {
        kind: 'grid',
        keys: [
          'grind_weight',
          'brew_quantity',
          'brew_ratio',
          'brew_temperature',
        ],
      },
    ]);
  });
});

describe('firstFields', () => {
  const grid = {
    kind: 'grid',
    keys: ['grind_weight', 'brew_quantity', 'brew_ratio'],
  } as const;
  const rows = { kind: 'rows', keys: ['note', 'tds'] } as const;

  it('takes the fields in their order and a card with its first field', () => {
    expect(firstFields([grid, rows], 0)).toEqual([]);
    expect(firstFields([grid, rows], 2)).toEqual([
      { kind: 'grid', keys: ['grind_weight', 'brew_quantity'] },
    ]);
    expect(firstFields([grid, rows], 4)).toEqual([
      grid,
      { kind: 'rows', keys: ['note'] },
    ]);
  });

  it('keeps whole cards as they are, also with more than there is', () => {
    const shown = firstFields([grid, rows], Infinity);
    expect(shown).toEqual([grid, rows]);
    expect(shown[0]).toBe(grid);
    expect(shown[1]).toBe(rows);
  });
});
