import { largeText } from '../cell-grid-layout';

describe('largeText', () => {
  // [screen width, text size, stacks]
  const cases: [number, number, boolean][] = [
    [320, 16, false],
    [320, 20.8, true],
    [390, 20.8, false],
    [390, 32, true],
    // 200 % measures a hair below 32 px.
    [390, 31.99, true],
    [1180, 32, true],
    [1180, 24, false],
  ];
  for (const [screen, fontSize, stacks] of cases) {
    it(`is ${stacks} at ${screen} pt and ${fontSize} px`, () => {
      expect(largeText(screen, fontSize)).toBe(stacks);
    });
  }
});
