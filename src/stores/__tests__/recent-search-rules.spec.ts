import {
  RECENT_SEARCHES,
  recentSearchesOf,
  rememberSearch,
} from '../recent-search-rules';

describe('recent-search-rules', () => {
  describe('rememberSearch', () => {
    it('puts the newest term first and keeps a few', () => {
      let recent: readonly string[] = [];
      for (const term of ['kenia', 'natural', 'the barn', 'huila']) {
        recent = rememberSearch(recent, term);
      }
      expect(RECENT_SEARCHES).toBe(3);
      expect(recent).toEqual(['huila', 'the barn', 'natural']);
    });

    it('keeps a term once, in the spelling used last', () => {
      expect(rememberSearch(['kenia', 'natural'], ' Natural  ')).toEqual([
        'Natural',
        'kenia',
      ]);
      expect(rememberSearch(['the barn'], 'THE   barn')).toEqual(['THE barn']);
    });

    it('keeps nothing for an empty or one-letter search', () => {
      const recent = ['kenia'];
      expect(rememberSearch(recent, '')).toBe(recent);
      expect(rememberSearch(recent, '   ')).toBe(recent);
      expect(rememberSearch(recent, 'k')).toBe(recent);
    });
  });

  describe('recentSearchesOf', () => {
    it('reads the stored terms and drops what is no term', () => {
      expect(recentSearchesOf('["kenia","natural"]')).toEqual([
        'kenia',
        'natural',
      ]);
      expect(recentSearchesOf('["a","b","c","d"]')).toEqual(['a', 'b', 'c']);
      expect(recentSearchesOf('["kenia",3,null,""]')).toEqual(['kenia']);
    });

    it('starts empty without stored terms or with damaged ones', () => {
      expect(recentSearchesOf(null)).toEqual([]);
      expect(recentSearchesOf('')).toEqual([]);
      expect(recentSearchesOf('{oops')).toEqual([]);
      expect(recentSearchesOf('{"kenia":1}')).toEqual([]);
    });
  });
});
