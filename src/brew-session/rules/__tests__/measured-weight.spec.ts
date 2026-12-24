import { weighedAmount } from '../measured-weight';

describe('measured weight', () => {
  it('is the beverage of an espresso and the water of every other brew', () => {
    expect(weighedAmount({ espresso: true })).toBe('brew_beverage_quantity');
    expect(weighedAmount({ espresso: false })).toBe('brew_quantity');
  });
});
