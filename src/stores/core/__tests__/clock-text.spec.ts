import { clockText, typedClock } from '../clock-text';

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

describe('typedClock', () => {
  /** Typed, whether the colons in it are those of the app, and what the field holds then. */
  const cases: [string, boolean, string, boolean][] = [
    ['', false, '', false],
    ['45', false, '45', false],
    ['245', false, '2:45', true],
    ['1230', false, '12:30', true],
    ['10203', false, '1:02:03', true],
    ['120000', false, '12:00:00', true],
    // One digit more than it takes.
    ['1200000', false, '12:00:00', true],
    ['12:000', true, '1:20:00', true],
    ['1:02:0', true, '10:20', true],
    ['1:0', true, '10', false],
    ['2a4 5', false, '2:45', true],
    // Typed by hand or pasted.
    ['2:', false, '2:', false],
    ['1:2:3', false, '1:2:3', false],
    ['1:02:03:04', true, '1:02:03:04', false],
  ];
  for (const [typed, auto, text, autoColon] of cases) {
    it(`makes "${typed}"${auto ? ' after colons of the app' : ''} "${text}"`, () => {
      expect(typedClock(typed, auto, 6)).toEqual({ text, autoColon });
    });
  }

  it('leaves alone what has more parts than its digits give', () => {
    expect(typedClock('10305', false, 4)).toEqual({
      text: '10:30',
      autoColon: true,
    });
    expect(typedClock('1:02:03', true, 4)).toEqual({
      text: '1:02:03',
      autoColon: false,
    });
  });
});
