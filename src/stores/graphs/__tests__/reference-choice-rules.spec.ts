import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { brewReferences, type BrewListRow } from '../../brews/brew-list-rules';
import { defaultBrewFilter } from '../../brews/brew-list-view-rules';
import {
  aboveScale,
  archivedMatches,
  brewOptions,
  filterCount,
  fromReferenceState,
  graphOptions,
  leavesOutCurves,
  noReferenceFilter,
  optionKey,
  ReferenceBrew,
  ReferenceFilter,
  referenceKey,
  referenceOf,
  ReferenceStock,
  referenceSuggestions,
  shownOptions,
  toReferenceState,
} from '../reference-choice-rules';

function row(uuid: string, fields: Partial<BrewListRow> = {}): BrewListRow {
  return {
    key: uuid,
    uuid,
    raw: { brew_time: 28 },
    at: 0,
    time: 100,
    bean: 'kiambu',
    mill: '',
    method_of_preparation: 'sanremo',
    method_of_preparation_tools: [],
    water: '',
    vessel: '',
    pressure_profile: '',
    favourite: false,
    best_brew: false,
    rating: 0,
    hasFlow: true,
    note: '',
    coffeeType: '',
    ...fields,
  };
}

const NAMES = {
  bean: (uuid: string) => ({ kiambu: 'Kiambu AA', huila: 'Huila' })[uuid] ?? '',
  method: (uuid: string) => (uuid === 'sanremo' ? 'Sanremo YOU' : ''),
};

function brew(
  uuid: string,
  fields: Partial<ReferenceBrew> = {},
): ReferenceBrew {
  return {
    ...brewOptions({ open: [row(uuid)], archive: [] }, NAMES)[0],
    ...fields,
    key: optionKey('brew', uuid),
  };
}

describe('graphOptions', () => {
  it('takes name, time and archive mark of each curve', () => {
    expect(
      graphOptions([
        {
          name: 'Turbo',
          finished: true,
          config: { uuid: 'g1', unix_timestamp: 50 },
        },
      ]),
    ).toEqual([
      {
        key: 'graph:g1',
        kind: 'graph',
        uuid: 'g1',
        name: 'Turbo',
        at: 50,
        seconds: 0,
        method: '',
        archived: true,
      },
    ]);
  });
});

describe('brewOptions', () => {
  it('lists the brews with a curve once, named by their beans and method', () => {
    const options = brewOptions(
      {
        open: [
          row('b1', { beans: ['kiambu', 'huila'] }),
          row('b2', { hasFlow: false }),
          row('b1'),
        ],
        archive: [row('b3', { method_of_preparation: 7 })],
      },
      NAMES,
    );

    expect(options.map((one) => [one.key, one.name, one.archived])).toEqual([
      ['brew:b1', 'Kiambu AA + Huila', false],
      ['brew:b3', 'Kiambu AA', true],
    ]);
    expect(options[0].method).toBe('Sanremo YOU');
    expect(options[0].seconds).toBe(28);
    expect(options[1].methodId).toBe('');
  });
});

describe('referenceSuggestions', () => {
  const FOR = { uuid: 'now', beans: ['kiambu'], methodId: 'sanremo' };

  it('suggests the same bean, the best and the same method, each once', () => {
    const brews = [
      brew('old-bean', { at: 10 }),
      brew('new-bean', { at: 30 }),
      brew('best', { at: 5, beans: ['huila'], best: true }),
      brew('method', { at: 40, beans: ['huila'] }),
      brew('now', { at: 50 }),
    ];

    expect(
      referenceSuggestions(FOR, brews, undefined).map((one) => [
        one.option.uuid,
        one.reason,
      ]),
    ).toEqual([
      ['new-bean', 'SAME_BEAN'],
      ['best', 'BEST'],
      ['method', 'SAME_METHOD'],
    ]);
  });

  it('leaves out the saved one, archived brews and repeats', () => {
    const brews = [
      brew('saved', { at: 60 }),
      brew('archived', { at: 70, archived: true }),
      brew('only', { at: 10, rating: 4 }),
    ];

    expect(
      referenceSuggestions(FOR, brews, 'brew:saved').map((one) => [
        one.option.uuid,
        one.reason,
      ]),
    ).toEqual([['only', 'SAME_BEAN']]);
  });

  it('suggests nothing without a brew', () => {
    expect(referenceSuggestions(undefined, [brew('a')], undefined)).toEqual([]);
  });
});

