import { beanBlocks } from '../bean-form-blocks';

describe('beanBlocks', () => {
  it('puts neighbouring cells into one grid and single values into rows', () => {
    expect(
      beanBlocks(['name', 'roaster', 'roastingDate', 'weight', 'cost'], false),
    ).toEqual([
      { kind: 'cells', keys: ['name', 'roaster'] },
      { kind: 'row', key: 'roastingDate' },
      { kind: 'cells', keys: ['weight', 'cost'] },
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
