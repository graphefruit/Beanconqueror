import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../enums/brews/brewSortOrder';
import { IBrewPageFilter } from '../../../interfaces/brew/iBrewPageFilter';
import { foldSearchText } from '../../../services/beanSortFilterHelper/fold-search-text';
import { jsonCopy } from '../../core/read-only';
import {
  BREW_FIELD_DEFAULTS,
  BrewListRow,
  brewReferences,
  BrewReferences,
  bySegment,
  filterAndSort,
  filterPressureProfiles,
  filterRatingMax,
  hasPreparationTools,
  isFilterActive,
  isSortActive,
  matchesFilter,
  narrowRows,
  rowsOf,
  search,
  segmentOf,
  toListRows,
} from '../brew-list-rules';

function stored(
  uuid: string,
  fields: { at?: number } & Record<string, unknown> = {},
) {
  return {
    bean: 'bean',
    mill: 'mill',
    method_of_preparation: 'prep',
    ...fields,
    config: { uuid, unix_timestamp: fields.at ?? 0 },
  };
}

function row(uuid: string, fields: Record<string, unknown> = {}): BrewListRow {
  return toListRows([stored(uuid, fields)])[0];
}

const references: BrewReferences = brewReferences(
  [
    {
      config: { uuid: 'bean' },
      name: 'Kenia',
      roaster: 'Nordbahn',
      finished: false,
      bean_information: [{ country: 'Kenya', farm: 'Gatomboya' }, null],
    },
    { config: { uuid: 'other' }, name: 'abc', roaster: '', finished: false },
    { config: { uuid: 'done' }, name: 'Done', finished: true },
  ],
  [
    { config: { uuid: 'mill' }, name: 'Comandante', finished: false },
    { config: { uuid: 'mill2' }, name: 'aergrind', finished: false },
  ],
  [
    { config: { uuid: 'prep' }, name: 'V60', finished: false },
    { config: { uuid: 'prep2' }, name: 'Aeropress', finished: false },
  ],
);

const uuids = (rows: readonly BrewListRow[]) => rows.map((entry) => entry.uuid);

function noFilter(): IBrewPageFilter {
  return new Settings().GET_BREW_FILTER();
}

describe('toListRows', () => {
  it('has the field defaults of a new brew', () => {
    const brew = new Brew() as unknown as Record<string, unknown>;

    for (const [key, value] of Object.entries(BREW_FIELD_DEFAULTS)) {
      expect(jsonCopy(brew[key])).withContext(key).toEqual(value);
    }
  });

  it('gives an entry without fields the defaults', () => {
    const [row] = toListRows([{}]);

    expect(row.uuid).toBe('');
    expect(row.at).toBe(0);
    expect(row.bean).toBe('');
    expect(row.rating).toBe(0);
    expect(row.best_brew).toBeFalse();
    expect(row.method_of_preparation_tools).toEqual([]);
  });

  it('takes what the list needs, with the defaults of a new brew', () => {
    const [first] = toListRows([
      { config: { uuid: 'a', unix_timestamp: 5 }, note: 'Fruity NOTE' },
    ]);
    const defaults = new Brew();

    expect(first.uuid).toBe('a');
    expect(first.key).toBe('a');
    expect(first.at).toBe(5);
    expect(first.note).toBe('fruity note');
    expect(first.bean).toBe(defaults.bean);
    expect(first.rating).toBe(defaults.rating);
    expect(first.favourite).toBeFalse();
    expect(first.method_of_preparation_tools).toEqual([]);
    expect(first.hasFlow).toBeFalse();
    expect(first.coffeeType).toBe('');
  });

  it('keeps the stored entry and leaves out entries that are no objects', () => {
    const entry = stored('a', { flow_profile: 'a.json' });
    const rows = toListRows([null, entry, 'damaged', 7]);

    expect(rows.length).toBe(1);
    expect(rows[0].raw).toBe(entry);
    expect(rows[0].hasFlow).toBeTrue();
  });

  it('keeps a field the brew has, also as undefined or null, and gives a missing one its default', () => {
    const [row] = toListRows([
      {
        config: { uuid: 'a', unix_timestamp: 5 },
        bean: undefined,
        mill: null,
        rating: 0,
        favourite: true,
      },
    ]);

    expect(row.bean).toBeUndefined();
    expect(row.mill).toBeNull();
    expect(row.rating).toBe(0);
    expect(row.favourite).toBeTrue();
    expect(row.best_brew).toBe(BREW_FIELD_DEFAULTS.best_brew);
    expect(row.water).toBe(BREW_FIELD_DEFAULTS.water);
  });

  it('reads a graph stored as null as none', () => {
    const [row] = toListRows([stored('a', { flow_profile: null })]);

    expect(row.hasFlow).toBeFalse();
  });

  it('gives every stored brew its own key, also brews of one uuid', () => {
    const rows = toListRows([stored('a'), stored('b'), stored('a')]);

    expect(rows.map((entry) => entry.key)).toEqual(['a', 'b', 'a#1']);
    expect(uuids(rows)).toEqual(['a', 'b', 'a']);
  });

  it('reads brews without config, with texts as numbers or that are none', () => {
    const [first] = toListRows([
      {
        config: null,
        note: 5,
        coffee_type: null,
        method_of_preparation_tools: 'x',
      },
    ]);

    expect(first.uuid).toBe('');
    expect(first.at).toBeUndefined();
    // As the brew class reads it.
    expect(first.note).toBe('5');
    expect(first.coffeeType).toBe('');
    expect(first.method_of_preparation_tools).toEqual([]);
  });
});

