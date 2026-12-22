import {
  leftRoastTime,
  parseRoastTime,
  roastTimeChecks,
  roastTimeText,
  RoastTimeTexts,
  typedRoastTime,
} from '../roast-time-rules';

describe('roast time rules', () => {
  describe('typedRoastTime', () => {
    const cases: [string, boolean, string, boolean][] = [
      ['8', false, '8', false],
      ['94', false, '94', false],
      ['940', false, '9:40', true],
      ['1030', false, '10:30', true],
      ['1200', false, '12:00', true],
      // A fifth digit is not taken.
      ['10305', true, '10:30', true],
      // Deleting the last digit of an app-set colon starts over from the digits.
      ['10:3', true, '1:03', true],
      ['1:0', true, '10', false],
      // A colon typed by hand stays as typed.
      ['12:5', false, '12:5', false],
      // Pasted h:mm:ss stays, also into a field whose colon the app set.
      ['1:02:03', true, '1:02:03', false],
      ['9:', false, '9:', false],
      ['9a4', false, '94', false],
      ['', false, '', false],
    ];
    for (const [typed, auto, text, autoColon] of cases) {
      it(`makes "${typed}"${auto ? ' after an app colon' : ''} "${text}"`, () => {
        expect(typedRoastTime(typed, auto)).toEqual({ text, autoColon });
      });
    }
  });

  describe('parseRoastTime and roastTimeText', () => {
    const cases: [string, number | null][] = [
      ['', null],
      ['  ', null],
      ['8', 480],
      ['12', 720],
      ['940', 580],
      ['1030', 630],
      ['12:5', 725],
      ['9:', 540],
      ['0:75', 75],
      // Pasted from a roast log as h:mm:ss.
      ['0:10:30', 630],
      ['1:02:03', 3723],
    ];
    for (const [text, seconds] of cases) {
      it(`reads "${text}" as ${seconds} seconds`, () => {
        expect(parseRoastTime(text)).toBe(seconds);
      });
    }

    it('shows seconds as m:ss and no time as empty', () => {
      expect(roastTimeText(580)).toBe('9:40');
      expect(roastTimeText(3725)).toBe('62:05');
      expect(roastTimeText(65.4)).toBe('1:05');
      expect(roastTimeText(0)).toBe('');
      expect(roastTimeText(null)).toBe('');
      expect(roastTimeText(-3)).toBe('');
    });
  });

  it('shows a time as m:ss once its field is left, unless its seconds are to be checked', () => {
    expect(leftRoastTime('8')).toBe('8:00');
    expect(leftRoastTime('12:5')).toBe('12:05');
    expect(leftRoastTime('9:75')).toBe('9:75');
    expect(leftRoastTime('1:75:00')).toBe('1:75:00');
    expect(leftRoastTime('0:10:30')).toBe('10:30');
    expect(leftRoastTime('')).toBe('');
  });

  describe('roastTimeChecks', () => {
    const times = (
      roast_length: string,
      first_crack_minute: string,
      second_crack_minute = '',
    ): RoastTimeTexts => ({
      roast_length,
      first_crack_minute,
      second_crack_minute,
    });
    const cases: [string, RoastTimeTexts, object][] = [
      ['times in order', times('9:40', '7:55', '9:00'), {}],
      ['empty times', times('', '', ''), {}],
      [
        'seconds over 59 at each field, before the order',
        times('9:75', '9:80', '1:00'),
        {
          roast_length: 'ROAST_CHECK_SECONDS',
          first_crack_minute: 'ROAST_CHECK_SECONDS',
        },
      ],
      [
        'minutes over 59 in h:mm:ss',
        times('1:75:00', '', ''),
        { roast_length: 'ROAST_CHECK_MINUTES' },
      ],
      [
        'a first crack after the second',
        times('12:00', '9:00', '8:00'),
        { second_crack_minute: 'ROAST_CHECK_ORDER' },
      ],
      [
        'a crack after the end',
        times('8:00', '9:00'),
        { roast_length: 'ROAST_CHECK_ORDER' },
      ],
      [
        'a second crack after the end',
        times('9:00', '7:00', '9:30'),
        { roast_length: 'ROAST_CHECK_ORDER' },
      ],
      [
        'a roast over 30 minutes, which then also says nothing on the order',
        times('31:00', '32:00'),
        {
          roast_length: 'ROAST_CHECK_LONG',
          first_crack_minute: 'ROAST_CHECK_LONG',
        },
      ],
    ];
    for (const [name, texts, checks] of cases) {
      it(`checks ${name}`, () => {
        expect(roastTimeChecks(texts)).toEqual(checks);
      });
    }
  });
});
