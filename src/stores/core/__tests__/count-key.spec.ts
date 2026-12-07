import { countKey } from '../count-key';

describe('countKey', () => {
  it('picks the form for one and for any other count', () => {
    expect(countKey('X', 1)).toEqual({ key: 'X_ONE', params: { count: 1 } });
    expect(countKey('X', 0)).toEqual({ key: 'X_OTHER', params: { count: 0 } });
  });
});
