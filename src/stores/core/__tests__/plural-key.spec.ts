import { pluralKey } from '../plural-key';

describe('pluralKey', () => {
  for (const [language, count, key] of [
    ['en', 0, 'X_OTHER'],
    ['en', 1, 'X_ONE'],
    ['en', 2, 'X_OTHER'],
    ['de', 1, 'X_ONE'],
    ['de', 5, 'X_OTHER'],
    ['pl', 1, 'X_ONE'],
    ['pl', 2, 'X_FEW'],
    ['pl', 5, 'X_MANY'],
    ['pl', 22, 'X_FEW'],
    ['pl', 25, 'X_MANY'],
    ['ru', 1, 'X_ONE'],
    ['ru', 2, 'X_FEW'],
    ['ru', 5, 'X_MANY'],
    ['ru', 21, 'X_ONE'],
    // Arabic zero is said with the plural text: no group has a text of its own for it.
    ['ar', 0, 'X_OTHER'],
    ['ar', 1, 'X_ONE'],
    ['ar', 2, 'X_TWO'],
    ['ar', 3, 'X_FEW'],
    ['ar', 11, 'X_MANY'],
    ['ar', 100, 'X_OTHER'],
    // French counts 0 as one, so a text for none is chosen before.
    ['fr', 0, 'X_ONE'],
    ['zh_TW', 5, 'X_OTHER'],
    ['', 1, 'X_ONE'],
    ['not a language', 2, 'X_OTHER'],
  ] as const) {
    it(`chooses ${key} for ${count} in "${language}"`, () => {
      expect(pluralKey('X', count, language)).toBe(key);
    });
  }

  it('keeps the area of the key', () => {
    expect(pluralKey('PROFILE_HUB.HITS', 3, 'cs')).toBe('PROFILE_HUB.HITS_FEW');
  });
});
