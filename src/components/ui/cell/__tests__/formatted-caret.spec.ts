import { formattedCaret } from '../formatted-caret';

describe('the caret in a time whose colons its form sets', () => {
  /** "2:4|5" is a text with the caret in it. */
  function after(typed: string, formatted: string): string {
    const caret = typed.indexOf('|');
    const at = formattedCaret(typed.replace('|', ''), caret, formatted);
    return `${formatted.slice(0, at)}|${formatted.slice(at)}`;
  }

  it('stays at the end, where most is typed', () => {
    expect(after('245|', '2:45')).toBe('2:45|');
    expect(after('2:45,|', '2:45,')).toBe('2:45,|');
    expect(after('|', '')).toBe('|');
  });

  it('stays between the same digits, wherever the colons go', () => {
    expect(after('2|:5', '25')).toBe('2|5');
    expect(after('|:45', '45')).toBe('|45');
    expect(after('23|5', '2:35')).toBe('2:3|5');
    // Behind the colon the next "delete" would only take that, and it would come back.
    expect(after('3|45', '3:45')).toBe('3|:45');
  });

  it('stays where it is in a text that is as it was typed', () => {
    expect(after('2:|45', '2:45')).toBe('2:|45');
    expect(after('2:45,|5', '2:45,5')).toBe('2:45,|5');
  });

  it('stays behind what was typed where that has pushed the last digit out', () => {
    expect(after('19|2:00:00', '19:20:00')).toBe('19|:20:00');
  });
});