/** The top of the rating scale. */
const MAX = 5;
const NO_FILTER = noReferenceFilter(MAX);
const NONE_ON_TOP: ReadonlySet<string> = new Set();

const REFERENCES = brewReferences(
  [
    { name: 'Kiambu AA', roaster: 'The Barn', config: { uuid: 'kiambu' } },
    { name: 'Huila', roaster: 'José', config: { uuid: 'huila' } },
  ],
  [],
  [{ name: 'Sanremo YOU', config: { uuid: 'sanremo' } }],
);

const GRAPHS = graphOptions([
  {
    name: 'Turbo',
    finished: false,
    config: { uuid: 'g1', unix_timestamp: 20 },
  },
  { name: 'Old', finished: true, config: { uuid: 'g2', unix_timestamp: 5 } },
]);

function stock(
  brews: readonly ReferenceBrew[],
  graphs: ReferenceStock['graphs'] = [],
): ReferenceStock {
  return { graphs, brews, references: REFERENCES, maxRating: MAX };
}

/** A brew with a curve of the row with `fields`. */
function brewOf(uuid: string, fields: Partial<BrewListRow>): ReferenceBrew {
  return brewOptions({ open: [row(uuid, fields)], archive: [] }, NAMES)[0];
}

function filterOf(
  brews: Partial<ReferenceFilter['brews']>,
  fields: Partial<ReferenceFilter> = {},
): ReferenceFilter {
  return {
    ...NO_FILTER,
    ...fields,
    brews: { ...defaultBrewFilter(MAX), ...brews },
  };
}

const keys = (shown: readonly { key: string }[]) => shown.map((one) => one.key);

describe('shownOptions', () => {
  const all = stock(
    [
      brew('b1', { at: 30 }),
      brew('b2', { at: 10, archived: true }),
      { ...brewOf('b3', { bean: 'huila' }), at: 15 },
    ],
    GRAPHS,
  );

  it('lists the current curves and brews newest first, without those on top', () => {
    expect(
      keys(shownOptions(all, NO_FILTER, '', new Set(['brew:b1']))),
    ).toEqual(['graph:g1', 'brew:b3']);
  });

  it('counts the same rows as it shows, also after the filters are reset', () => {
    const top = new Set(['brew:b1']);
    const withArchive = { ...NO_FILTER, withArchive: true };
    expect(keys(shownOptions(all, withArchive, '', top))).toEqual([
      'brew:b1',
      'graph:g1',
      'brew:b3',
      'brew:b2',
      'graph:g2',
    ]);

    expect(shownOptions(all, NO_FILTER, '', top).length).toBe(2);
  });

  it('keeps to the curves of the library, finds by a word and turns round', () => {
    const shown = (filter: Partial<ReferenceFilter>, query = '') =>
      keys(shownOptions(all, { ...NO_FILTER, ...filter }, query, NONE_ON_TOP));

    expect(shown({ onlyCurves: true })).toEqual(['graph:g1']);
    expect(shown({}, ' HUI')).toEqual(['brew:b3']);
    expect(shown({}, 'TÚRBO')).toEqual(['graph:g1']);
    expect(shown({ oldestFirst: true })).toEqual([
      'brew:b3',
      'graph:g1',
      'brew:b1',
    ]);
  });

  it('counts the filters set, each value of a property as one', () => {
    expect(filterCount(NO_FILTER, MAX)).toBe(0);
    expect(
      filterCount(
        filterOf(
          { favourite: true, mill: ['a', 'b'] },
          { onlyCurves: true, withArchive: true, oldestFirst: true },
        ),
        MAX,
      ),
    ).toBe(5);
  });
});

