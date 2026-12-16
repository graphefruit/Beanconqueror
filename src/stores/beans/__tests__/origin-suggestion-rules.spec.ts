import de from '../../../assets/i18n/de.json';
import {
  ORIGIN_PROCESSING,
  ORIGIN_VARIETIES,
} from '../../../data/origin-base-list';
import { ISuggestionGroups as SuggestionGroups } from '../../../interfaces/suggestion/iSuggestion';
import {
  KnownContext,
  knownOriginValues,
  KnownValue,
  originPool,
  originSuggestions,
  ownOriginValues,
  OwnValue,
} from '../origin-suggestion-rules';

const GERMAN: Record<string, string> = de.BEAN_PROCESSING;
const context: KnownContext = {
  language: 'de',
  year: 2026,
  text: (key) => GERMAN[key.replace('BEAN_PROCESSING.', '')] ?? key,
};

const countries = knownOriginValues('country', context);
const varieties = knownOriginValues('variety', context);
const processing = knownOriginValues('processing', context);

/** The suggestions as they read: "Kenia 5×", "Gesha · Geisha". */
function read(groups: SuggestionGroups): { own: string[]; known: string[] } {
  const line = ({ value, alias, count }: SuggestionGroups['own'][number]) =>
    `${value}${alias ? ` · ${alias}` : ''}${count ? ` ${count}×` : ''}`;
  return { own: groups.own.map(line), known: groups.known.map(line) };
}

function suggest(
  ownValues: readonly OwnValue[],
  known: readonly KnownValue[],
  text: string,
  limit: number,
  list = false,
): SuggestionGroups {
  return originSuggestions(originPool(ownValues, known), text, limit, list);
}

function own(...values: [string, number][]): OwnValue[] {
  return values.map(([value, count]) => ({ value, count }));
}

