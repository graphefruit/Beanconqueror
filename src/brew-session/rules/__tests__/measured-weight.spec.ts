import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { amountOnSecondCell, weighedAmount } from '../measured-weight';

const { ESPRESSO, ...OTHER_STYLES } = PREPARATION_STYLE_TYPE;

describe('measured weight', () => {
  it('is the beverage of an espresso, which needs no second cell', () => {
    expect(weighedAmount(ESPRESSO)).toBe('brew_beverage_quantity');
    expect(amountOnSecondCell(ESPRESSO)).toBeUndefined();
  });

  for (const style of Object.values(OTHER_STYLES)) {
    it(`is the water of a brew of the style ${style}, and its beverage on the second cell`, () => {
      expect(weighedAmount(style)).toBe('brew_quantity');
      expect(amountOnSecondCell(style)).toBe('brew_beverage_quantity');
    });
  }

  it('is the water of a brew whose method has no style, as an old one may', () => {
    expect(weighedAmount(undefined)).toBe('brew_quantity');
  });
});
