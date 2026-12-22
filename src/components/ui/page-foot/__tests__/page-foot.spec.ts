import { footFlows } from '../page-foot';

describe('footFlows', () => {
  // [screen height, text size, foot height, flowing now, by text, flows]
  const cases: [number, number, number, boolean, boolean, boolean][] = [
    [844, 16, 200, false, true, false],
    [844, 32, 200, false, true, true],
    [844, 31.99, 200, false, true, true],
    [844, 32, 200, false, false, false],
    // 320 pt at 130 % keeps a foot that fits.
    [502, 20.797, 160, false, true, false],
    [502, 16, 210, false, true, true],
    [844, 20.8, 300, false, true, false],
    [844, 20.8, 340, false, false, true],
    [844, 20.8, 320, true, true, true],
    [844, 20.8, 280, true, true, false],
  ];
  for (const [height, fontSize, foot, flowing, byText, flows] of cases) {
    it(`is ${flows} at ${height} high, ${fontSize} px, a foot of ${foot}${flowing ? ' in the flow' : ''}${byText ? '' : ', not by text'}`, () => {
      expect(footFlows(height, fontSize, foot, flowing, byText)).toBe(flows);
    });
  }
});
