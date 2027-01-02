import { beanBlocks, wideDates } from '../bean-form-blocks';

describe('beanBlocks', () => {
  it('puts neighbouring values and dates into one grid and single values into rows', () => {
    expect(
      beanBlocks(
        ['roaster', 'roastingDate', 'weight', 'rating', 'note'],
        false,
      ),
    ).toEqual([
      { kind: 'cells', keys: ['roaster', 'roastingDate', 'weight'] },
      { kind: 'row', key: 'rating' },
      { kind: 'cells', keys: ['note'] },
    ]);
  });

  it('shows the own roast name after the roast type where it is custom', () => {
    expect(beanBlocks(['roast', 'decaffeinated'], true)).toEqual([
      { kind: 'row', key: 'roast' },
      { kind: 'cells', keys: ['roast_custom'] },
      { kind: 'row', key: 'decaffeinated' },
    ]);
    expect(beanBlocks(['roast'], false)).toEqual([
      { kind: 'row', key: 'roast' },
    ]);
  });

  it('gives the mix, the origins and the fields of the origins parts of their own', () => {
    expect(
      beanBlocks(
        [
          'beanMix',
          'bean_information',
          'certification',
          'fob_price',
          'decaffeinated',
        ],
        false,
      ),
    ).toEqual([
      { kind: 'mix' },
      { kind: 'origins' },
      { kind: 'origin-fields', keys: ['certification', 'fob_price'] },
      { kind: 'row', key: 'decaffeinated' },
    ]);
  });
});

describe('wideDates', () => {
  const DATES = ['buyDate', 'openDate', 'bestDate', 'weight'];
  const wide = (keys: readonly string[], ...filled: string[]) => [
    ...wideDates(keys, (key) => filled.includes(key)),
  ];

  it('gives each empty date a row of its own, as it has the quick keys', () => {
    expect(wide(DATES)).toEqual(['buyDate', 'openDate', 'bestDate']);
  });

  it('sets two dates side by side and leaves the last of three the whole row', () => {
    expect(wide(DATES, 'buyDate', 'openDate')).toEqual(['bestDate']);
    expect(wide(DATES, 'buyDate', 'openDate', 'bestDate')).toEqual([
      'bestDate',
    ]);
  });

  it('leaves no value beside a date that has none of its kind beside it', () => {
    expect(wide(DATES, 'buyDate', 'bestDate')).toEqual([
      'buyDate',
      'openDate',
      'bestDate',
    ]);
    expect(wide(['date', 'weight', 'cost'], 'date', 'weight')).toEqual([
      'date',
    ]);
  });

  it('sets the roast date beside the roaster', () => {
    const keys = ['roaster', 'roastingDate', ...DATES];
    expect(wide(keys, 'roastingDate', 'buyDate', 'openDate')).toEqual([
      'bestDate',
    ]);
    expect(wide(keys)).toContain('roastingDate');
  });
});