describe('segmentOf', () => {
  const marks = (bean: unknown, mill: unknown, prep: unknown) =>
    brewReferences(
      [{ config: { uuid: 'bean' }, finished: bean }],
      [{ config: { uuid: 'mill' }, finished: mill }],
      [{ config: { uuid: 'prep' }, finished: prep }],
    );
  const brew = { bean: 'bean', mill: 'mill', method_of_preparation: 'prep' };

  it('is current when nothing is finished and archived when one is', () => {
    expect(segmentOf(brew, marks(false, false, false))).toBe('open');
    expect(segmentOf(brew, marks(true, false, false))).toBe('archive');
    expect(segmentOf(brew, marks(false, true, false))).toBe('archive');
    expect(segmentOf(brew, marks(false, false, true))).toBe('archive');
  });

  it('puts the brews of an archived grinder into the archive, on purpose', () => {
    // Archiving a grinder moves its brews to "Archive"; the brew list shows
    // both segments, so nothing is hidden.
    expect(segmentOf(brew, marks(false, true, false))).toBe('archive');
    expect(
      segmentOf({ ...brew, mill: 'other' }, marks(false, true, false)),
    ).toBe('open');
  });

  it('counts bean, grinder or method that are gone as current', () => {
    expect(
      segmentOf(
        { bean: 'x', mill: undefined, method_of_preparation: '' },
        marks(true, true, true),
      ),
    ).toBe('open');
  });

  it('is current with a mark that is no yes or no, so it never disappears', () => {
    expect(segmentOf(brew, marks(null, false, false))).toBe('open');
    expect(segmentOf(brew, marks(false, 'true', false))).toBe('open');
    expect(segmentOf(brew, marks(false, false, 1))).toBe('open');
    expect(segmentOf(brew, marks(null, true, false))).toBe('archive');
  });

  it('is current with several beans when the mark of one is no yes or no', () => {
    const references = brewReferences(
      [
        { config: { uuid: 'done' }, finished: true },
        { config: { uuid: 'damaged' }, finished: 'x' },
      ],
      [],
      [],
    );
    const two = { ...brew, beans: ['done', 'damaged'] };

    expect(segmentOf(two, references)).toBe('open');
  });

  it('takes the first stored of several with one uuid', () => {
    const twice = brewReferences(
      [
        { config: { uuid: 'bean' }, finished: false },
        { config: { uuid: 'bean' }, finished: true },
      ],
      [],
      [],
    );

    expect(segmentOf(brew, twice)).toBe('open');
  });
});

describe('bySegment', () => {
  it('splits the rows so that every brew is in one part and counted there', () => {
    const rows = toListRows([
      stored('a'),
      stored('b', { bean: 'done' }),
      stored('c'),
    ]);
    const marks = brewReferences(
      [
        { config: { uuid: 'bean' }, finished: false },
        { config: { uuid: 'done' }, finished: true },
      ],
      [{ config: { uuid: 'mill' }, finished: false }],
      [{ config: { uuid: 'prep' }, finished: null }],
    );

    const segments = bySegment(rows, marks);

    expect(uuids(segments.open)).toEqual(['a', 'c']);
    expect(uuids(segments.archive)).toEqual(['b']);
    expect(segments.count).toEqual({ open: 2, archive: 1 });
    expect(bySegment(rows, references).count).toEqual({
      open: 2,
      archive: 1,
    });
  });
});