describe('the filters of the brews in the choice', () => {
  const cases: {
    what: string;
    filter: Partial<ReferenceFilter['brews']>;
    fits: Partial<BrewListRow>;
  }[] = [
    { what: 'a grinder', filter: { mill: ['ek'] }, fits: { mill: 'ek' } },
    { what: 'a bean', filter: { bean: ['huila'] }, fits: { bean: 'huila' } },
    {
      what: 'the second bean of a blend',
      filter: { bean: ['huila'] },
      fits: { beans: ['kiambu', 'huila'] },
    },
    {
      what: 'a profile',
      filter: { profiles: ['Bloom'] },
      fits: { pressure_profile: 'Bloom' },
    },
    {
      what: 'a method',
      filter: { method_of_preparation: ['v60'] },
      fits: { method_of_preparation: 'v60' },
    },
    {
      what: 'an accessory with its method',
      filter: {
        method_of_preparation: ['sanremo'],
        method_of_preparation_tools: ['sieve'],
      },
      fits: { method_of_preparation_tools: ['sieve'] },
    },
    {
      what: 'the favourites',
      filter: { favourite: true },
      fits: { favourite: true },
    },
    {
      what: 'the best brews',
      filter: { best_brew: true },
      fits: { best_brew: true },
    },
    {
      what: 'the ratings 4 to 5',
      filter: { rating: { lower: 4, upper: 5 } },
      fits: { rating: 4.5 },
    },
    { what: 'a water', filter: { water: ['tap'] }, fits: { water: 'tap' } },
  ];

  for (const { what, filter, fits } of cases) {
    it(`keeps to ${what} and leaves out the curves of the library`, () => {
      const all = stock([brewOf('other', {}), brewOf('fits', fits)], GRAPHS);

      expect(
        keys(shownOptions(all, filterOf(filter), '', NONE_ON_TOP)),
      ).toEqual(['brew:fits']);
    });
  }

  it('leaves nothing out with the whole range of ratings, nor what older versions stored', () => {
    const all = stock(
      [
        brewOf('above', { rating: 9 }),
        brewOf('none', { rating: null, bean: null, mill: undefined }),
      ],
      GRAPHS,
    );

    expect(shownOptions(all, NO_FILTER, '', NONE_ON_TOP).length).toBe(3);
  });

  it('finds no row with only the curves and a filter of the brews', () => {
    const all = stock([brewOf('b', { favourite: true })], GRAPHS);
    const filter = filterOf({ favourite: true }, { onlyCurves: true });

    expect(shownOptions(all, filter, '', NONE_ON_TOP)).toEqual([]);
  });

  it('shows the brew on top in the list too once a filter narrows it', () => {
    const all = stock([brewOf('b', { favourite: true })]);

    expect(
      keys(
        shownOptions(
          all,
          filterOf({ favourite: true }),
          '',
          new Set(['brew:b']),
        ),
      ),
    ).toEqual(['brew:b']);
  });
});

describe('the search of the choice', () => {
  const all = stock([
    brewOf('barn', {}),
    brewOf('jose', { bean: 'huila', method_of_preparation: 'v60' }),
    brewOf('noted', {
      bean: 'gone',
      method_of_preparation: '',
      note: 'süß',
      coffeeType: 'ristretto',
    }),
  ]);
  const found = (query: string) =>
    keys(shownOptions(all, NO_FILTER, query, NONE_ON_TOP));

  it('finds the roaster, the method, the note and the kind of coffee', () => {
    expect(found('the barn')).toEqual(['brew:barn']);
    expect(found('sanremo')).toEqual(['brew:barn']);
    expect(found('Süß')).toEqual(['brew:noted']);
    expect(found('ristretto')).toEqual(['brew:noted']);
  });

  it('does not mind accents', () => {
    expect(found('jose')).toEqual(['brew:jose']);
  });
});

