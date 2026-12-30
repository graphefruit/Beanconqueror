import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import type { BrewListRow } from '../../brews/brew-list-rules';
import {
  brewOptions,
  filterCount,
  graphOptions,
  NO_REFERENCE_FILTER,
  optionKey,
  ReferenceBrew,
  referenceKey,
  referenceOf,
  referenceSuggestions,
  shownOptions,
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
        search: 'turbo',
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

describe('shownOptions', () => {
  const graphs = graphOptions([
    {
      name: 'Turbo',
      finished: false,
      config: { uuid: 'g1', unix_timestamp: 20 },
    },
    { name: 'Old', finished: true, config: { uuid: 'g2', unix_timestamp: 5 } },
  ]);
  const brews = [
    brew('b1', { at: 30 }),
    brew('b2', { at: 10, archived: true }),
    brew('b3', { at: 15, search: 'huila' }),
  ];
  const keys = (shown: { key: string }[]) => shown.map((one) => one.key);

  it('lists the current curves and brews newest first, without those on top', () => {
    expect(
      keys(
        shownOptions(
          graphs,
          brews,
          NO_REFERENCE_FILTER,
          '',
          new Set(['brew:b1']),
        ),
      ),
    ).toEqual(['graph:g1', 'brew:b3']);
  });

  it('counts the same rows as it shows, also after the filters are reset', () => {
    const top = new Set(['brew:b1']);
    const filtered = shownOptions(
      graphs,
      brews,
      { ...NO_REFERENCE_FILTER, withArchive: true },
      '',
      top,
    );
    expect(keys(filtered)).toEqual([
      'brew:b1',
      'graph:g1',
      'brew:b3',
      'brew:b2',
      'graph:g2',
    ]);

    const reset = shownOptions(graphs, brews, NO_REFERENCE_FILTER, '', top);
    expect(reset.length).toBe(2);
  });

  it('keeps to the curves of the library, finds by a word and turns round', () => {
    expect(
      keys(
        shownOptions(
          graphs,
          brews,
          { ...NO_REFERENCE_FILTER, onlyCurves: true },
          '',
          new Set(),
        ),
      ),
    ).toEqual(['graph:g1']);
    expect(
      keys(shownOptions(graphs, brews, NO_REFERENCE_FILTER, ' HUI', new Set())),
    ).toEqual(['brew:b3']);
    expect(
      keys(
        shownOptions(
          graphs,
          brews,
          { ...NO_REFERENCE_FILTER, oldestFirst: true },
          '',
          new Set(),
        ),
      ),
    ).toEqual(['brew:b3', 'graph:g1', 'brew:b1']);
  });

  it('counts the filters set', () => {
    expect(filterCount(NO_REFERENCE_FILTER)).toBe(0);
    expect(
      filterCount({ onlyCurves: true, withArchive: true, oldestFirst: true }),
    ).toBe(2);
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
