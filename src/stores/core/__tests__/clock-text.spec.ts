import { clockText } from '../clock-text';

describe('clockText', () => {
  const cases: [number, boolean, string][] = [
    [0, false, '0:00'],
    [42.9, false, '0:42'],
    [580, false, '9:40'],
    [3725, false, '62:05'],
    [3725, true, '1:02:05'],
    [3599, true, '59:59'],
    [-5, false, '0:00'],
    [Number.NaN, true, '0:00'],
  ];
  for (const [seconds, hours, text] of cases) {
    it(`shows ${seconds} s${hours ? ' with hours' : ''} as ${text}`, () => {
      expect(clockText(seconds, { hours })).toBe(text);
    });
  }
});
