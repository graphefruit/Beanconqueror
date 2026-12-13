import { numberField, textField } from '../stored-entry-fields';

describe('numberField', () => {
  it('keeps a number', () => {
    expect(numberField({ grind_weight: 16.5 }, 'grind_weight')).toBe(16.5);
    expect(numberField({ grind_weight: -2 }, 'grind_weight')).toBe(-2);
  });

  it('reads a number stored as text, with a decimal point or comma', () => {
    expect(numberField({ grind_weight: '16' }, 'grind_weight')).toBe(16);
    expect(numberField({ grind_weight: ' 15.5 ' }, 'grind_weight')).toBe(15.5);
    expect(numberField({ grind_weight: '15,5' }, 'grind_weight')).toBe(15.5);
  });

  it('counts a missing, empty or broken value as 0', () => {
    for (const value of [
      undefined,
      null,
      '',
      '  ',
      'abc',
      '1.234,5',
      NaN,
      Infinity,
      true,
      {},
      [],
    ]) {
      expect(numberField({ grind_weight: value }, 'grind_weight'))
        .withContext(JSON.stringify(value) ?? 'undefined')
        .toBe(0);
    }
    expect(numberField({}, 'grind_weight')).toBe(0);
  });
});

describe('textField', () => {
  it('keeps text and reads a number as its text', () => {
    expect(textField({ grind_size: '2.5' }, 'grind_size')).toBe('2.5');
    expect(textField({ grind_size: 15 }, 'grind_size')).toBe('15');
  });

  it('reads a missing field, null or another value as empty', () => {
    expect(textField({}, 'note')).toBe('');
    expect(textField({ note: null }, 'note')).toBe('');
    expect(textField({ note: { text: 'x' } }, 'note')).toBe('');
    expect(textField({ grind_size: NaN }, 'grind_size')).toBe('');
  });
});
