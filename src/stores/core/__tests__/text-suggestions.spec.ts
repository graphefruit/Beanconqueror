import { matchSuggestions, splitAtMatch } from '../text-suggestions';

describe('matchSuggestions', () => {
  it('should keep the values containing the query, whatever the case, in their order', () => {
    expect(
      matchSuggestions(['Rösterei Süd', 'Bonanza', 'Rösterei Nord'], 'rÖs', 8),
    ).toEqual(['Rösterei Süd', 'Rösterei Nord']);
  });

  it('should return no more values than asked for', () => {
    const pool = Array.from({ length: 20 }, (_, i) => `Roaster ${i}`);

    expect(matchSuggestions(pool, 'roaster', 8)).toEqual(pool.slice(0, 8));
    expect(matchSuggestions(pool, 'roaster', 3)).toEqual(pool.slice(0, 3));
  });

  it('should suggest nothing for an empty query', () => {
    expect(matchSuggestions(['Kenya'], '', 8)).toEqual([]);
  });
});

describe('splitAtMatch', () => {
  it('should split a suggestion around the first match, whatever the case', () => {
    expect(splitAtMatch('Rösterei Nord', 'NORD')).toEqual({
      before: 'Rösterei ',
      match: 'Nord',
      after: '',
    });
  });

  it('should mark nothing without a match', () => {
    expect(splitAtMatch('Kenya', 'eth')).toEqual({
      before: 'Kenya',
      match: '',
      after: '',
    });
  });

  it('should mark nothing where lower case changes the length of the text', () => {
    expect(splitAtMatch('İzmir', 'zm').match).toBe('');
  });
});
