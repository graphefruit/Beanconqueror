import {
  matchSuggestions,
  splitAtMatch,
  suggestedTexts,
} from '../text-suggestions';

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

describe('what a field suggests of the texts from before', () => {
  const texts = ['Turbo shot', 'Flat 9 bar', 'Turbo bloom', 'Slayer'];
  const own = (typed: string, limit = 8) =>
    suggestedTexts(texts, typed, limit).own;

  it('is the first of them while nothing is typed', () => {
    expect(own('', 2).map(({ text }) => text)).toEqual([
      'Turbo shot',
      'Flat 9 bar',
    ]);
    expect(own('  ').length).toBe(4);
  });

  it('is each that holds what is typed, with the place where it does', () => {
    expect(own('TURBO').map(({ text }) => text)).toEqual([
      'Turbo shot',
      'Turbo bloom',
    ]);
    expect(own('9 b')[0]).toEqual({
      value: 'Flat 9 bar',
      text: 'Flat 9 bar',
      before: 'Flat ',
      match: '9 b',
      after: 'ar',
      alias: '',
      count: 0,
    });
  });

  it('drops a space before the text, and keeps one behind it', () => {
    expect(own(' turbo').length).toBe(2);
    expect(own('slayer ')).toEqual([]);
  });

  it('is nothing that only the app knows', () => {
    expect(suggestedTexts(texts, '', 8).known).toEqual([]);
  });
});
