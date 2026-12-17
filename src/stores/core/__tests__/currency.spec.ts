import { currencySymbol } from '../currency';

describe('currencySymbol', () => {
  it('gives the symbol of a currency, its code where it has none', () => {
    expect(currencySymbol('EUR')).toBe('€');
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol('XYZ')).toBe('XYZ');
  });
});
