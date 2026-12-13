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
  it('keeps a text and reads a number older data stored as text', () => {
    expect(textField({ name: ' Kenia ' }, 'name')).toBe(' Kenia ');
    expect(textField({ name: 7 }, 'name')).toBe('7');
    expect(textField({ name: 2.5 }, 'name')).toBe('2.5');
  });

  it('reads a missing, null or broken text as empty', () => {
    for (const value of [undefined, null, NaN, true, {}, []]) {
      expect(textField({ name: value }, 'name'))
        .withContext(JSON.stringify(value) ?? 'undefined')
        .toBe('');
    }
    expect(textField({}, 'name')).toBe('');
  });
});
