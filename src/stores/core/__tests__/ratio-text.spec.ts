import { ratioShown } from '../ratio-text';

/** The space that keeps the ratio in one line. */
const _ = '\u00a0';

describe('ratioShown', () => {
  it('writes two decimals below 1 : 10 and one from there', () => {
    expect(ratioShown(18, 37.2, 'de')).toBe(`1${_}:${_}2,07`);
    expect(ratioShown(18, 37.2, 'en')).toBe(`1${_}:${_}2.07`);
    expect(ratioShown(15, 250, 'en')).toBe(`1${_}:${_}16.7`);
  });

  it('takes the decimals that a view asks for, rounded only once', () => {
    const oneDecimal = { max: 1, min: 1 };
    expect(ratioShown(18, 36, 'de', oneDecimal)).toBe(`1${_}:${_}2,0`);
    expect(ratioShown(18, 36, 'de', { max: 1 })).toBe(`1${_}:${_}2`);
    expect(ratioShown(15, 250, 'de', { max: 1 })).toBe(`1${_}:${_}16,7`);
    expect(ratioShown(1, 1500, 'de', { max: 1 })).toBe(`1${_}:${_}1500`);
    expect(ratioShown(100, 184.6, 'en', oneDecimal))
      .withContext('1.846 is 1.85 with two decimals, but not 1.9 with one')
      .toBe(`1${_}:${_}1.8`);
  });

  it('needs a dose and a quantity', () => {
    for (const [dose, quantity] of [
      [0, 36],
      [18, 0],
      [18, -120],
      [undefined, 36],
      [18, NaN],
    ]) {
      expect(ratioShown(dose, quantity, 'de')).toBeUndefined();
      expect(ratioShown(dose, quantity, 'de', { max: 1 })).toBeUndefined();
    }
  });
});
