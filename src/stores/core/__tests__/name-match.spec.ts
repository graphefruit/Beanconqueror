import {
  MatchPlace,
  matchPlace,
  MatchQuality,
  nameMatches,
  sameSpelling,
} from '../name-match';

describe('name match', () => {
  describe('nameMatches', () => {
    const cases: [string, string, boolean][] = [
      ['Mahlkönig EK43', 'mahlkoenig', true],
      ['Mahlkönig EK43', 'MAHLKONIG', true],
      ['Mahlkönig EK43', 'ek4', true],
      ['Comandante (C40)', 'c40', true],
      ['Hario-V60', 'v60', true],
      ['Mahlkönig EK43', 'könig', false],
      ['Anything', '  ', true],
      ['Straße', 'strasse', true],
    ];
    for (const [name, query, expected] of cases) {
      it(`is ${expected} for "${query}" in "${name}"`, () => {
        expect(nameMatches(name, query)).toBe(expected);
      });
    }
  });

  describe('matchPlace', () => {
    const cases: [string, string, MatchPlace | undefined][] = [
      ['Kenia', 'ke', { quality: MatchQuality.Start, start: 0, end: 2 }],
      [
        'Pink Bourbon',
        'BOUR',
        { quality: MatchQuality.WordStart, start: 5, end: 9 },
      ],
      ['Arabica', 'bic', { quality: MatchQuality.Inside, start: 3, end: 6 }],
      // The spelled-out "ae" marks the "Ä" it stands for.
      ['Äthiopien', 'aeth', { quality: MatchQuality.Start, start: 0, end: 3 }],
      ['Catuaí', 'uai', { quality: MatchQuality.Inside, start: 3, end: 6 }],
      // Characters outside the basic plane keep their place.
      [
        '🫘 Kenia',
        'ken',
        { quality: MatchQuality.WordStart, start: 3, end: 6 },
      ],
      ['Kenia', 'eth', undefined],
      ['Kenia', ' ', undefined],
    ];
    for (const [text, query, expected] of cases) {
      it(`finds "${query}" in "${text}"`, () => {
        expect(matchPlace(text, query)).toEqual(expected);
      });
    }

    it('should prefer the start of a word to an earlier place inside one', () => {
      expect(matchPlace('Typica Typ', 'ica')?.quality).toBe(
        MatchQuality.Inside,
      );
      expect(matchPlace('Bourbon Bour', 'our')).toEqual({
        quality: MatchQuality.Inside,
        start: 1,
        end: 4,
      });
      expect(matchPlace('xbour bour', 'bour')).toEqual({
        quality: MatchQuality.WordStart,
        start: 6,
        end: 10,
      });
    });
  });

  describe('sameSpelling', () => {
    it('should ignore case, accents and spaces around', () => {
      expect(sameSpelling(' Catuai', 'CATUAÍ ')).toBeTrue();
      expect(sameSpelling('Kenia', 'Kenya')).toBeFalse();
    });
  });
});
