import { roundedNumber } from '../rounded-number';

describe('roundedNumber', () => {
  const cases: [number | string | null | undefined, number, number][] = [
    [18.249, 1, 18.2],
    [18.25, 1, 18.3],
    [-25.94, 1, -25.9],
    [0.126, 2, 0.13],
    [7, 1, 7],
    ['18.26', 1, 18.3],
    ['18.26 g', 1, 18.3],
    ['', 1, 0],
    [undefined, 1, 0],
    [null, 1, 0],
    [Number.NaN, 1, 0],
    [Infinity, 1, Infinity],
  ];
  for (const [value, digits, rounded] of cases) {
    const shown = typeof value === 'string' ? `"${value}"` : String(value);
    it(`makes ${rounded} of ${shown}, to ${digits} decimals`, () => {
      expect(roundedNumber(value, digits)).toBe(rounded);
    });
  }
});
