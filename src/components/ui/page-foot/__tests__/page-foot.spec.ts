import { footFlows } from '../page-foot';

describe('footFlows', () => {
  // [screen width, text size, foot height, screen height, flowing now, flows]
  const cases: [number, number, number, number, boolean, boolean][] = [
    [390, 16, 200, 844, false, false],
    [390, 32, 200, 844, false, true],
    [390, 31.99, 200, 844, false, true],
    [320, 20.797, 200, 568, false, true],
    [390, 20.8, 300, 844, false, false],
    [390, 20.8, 340, 844, false, true],
    [390, 20.8, 320, 844, true, true],
    [390, 20.8, 280, 844, true, false],
    [1180, 24, 300, 820, false, false],
  ];
  for (const [width, fontSize, foot, height, flowing, flows] of cases) {
    it(`is ${flows} at ${width}x${height}, ${fontSize} px, a foot of ${foot}${flowing ? ' in the flow' : ''}`, () => {
      expect(footFlows(width, height, fontSize, foot, flowing)).toBe(flows);
    });
  }
});