describe('matchesFilter', () => {
  it('lets every brew pass without a filter', () => {
    expect(matchesFilter(row('a'), noFilter())).toBeTrue();
  });

  it('filters by bean, grinder, method, water and profile', () => {
    const brew = row('a', { water: 'w', pressure_profile: 'Flat' });
    const filtered = (change: Partial<IBrewPageFilter>) =>
      matchesFilter(brew, { ...noFilter(), ...change });

    expect(filtered({ bean: ['bean', 'x'] })).toBeTrue();
    expect(filtered({ bean: ['x'] })).toBeFalse();
    expect(filtered({ mill: ['mill'] })).toBeTrue();
    expect(filtered({ mill: ['x'] })).toBeFalse();
    expect(filtered({ method_of_preparation: ['prep'] })).toBeTrue();
    expect(filtered({ method_of_preparation: ['x'] })).toBeFalse();
    expect(filtered({ water: ['w'] })).toBeTrue();
    expect(filtered({ water: ['x'] })).toBeFalse();
    expect(filtered({ profiles: ['Flat'] })).toBeTrue();
    expect(filtered({ profiles: ['x'] })).toBeFalse();
    // Filters stored by older versions may lack these.
    expect(filtered({ profiles: undefined, water: undefined })).toBeTrue();
  });

  it('filters by tools only with a method chosen', () => {
    const brew = row('a', { method_of_preparation_tools: ['t1', 't2'] });
    const filtered = (change: Partial<IBrewPageFilter>) =>
      matchesFilter(brew, { ...noFilter(), ...change });

    expect(filtered({ method_of_preparation_tools: ['x'] })).toBeTrue();
    expect(
      filtered({
        method_of_preparation: ['prep'],
        method_of_preparation_tools: ['x', 't2'],
      }),
    ).toBeTrue();
    expect(
      filtered({
        method_of_preparation: ['prep'],
        method_of_preparation_tools: ['x'],
      }),
    ).toBeFalse();
  });

  it('filters by favourite, best brew, graph and rating', () => {
    const plain = row('a', { rating: 3 });
    const marked = row('b', {
      favourite: true,
      best_brew: true,
      flow_profile: 'b.json',
      rating: 5,
    });
    const both = (change: Partial<IBrewPageFilter>) =>
      [plain, marked].map((brew) =>
        matchesFilter(brew, { ...noFilter(), ...change }),
      );

    expect(both({ favourite: true })).toEqual([false, true]);
    expect(both({ best_brew: true })).toEqual([false, true]);
    expect(both({ chart_data: true })).toEqual([false, true]);
    expect(both({ rating: { lower: 2, upper: 4 } })).toEqual([true, false]);
    expect(both({ rating: undefined })).toEqual([true, true]);
  });
});

