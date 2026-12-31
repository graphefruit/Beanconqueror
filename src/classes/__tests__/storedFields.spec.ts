import { storedTexts, storedYesNo } from '../storedFields';

describe('storedTexts', () => {
  it('keeps the texts of a list and reads all else as none', () => {
    const list = ['a', 5, null, 'b', { a: 1 }];

    expect(storedTexts(list)).toEqual(['a', 'b']);
    for (const value of [undefined, null, 'a', 5, { 0: 'a' }]) {
      expect(storedTexts(value)).toEqual([]);
    }
  });
});

describe('storedYesNo', () => {
  const cases: [string, unknown, boolean | undefined][] = [
    ['yes', true, true],
    ['no', false, false],
    ['1', 1, true],
    ['0', 0, false],
    ['a missing value', undefined, false],
    ['null', null, false],
    ['empty text', ' ', false],
    ['English texts', 'Yes', true],
    ['English texts for no', 'no', false],
    ['the German texts', 'ja', true],
    ['the German texts for no', 'Nein', false],
    ['a cross, as a column is ticked by hand', 'x', true],
    ['a large cross with spaces', ' X ', true],
    ['what Excel shows for yes', 'TRUE', true],
    ['what Excel shows for no', 'false', false],
    ['what a German Excel shows for yes', 'WAHR', true],
    ['what a German Excel shows for no, with spaces', ' FALSCH ', false],
    ['another number', 2, undefined],
    ['another text', 'maybe', undefined],
    ['a name of the object prototype', 'constructor', undefined],
    ['an object', {}, undefined],
  ];

  for (const [name, value, expected] of cases) {
    it(`reads ${name}`, () => {
      expect(storedYesNo(value)).toBe(expected);
    });
  }
});
