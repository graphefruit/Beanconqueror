import { listText } from '../list-text';

describe('listText', () => {
  it('lists names with "and" before the last, in the app language', () => {
    expect(listText(['V60'], 'de')).toBe('V60');
    expect(listText(['V60', 'Chemex'], 'de')).toBe('V60 und Chemex');
    expect(listText(['V60', 'Chemex', 'Kalita'], 'en')).toBe(
      'V60, Chemex, and Kalita',
    );
    expect(listText(['V60', 'Chemex'], 'pt_BR')).toBe('V60 e Chemex');
  });

  it('lists with commas where the language is no valid tag', () => {
    expect(listText(['V60', 'Chemex'], '??')).toBe('V60, Chemex');
  });
});
