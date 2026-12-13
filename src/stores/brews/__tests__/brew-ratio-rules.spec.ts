import { brewRatio } from '../brew-ratio-rules';

describe('brewRatio', () => {
  it('is the water per gram of ground coffee', () => {
    expect(brewRatio('18', '300')).toBeCloseTo(16.667, 3);
    expect(brewRatio('15', '240')).toBe(16);
  });

  it('reads a decimal comma and a point', () => {
    expect(brewRatio('16,5', '264')).toBe(16);
    expect(brewRatio('16.5', '264')).toBe(16);
  });

  it('gives nothing while either weight is missing, zero or no number', () => {
    expect(brewRatio('', '300')).toBeUndefined();
    expect(brewRatio('18', '')).toBeUndefined();
    expect(brewRatio('0', '300')).toBeUndefined();
    expect(brewRatio('abc', '300')).toBeUndefined();
    expect(brewRatio('-18', '300')).toBeUndefined();
  });
});