describe('what the sheet says of the filters', () => {
  it('counts what fits in the archive only while the archive is left out', () => {
    const archived = {
      ...brewOf('old', { favourite: true }),
      archived: true,
    };
    const all = stock([brewOf('b', {}), archived], GRAPHS);
    const favourites = filterOf({ favourite: true });

    expect(shownOptions(all, favourites, '', NONE_ON_TOP)).toEqual([]);
    expect(archivedMatches(all, favourites, '', NONE_ON_TOP)).toBe(1);
    expect(archivedMatches(all, NO_FILTER, '', NONE_ON_TOP)).toBe(2);
    expect(archivedMatches(all, NO_FILTER, 'nothing', NONE_ON_TOP)).toBe(0);
    // The saved one is on top although it is archived.
    expect(archivedMatches(all, NO_FILTER, '', new Set(['brew:old']))).toBe(1);
    expect(
      archivedMatches(
        all,
        { ...favourites, withArchive: true },
        '',
        NONE_ON_TOP,
      ),
    ).toBe(0);
  });

  it('counts the brews above the scale that everything but the rating fits', () => {
    const all = stock([
      brewOf('above', { rating: 9, favourite: true }),
      brewOf('other', { rating: 9 }),
      { ...brewOf('old', { rating: 9, favourite: true }), archived: true },
    ]);
    const filter = filterOf({
      favourite: true,
      rating: { lower: 4, upper: MAX },
    });

    expect(aboveScale(all, filter, '')).toBe(1);
    expect(aboveScale(all, filter, 'nothing')).toBe(0);
    expect(aboveScale(all, { ...filter, withArchive: true }, '')).toBe(2);
    expect(aboveScale(all, { ...filter, onlyCurves: true }, '')).toBe(0);
  });

  it('knows whether a filter of the brews takes curves away', () => {
    const favourites = filterOf({ favourite: true });

    expect(leavesOutCurves(stock([], GRAPHS), favourites, '')).toBeTrue();
    expect(leavesOutCurves(stock([], GRAPHS), NO_FILTER, '')).toBeFalse();
    expect(leavesOutCurves(stock([]), favourites, '')).toBeFalse();
    expect(leavesOutCurves(stock([], GRAPHS), favourites, 'old')).toBeFalse();
  });
});

describe('toReferenceState and fromReferenceState', () => {
  it('give the filter back as the sheet took it', () => {
    const filter = filterOf(
      {
        favourite: true,
        bean: ['huila'],
        method_of_preparation: ['sanremo'],
        method_of_preparation_tools: ['sieve'],
        rating: { lower: 2, upper: 4 },
      },
      { onlyCurves: true, withArchive: true, oldestFirst: true },
    );
    const state = toReferenceState(filter, MAX);

    expect(state.only).toEqual(['only', 'archive', 'favourite']);
    expect(state.reversed).toBeTrue();
    // The sheet has no states to show together, so none may be set.
    expect(state.show).toBeUndefined();
    expect(fromReferenceState(state, MAX, () => undefined)).toEqual(filter);
    expect(
      fromReferenceState(
        toReferenceState(NO_FILTER, MAX),
        MAX,
        () => undefined,
      ),
    ).toEqual(NO_FILTER);
  });

  it('take the method of an accessory chosen without one along', () => {
    const state = {
      ...toReferenceState(NO_FILTER, MAX),
      facets: { method_of_preparation_tools: ['sieve'] },
    };

    expect(
      fromReferenceState(state, MAX, () => 'sanremo').brews
        .method_of_preparation,
    ).toEqual(['sanremo']);
  });
});

describe('referenceKey and referenceOf', () => {
  it('turn a stored reference into the key of its option and back', () => {
    const graph = { type: REFERENCE_GRAPH_TYPE.GRAPH, uuid: 'g:1' };
    const brew = { type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'b1' };

    expect(referenceKey(graph)).toBe('graph:g:1');
    expect(referenceOf('graph:g:1')).toEqual(graph);
    expect(referenceOf(referenceKey(brew) ?? '')).toEqual(brew);
  });

  it('name no option for none and for a curve imported with a brew', () => {
    expect(referenceKey(undefined)).toBeUndefined();
    expect(
      referenceKey({ type: REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH, uuid: 'b' }),
    ).toBeUndefined();
    expect(referenceOf('none')).toEqual({
      type: REFERENCE_GRAPH_TYPE.NONE,
      uuid: '',
    });
  });
});
