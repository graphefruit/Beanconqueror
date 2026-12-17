import { brewRatio } from '../brew-ratio-rules';

describe('brewRatio', () => {
  it('is the water per gram of ground coffee', () => {
    expect(brewRatio('18', '300', 'en')).toBeCloseTo(16.667, 3);
    expect(brewRatio('15', '240', 'en')).toBe(16);
  });

  it('reads a decimal comma and a point', () => {
    expect(brewRatio('16,5', '264', 'en')).toBe(16);
    expect(brewRatio('16.5', '264', 'en')).toBe(16);
  });

  it('reads the grouping of the app language', () => {
    expect(brewRatio('15', '1.200', 'de')).toBe(80);
    expect(brewRatio('15', '1,200', 'en')).toBe(80);
  });

  it('gives nothing while either weight is missing, zero or no number', () => {
    expect(brewRatio('', '300', 'en')).toBeUndefined();
    expect(brewRatio('18', '', 'en')).toBeUndefined();
    expect(brewRatio('0', '300', 'en')).toBeUndefined();
    expect(brewRatio('abc', '300', 'en')).toBeUndefined();
    expect(brewRatio('-18', '300', 'en')).toBeUndefined();
  });
});
