import { weighedAmount } from '../measured-weight';

describe('measured weight', () => {
  it('is the beverage of an espresso and the water of every other brew', () => {
    expect(weighedAmount({ espresso: true })).toBe('beverage');
    expect(weighedAmount({ espresso: false })).toBe('water');
  });
});
