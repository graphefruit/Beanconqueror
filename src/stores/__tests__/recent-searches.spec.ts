import { RecentSearches } from '../recent-searches';

const KEY = 'RECENT_SEARCH_mill';

describe('RecentSearches', () => {
  beforeEach(() => localStorage.setItem(KEY, '["kenia","natural"]'));
  afterEach(() => localStorage.removeItem(KEY));

  it('reads the terms kept for its list on this device', () => {
    expect(new RecentSearches('mill').terms()).toEqual(['kenia', 'natural']);
    expect(new RecentSearches('preparation').terms()).toEqual([]);
  });

  it('keeps a term searched first, and nothing for a letter', () => {
    const recent = new RecentSearches('mill');
    recent.remember(' Huila ');
    recent.remember('h');
    expect(recent.terms()).toEqual(['Huila', 'kenia', 'natural']);
    expect(localStorage.getItem(KEY)).toBe('["Huila","kenia","natural"]');
  });

  it('clears the terms from the device', () => {
    const recent = new RecentSearches('mill');
    recent.clear();
    expect(recent.terms()).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps the terms for the visit only where the device cannot store them', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    const recent = new RecentSearches('mill');
    expect(recent.terms()).toEqual([]);
    expect(() => recent.remember('kenia')).not.toThrow();
    expect(recent.terms()).toEqual(['kenia']);
  });
});
