import {
  matchable,
  MatchPlace,
  matchPlace,
  MatchQuality,
  nameMatches,
  sameSpelling,
  searchKey,
} from '../name-match';

/** nameMatches as it was before it gave the place of a match. */
function earlierNameMatches(name: string, query: string): boolean {
  const foldings = (text: string) => {
    const lower = text.toLowerCase();
    const spelled = lower
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss');
    return [...new Set([lower, spelled])].map((variant) =>
      variant.normalize('NFD').replace(/\p{Diacritic}/gu, ''),
    );
  };
  const startsAWord = (folded: string, wanted: string) => {
    let at = folded.indexOf(wanted);
    while (at >= 0) {
      if (at === 0 || /[\s\-(]/.test(folded[at - 1])) {
        return true;
      }
      at = folded.indexOf(wanted, at + 1);
    }
    return false;
  };
  const wanted = foldings(query.trim())[0];
  return (
    wanted === '' ||
    foldings(name).some((variant) => startsAWord(variant, wanted))
  );
}

function place(text: string, query: string): MatchPlace | undefined {
  return matchPlace(matchable(text), searchKey(query));
}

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
      // A final sigma folds as part of the word, as it always did.
      ['ΟΔΟΣ', 'οδος', true],
      ['ΟΔΟΣ', 'οδοσ', false],
    ];
    for (const [name, query, expected] of cases) {
      it(`is ${expected} for "${query}" in "${name}"`, () => {
        expect(nameMatches(name, query)).toBe(expected);
      });
    }

    it('should find what it found before, for any name and query', () => {
      const pieces = [
        'Mahl',
        'kö',
        'nig',
        'Ä',
        'ä',
        'ae',
        'ß',
        'ss',
        'É',
        'é',
        'İ',
        'i',
        'ΟΔΟΣ',
        'ος',
        ' ',
        '-',
        '(',
        '🫘',
        'x',
        'Ñ',
        'n',
      ];
      let seed = 7;
      const random = () => {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
      };
      const text = (length: number) =>
        Array.from(
          { length },
          () => pieces[Math.floor(random() * pieces.length)],
        ).join('');
      for (let i = 0; i < 2000; i++) {
        const name = text(1 + Math.floor(random() * 6));
        const query =
          random() < 0.5
            ? name.slice(Math.floor(random() * name.length))
            : text(1 + Math.floor(random() * 2));
        expect(nameMatches(name, query))
          .withContext(`"${query}" in "${name}"`)
          .toBe(earlierNameMatches(name, query));
      }
    });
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
      // An accent written after its letter belongs to the match.
      ['Café Ole', 'cafe', { quality: MatchQuality.Start, start: 0, end: 5 }],
      // Characters outside the basic plane keep their place.
      [
        '🫘 Kenia',
        'ken',
        { quality: MatchQuality.WordStart, start: 3, end: 6 },
      ],
      ['ΟΔΟΣ', 'οδος', { quality: MatchQuality.Start, start: 0, end: 4 }],
      ['Kenia', 'eth', undefined],
      ['Kenia', ' ', undefined],
    ];
    for (const [text, query, expected] of cases) {
      it(`finds "${query}" in "${text}"`, () => {
        expect(place(text, query)).toEqual(expected);
      });
    }

    it('should prefer the start of a word to an earlier place inside one', () => {
      expect(place('Typica Typ', 'ica')?.quality).toBe(MatchQuality.Inside);
      expect(place('Bourbon Bour', 'our')).toEqual({
        quality: MatchQuality.Inside,
        start: 1,
        end: 4,
      });
      expect(place('xbour bour', 'bour')).toEqual({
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