describe('filterAndSort', () => {
  const rows = toListRows([
    stored('a', { at: 2, rating: 4, bean: 'other', mill: 'mill2' }),
    stored('b', { at: 3, rating: 2, method_of_preparation: 'prep2' }),
    stored('c', { at: 1, rating: 4, bean: 'gone' }),
  ]);
  const sorted = (sortAfter: BREW_SORT_AFTER, order: BREW_SORT_ORDER) =>
    uuids(
      filterAndSort(
        rows,
        noFilter(),
        { sort_after: sortAfter, sort_order: order },
        references,
      ),
    );

  it('sorts by date, newest first', () => {
    expect(
      sorted(BREW_SORT_AFTER.BREW_DATE, BREW_SORT_ORDER.DESCENDING),
    ).toEqual(['b', 'a', 'c']);
    expect(
      sorted(BREW_SORT_AFTER.BREW_DATE, BREW_SORT_ORDER.ASCENDING),
    ).toEqual(['c', 'a', 'b']);
  });

  it('puts brews without a time last in either order and reads a time stored as text', () => {
    const odd = toListRows([
      stored('a1', { at: 1_765_700_000 }),
      { ...stored('none'), config: { uuid: 'none' } },
      stored('b', { at: 1_765_600_000 }),
      {
        ...stored('text'),
        config: { uuid: 'text', unix_timestamp: 'gestern' },
      },
      { ...stored('c'), config: { uuid: 'c', unix_timestamp: '1765650000' } },
    ]);
    const byDate = (order: BREW_SORT_ORDER) =>
      uuids(
        filterAndSort(
          odd,
          noFilter(),
          { sort_after: BREW_SORT_AFTER.BREW_DATE, sort_order: order },
          references,
        ),
      );
    expect(byDate(BREW_SORT_ORDER.DESCENDING)).toEqual([
      'a1',
      'c',
      'b',
      'none',
      'text',
    ]);
    expect(byDate(BREW_SORT_ORDER.ASCENDING)).toEqual([
      'b',
      'c',
      'a1',
      'none',
      'text',
    ]);
    expect(odd[4].time).toBe(1_765_650_000);
    expect(odd[1].time).toBeUndefined();
    expect(odd[1].local).toBeUndefined();
  });

  it('keeps the stored order for the same value and reverses it descending', () => {
    expect(sorted(BREW_SORT_AFTER.RATING, BREW_SORT_ORDER.ASCENDING)).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(sorted(BREW_SORT_AFTER.RATING, BREW_SORT_ORDER.DESCENDING)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  it('sorts by the names of grinder, bean and method in upper case', () => {
    expect(sorted(BREW_SORT_AFTER.GRINDER, BREW_SORT_ORDER.ASCENDING)).toEqual([
      'a',
      'b',
      'c',
    ]);
    // A bean that is gone has no name.
    expect(
      sorted(BREW_SORT_AFTER.BEAN_NAME, BREW_SORT_ORDER.ASCENDING),
    ).toEqual(['c', 'a', 'b']);
    expect(
      sorted(BREW_SORT_AFTER.PREPARATION, BREW_SORT_ORDER.ASCENDING),
    ).toEqual(['b', 'a', 'c']);
  });

  it('lists no brew without a known order', () => {
    expect(sorted(BREW_SORT_AFTER.UNKOWN, BREW_SORT_ORDER.DESCENDING)).toEqual(
      [],
    );
    expect(sorted(BREW_SORT_AFTER.BREW_DATE, BREW_SORT_ORDER.UNKOWN)).toEqual(
      [],
    );
  });

  it('leaves out what the filter does not let pass', () => {
    expect(
      uuids(
        filterAndSort(
          rows,
          { ...noFilter(), bean: ['bean'] },
          {
            sort_after: BREW_SORT_AFTER.BREW_DATE,
            sort_order: BREW_SORT_ORDER.DESCENDING,
          },
          references,
        ),
      ),
    ).toEqual(['b']);
  });
});

describe('search', () => {
  const rows = toListRows([
    stored('note', { note: 'Very JUICY', bean: 'other' }),
    stored('type', { coffee_type: 'Espresso', bean: 'other' }),
    stored('bean'),
    stored('prep', { bean: 'other', method_of_preparation: 'prep2' }),
    stored('gone', { bean: 'gone', method_of_preparation: 'gone' }),
  ]);
  const found = (text: string) => uuids(search(rows, text, references));

  it('finds notes, coffee types and preparation methods', () => {
    expect(found('juicy')).toEqual(['note']);
    expect(found('espresso')).toEqual(['type']);
    expect(found('aero')).toEqual(['prep']);
  });

  it('finds bean names, roasters and origins', () => {
    expect(found('kenia')).toEqual(['bean']);
    expect(found('nordbahn')).toEqual(['bean']);
    expect(found('gatomboya')).toEqual(['bean']);
  });

  it('lists all rows without a text', () => {
    expect(search(rows, '', references)).toBe(rows);
  });

  it('finds a text whatever its accents, as the suggestions of the search do', () => {
    const accented = toListRows([
      stored('note', { note: 'Crème brûlée', bean: 'other' }),
      stored('plain', { note: 'creme', bean: 'other' }),
      stored('type', { coffee_type: 'Café crème', bean: 'other' }),
      stored('bean', { bean: 'accents' }),
      stored('prep', { bean: 'other', method_of_preparation: 'kännchen' }),
    ]);
    const named = brewReferences(
      [
        {
          config: { uuid: 'accents' },
          name: 'Café Central',
          roaster: 'Rösterei Nørd',
          finished: false,
        },
      ],
      [],
      [{ config: { uuid: 'kännchen' }, name: 'Kännchen', finished: false }],
    );
    const hits = (text: string) => uuids(search(accented, text, named));

    expect(hits('creme')).toEqual(['note', 'plain', 'type']);
    expect(hits('crème')).toEqual(['note', 'plain', 'type']);
    expect(hits('cafe')).toEqual(['type', 'bean']);
    expect(hits('rosterei')).toEqual(['bean']);
    expect(hits('kannchen')).toEqual(['prep']);
  });

  it('finds the same brews as a look at each brew and its references', () => {
    const many = toListRows(
      Array.from({ length: 300 }, (_, index) =>
        stored(`b${index}`, {
          note: ['Very JUICY', 'café crème', '', 'kenya-like'][index % 4],
          coffee_type: index % 5 === 0 ? 'Espresso' : '',
          bean: ['bean', 'other', 'done', 'gone', '', 7][index % 6],
          bean_parts:
            index % 7 === 0
              ? [{ bean: 'other' }, { bean: index % 2 ? 'bean' : 'gone' }]
              : undefined,
          method_of_preparation: ['prep', 'prep2', 'gone', null][index % 4],
        }),
      ),
    );
    const oneByOne = (typed: string) => {
      const text = foldSearchText(typed);
      return many.filter((entry) => {
        const texts = (
          byUuid: ReadonlyMap<string, { search: readonly string[] }>,
          uuid: unknown,
        ) =>
          byUuid
            .get(uuid as string)
            ?.search.some((value) => value.includes(text)) ?? false;
        return (
          foldSearchText(entry.note).includes(text) ||
          foldSearchText(entry.coffeeType).includes(text) ||
          texts(references.preparations, entry.method_of_preparation) ||
          (entry.beans ?? [entry.bean]).some((bean) =>
            texts(references.beans, bean),
          )
        );
      });
    };
    for (const text of [
      'e',
      'ke',
      'kenya',
      'café',
      'aero',
      'v60',
      'done',
      'x',
    ]) {
      expect(uuids(search(many, text, references)))
        .withContext(text)
        .toEqual(uuids(oneByOne(text)));
    }
  });

  it('reads the texts of each bean once per search, not once per brew', () => {
    let reads = 0;
    const counted = {
      ...references,
      beans: new Map(
        [...references.beans].map(([uuid, reference]) => [
          uuid,
          {
            ...reference,
            get search() {
              reads++;
              return reference.search;
            },
          },
        ]),
      ),
    };
    search(
      toListRows(Array.from({ length: 50 }, (_, index) => stored(`b${index}`))),
      'kenia',
      counted,
    );
    expect(reads).toBe(references.beans.size);
  });
});

describe('isFilterActive', () => {
  it('is active for each criterion and for a search text', () => {
    const active = (change: Partial<IBrewPageFilter>, text = '') =>
      isFilterActive({ ...noFilter(), ...change }, text, 5);

    expect(active({})).toBeFalse();
    expect(active({}, 'x')).toBeTrue();
    expect(active({ bean: ['b'] })).toBeTrue();
    expect(active({ water: ['w'] })).toBeTrue();
    expect(active({ method_of_preparation: ['p'] })).toBeTrue();
    expect(active({ mill: ['m'] })).toBeTrue();
    expect(active({ favourite: true })).toBeTrue();
    expect(active({ chart_data: true })).toBeTrue();
    expect(active({ best_brew: true })).toBeTrue();
    expect(active({ profiles: ['p'] })).toBeTrue();
    expect(active({ rating: { lower: 1, upper: 5 } })).toBeTrue();
    expect(active({ rating: { lower: -1, upper: 4 } })).toBeTrue();
    expect(active({ rating: undefined })).toBeFalse();
  });
});

describe('isSortActive', () => {
  it('is inactive only for the newest first', () => {
    expect(
      isSortActive({
        sort_after: BREW_SORT_AFTER.BREW_DATE,
        sort_order: BREW_SORT_ORDER.DESCENDING,
      }),
    ).toBeFalse();
    expect(
      isSortActive({
        sort_after: BREW_SORT_AFTER.BREW_DATE,
        sort_order: BREW_SORT_ORDER.ASCENDING,
      }),
    ).toBeTrue();
  });
});

describe('brew filter options', () => {
  it('takes the highest rating of the segment, at least the scale top', () => {
    const segments = bySegment(
      [
        row('a', { rating: 7 }),
        row('b', { rating: 'x' }),
        row('c', { bean: 'done', rating: 9 }),
      ],
      references,
    );

    expect(filterRatingMax(segments, 'open', 5)).toBe(7);
    expect(filterRatingMax(segments, 'open', 8)).toBe(8);
    // Any other segment looks at the archive.
    expect(filterRatingMax(segments, 'brews-open', 5)).toBe(9);
    expect(filterRatingMax(segments, 'archive', 10)).toBe(10);
  });

  it('lists each pressure profile once, sorted', () => {
    expect(
      filterPressureProfiles([
        row('a', { pressure_profile: 'b' }),
        row('b', { pressure_profile: '' }),
        row('c', { pressure_profile: 'B' }),
        row('d', { pressure_profile: 'b' }),
        row('e', { pressure_profile: null }),
        row('f'),
      ]),
    ).toEqual(['B', 'b']);
  });

  it('sees tools only of chosen preparation methods that have some', () => {
    const preparations = [
      { config: { uuid: 'v60' }, tools: [] },
      { config: { uuid: 'aero' }, tools: [{}] },
      { config: { uuid: 'old' } },
    ];

    expect(hasPreparationTools(['aero'], preparations)).toBeTrue();
    expect(hasPreparationTools(['v60', 'old'], preparations)).toBeFalse();
    // A method that is gone has no tools.
    expect(hasPreparationTools(['gone'], preparations)).toBeFalse();
    expect(hasPreparationTools([], preparations)).toBeFalse();
  });
});

describe('rowsOf', () => {
  const rows = toListRows([
    stored('old', { at: 1, water: 'w' }),
    stored('new', { at: 3 }),
    stored('other', { at: 2, bean: 'other', mill: 'other' }),
    stored('tie-first', { at: 2 }),
    stored('tie-second', { at: 2 }),
  ]);
  const uuids = (found: readonly BrewListRow[]) => found.map((r) => r.uuid);

  it('gives the brews of a bean the newest first, ties in stored order', () => {
    expect(uuids(rowsOf(rows, 'bean', 'bean'))).toEqual([
      'new',
      'tie-first',
      'tie-second',
      'old',
    ]);
  });

  it('finds the brews of a grinder, method or water', () => {
    expect(uuids(rowsOf(rows, 'mill', 'other'))).toEqual(['other']);
    expect(uuids(rowsOf(rows, 'method_of_preparation', 'prep')).length).toBe(5);
    expect(uuids(rowsOf(rows, 'water', 'w'))).toEqual(['old']);
    expect(rowsOf(rows, 'water', 'none')).toEqual([]);
  });
});

describe('narrowRows', () => {
  const rows = toListRows([
    stored('ssp-v60', { mill_burr: 'ssp' }),
    stored('base-v60', {}),
    stored('ssp-aero', { mill_burr: 'ssp', method_of_preparation: 'aero' }),
    stored('ssp-other', { mill_burr: 'ssp', bean: 'other' }),
  ]);
  const uuids = (found: readonly BrewListRow[]) => found.map((r) => r.uuid);
  const burrOf = (one: BrewListRow) =>
    one.raw['mill_burr'] === 'ssp' ? 'ssp' : 'mill';

  it('keeps the rows of the burrs, bean and preparation asked for', () => {
    expect(
      uuids(
        narrowRows(
          rows,
          { burr: 'ssp', bean: 'bean', preparation: 'prep' },
          burrOf,
        ),
      ),
    ).toEqual(['ssp-v60']);
    expect(uuids(narrowRows(rows, { burr: 'mill' }, burrOf))).toEqual([
      'base-v60',
    ]);
    expect(uuids(narrowRows(rows, { preparation: 'aero' }, burrOf))).toEqual([
      'ssp-aero',
    ]);
  });

  it('keeps every row without a narrowing', () => {
    expect(narrowRows(rows, {}, burrOf)).toEqual(rows);
  });

  it('keeps the rows whose grind size does not fit a scale, as the form counts them', () => {
    const grinds = toListRows([
      stored('fits', { grind_size: '24' }),
      stored('text', { grind_size: '24 fein' }),
      stored('empty', { grind_size: '' }),
      stored('range', { grind_size: '23-24' }),
    ]);
    expect(
      uuids(
        narrowRows(
          grinds,
          { unfitting: { kind: 'clicks', step: 1, min: 0, max: 40 } },
          burrOf,
        ),
      ),
    ).toEqual(['text', 'range']);
  });
});