describe('origin suggestion rules', () => {
  describe('the known values', () => {
    it('should hold 59 varieties and species and 16 processing methods', () => {
      expect(ORIGIN_VARIETIES.length).toBe(59);
      expect(new Set(ORIGIN_VARIETIES.map(({ value }) => value)).size).toBe(59);
      expect(ORIGIN_PROCESSING.length).toBe(16);
      for (const value of [
        'Arabica',
        'Robusta',
        'Liberica',
        'Excelsa',
        'SL14',
        'SL28',
        'SL34',
        'K7',
        'Centroamericano',
        'Starmaya',
        'Typica Mejorado',
        'Chiroso',
        'Sudan Rume',
        'Maracaturra',
        'Mibirizi',
        'Gesha',
        'Heirloom',
      ]) {
        expect(varieties.map((known) => known.value)).toContain(value);
      }
    });

    it('should name the countries in the app language, with the English name and the code', () => {
      expect(countries.find((known) => known.value === 'Kenia')).toEqual({
        value: 'Kenia',
        aliases: ['Kenya', 'KE'],
      });
      expect(
        knownOriginValues('country', { ...context, language: 'en' })[0],
      ).toEqual({ value: 'Ethiopia', aliases: ['Ethiopia', 'ET'] });
    });

    it('should take an app language that is no language tag', () => {
      expect(
        knownOriginValues('country', { ...context, language: 'zh_TW' }).length,
      ).toBe(countries.length);
    });

    it('should know no countries where the web view has no country names', () => {
      spyOn(Intl, 'DisplayNames').and.throwError('not supported');

      expect(
        knownOriginValues('country', { ...context, language: 'fr' }),
      ).toEqual([]);
    });

    it('should translate the processing methods', () => {
      expect(processing.slice(0, 3).map((known) => known.value)).toEqual([
        'gewaschen',
        'natural',
        'Honig',
      ]);
    });

    it('should count the harvests back from the current year', () => {
      expect(
        knownOriginValues('harvest_time', context).map((known) => known.value),
      ).toEqual(['2026', '2026/27', '2025/26', '2025', '2024/25', '2024']);
      expect(
        knownOriginValues('harvest_time', { ...context, year: 2100 })
          .slice(0, 2)
          .map((known) => known.value),
      ).toEqual(['2100', '2100/01']);
    });

    it('should know nothing for the other fields', () => {
      expect(knownOriginValues('region', context)).toEqual([]);
      expect(knownOriginValues('farm', context)).toEqual([]);
    });
  });

  describe('ownOriginValues', () => {
    it('should count the beans and green beans that hold each spelling, without blanks', () => {
      const beans = [
        { bean_information: [{ country: 'Kenia' }, { country: 'Ethiopia' }] },
        { bean_information: [{ country: 'Kenia' }, { country: 'Kenia' }] },
        { bean_information: [{ country: 'kenia' }, { country: '  ' }] },
      ];
      const greenBeans = [
        { bean_information: [{ country: 'Kenia, Ethiopia' }] },
        { bean_information: [{ country: 12 as unknown as string }] },
      ];

      expect(ownOriginValues([...beans, ...greenBeans], 'country')).toEqual([
        { value: 'Kenia', count: 3 },
        { value: 'Ethiopia', count: 2 },
        { value: 'kenia', count: 1 },
      ]);
    });
  });

  describe('originSuggestions', () => {
    const cases: {
      name: string;
      own: OwnValue[];
      known: readonly KnownValue[];
      text: string;
      expected: { own: string[]; known: string[] };
    }[] = [
      {
        name: 'ignores case and accents',
        own: own(['Catuaí', 2]),
        known: [],
        text: 'CATUAI',
        expected: { own: ['Catuaí 2×'], known: [] },
      },
      {
        name: 'finds Gesha by Geisha',
        own: [],
        known: varieties,
        text: 'geisha',
        expected: { own: [], known: ['Gesha · Geisha'] },
      },
      {
        name: 'finds Kenia by its English name',
        own: [],
        known: countries,
        text: 'Kenya',
        expected: { own: [], known: ['Kenia · Kenya'] },
      },
      {
        name: 'finds Kenia by its code',
        own: [],
        known: countries,
        text: 'KE',
        expected: { own: [], known: ['Kenia'] },
      },
      {
        name: 'finds gewaschen by washed',
        own: [],
        known: processing,
        text: 'washed',
        expected: {
          own: [],
          known: ['gewaschen · washed', 'halbgewaschen · semi-washed'],
        },
      },
      {
        name: 'finds gewaschen by lavado',
        own: [],
        known: processing,
        text: 'lavado',
        expected: { own: [], known: ['gewaschen · lavado'] },
      },
      {
        name: 'finds Mokka by Mocha',
        own: [],
        known: varieties,
        text: 'mocha',
        expected: { own: [], known: ['Mokka · Mocha'] },
      },
      {
        name: 'finds an own spelling by the aliases of its known value',
        own: own(['Kenia', 5]),
        known: countries,
        text: 'kenya',
        expected: { own: ['Kenia · Kenya 5×'], known: [] },
      },
      {
        name: 'puts the more used own spelling first and the known name after it',
        own: own(['Ethiopia', 1], ['Äthiopien', 4]),
        known: countries,
        text: 'eth',
        expected: {
          own: ['Äthiopien · Ethiopia 4×', 'Ethiopia 1×'],
          known: [],
        },
      },
      {
        name: 'finds an own spelling by its known name, and keeps that name',
        own: own(['Ethiopia', 1]),
        known: countries,
        text: 'äth',
        expected: { own: ['Ethiopia · Äthiopien 1×'], known: ['Äthiopien'] },
      },
      {
        name: 'suggests the known value after an own spelling of it',
        own: own(['Ethiopia', 1]),
        known: countries,
        text: 'ethiop',
        expected: { own: ['Ethiopia 1×'], known: ['Äthiopien · Ethiopia'] },
      },
      {
        name: 'puts a match at the start before one at a later word',
        own: [],
        known: varieties,
        text: 'bour',
        expected: {
          own: [],
          known: [
            'Bourbon',
            'Laurina · Bourbon Pointu',
            'Pink Bourbon',
            'Yellow Bourbon',
            'Red Bourbon',
          ],
        },
      },
      {
        name: 'matches inside a word from three characters on',
        own: own(['Arabica', 1]),
        known: [],
        text: 'abi',
        expected: { own: ['Arabica 1×'], known: [] },
      },
      {
        name: 'does not match inside a word with fewer characters',
        own: own(['Arabica', 1]),
        known: [],
        text: 'ab',
        expected: { own: [], known: [] },
      },
      {
        name: 'suggests nothing for an empty field',
        own: own(['Kenia', 5]),
        known: countries,
        text: '  ',
        expected: { own: [], known: [] },
      },
    ];
    for (const { name, own: ownValues, known, text, expected } of cases) {
      it(`${name}: "${text}"`, () => {
        expect(read(suggest(ownValues, known, text, 8))).toEqual(expected);
      });
    }

    it('should mark the matching part in the value as written', () => {
      const [suggestion] = suggest(own(['Äthiopien', 1]), [], 'thio', 8).own;

      expect(suggestion).toEqual({
        value: 'Äthiopien',
        text: 'Äthiopien',
        before: 'Ä',
        match: 'thio',
        after: 'pien',
        alias: '',
        count: 1,
      });
    });

    it('should leave the known value out that is an own spelling', () => {
      const suggestions = suggest(own(['kenia', 2]), countries, 'ken', 8);

      expect(read(suggestions)).toEqual({ own: ['kenia 2×'], known: [] });
    });

    it('should suggest for the part after the last comma of a list field', () => {
      const suggestions = suggest([], varieties, 'SL28; Typica,Ru', 8, true);

      expect(suggestions.known.map(({ value, text }) => [value, text])).toEqual(
        [
          ['Ruiru 11', 'SL28; Typica, Ruiru 11'],
          ['Sudan Rume', 'SL28; Typica, Sudan Rume'],
        ],
      );
      expect(suggest([], varieties, 'SL28, ', 8, true).known).toEqual([]);
      expect(suggest([], varieties, 'Ruiru 11, Ru', 8).known).toEqual([]);
    });

    describe('limits', () => {
      const many = (prefix: string, count: number): KnownValue[] =>
        Array.from({ length: count }, (_, i) => ({
          value: `${prefix} ${i}`,
          aliases: [],
        }));
      const counted = (count: number): OwnValue[] =>
        many('Own', count).map(({ value }, i) => ({ value, count: 100 - i }));
      const table: [number, number, number, number, number][] = [
        // own, known, limit → own shown, known shown
        [10, 10, 8, 4, 4],
        [2, 10, 8, 2, 6],
        [10, 1, 8, 7, 1],
        [10, 0, 8, 8, 0],
        [0, 10, 8, 0, 8],
        [10, 10, 4, 2, 2],
        [1, 10, 4, 1, 3],
      ];
      for (const [ownCount, knownCount, limit, ownShown, knownShown] of table) {
        it(`should show ${ownShown} own and ${knownShown} known of ${ownCount} and ${knownCount} at ${limit}`, () => {
          const known = many('Known', knownCount).map((entry) => ({
            ...entry,
            aliases: ['own'],
          }));
          const suggestions = suggest(counted(ownCount), known, 'own', limit);

          expect([suggestions.own.length, suggestions.known.length]).toEqual([
            ownShown,
            knownShown,
          ]);
        });
      }

      it('should keep the order of the known list among equal matches', () => {
        expect(
          suggest([], varieties, 'sl', 8).known.map(({ value }) => value),
        ).toEqual(['SL28', 'SL34', 'SL14']);
      });
    });

    it('should answer a key quickly for 200 own values', () => {
      const ownValues = Array.from({ length: 200 }, (_, i) => ({
        value:
          i < countries.length ? countries[i].aliases[0] : `Örtliche Lage ${i}`,
        count: (i % 7) + 1,
      }));
      const pool = originPool(ownValues, countries);
      const keys = ['k', 'ke', 'ken', 'keny', 'kenya', 'e', 'et', 'eth'];
      const started = performance.now();
      for (let round = 0; round < 10; round++) {
        for (const key of keys) {
          originSuggestions(pool, key, 8);
        }
      }
      // About 0.1 ms a key on a Mac; the budget leaves room for slow runners.
      expect((performance.now() - started) / 80).toBeLessThan(5);
    });

    it('should change none of the values it gets', () => {
      const ownValues = Object.freeze(
        own(['Kenia', 5]).map((entry) => Object.freeze(entry)),
      );
      const known = Object.freeze(
        countries.map((entry) =>
          Object.freeze({
            ...entry,
            aliases: Object.freeze([...entry.aliases]),
          }),
        ),
      );

      expect(() => suggest(ownValues, known, 'ke', 8)).not.toThrow();
      expect(ownValues).toEqual(own(['Kenia', 5]));
    });
  });
});
