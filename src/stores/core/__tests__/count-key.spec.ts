import { countKey } from '../count-key';

describe('countKey', () => {
  it('picks the plural form of the language', () => {
    expect(countKey('X', 1, 'en')).toEqual({
      key: 'X_ONE',
      params: { count: 1 },
    });
    expect(countKey('X', 0, 'en')).toEqual({
      key: 'X_OTHER',
      params: { count: 0 },
    });
    expect(countKey('X', 3, 'cs')).toEqual({
      key: 'X_FEW',
      params: { count: 3 },
    });
  });
});
