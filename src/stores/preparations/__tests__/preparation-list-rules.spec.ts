import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { EquipmentUsage } from '../../brews/brew-usage.store';
import {
  activeChips,
  afterBack,
  DEFAULT_LIST_STATE,
  filterCount,
  firstOfList,
  inListOrder,
  isDefaultList,
  listRows,
  listSortOf,
  orderKey,
  paneChoice,
  preparationList,
  PreparationListState,
  showsArchiveRow,
  showsListStatus,
  storedSortOf,
  withoutChip,
} from '../preparation-list-rules';

const S = PREPARATION_STYLE_TYPE;

function prep(
  uuid: string,
  name: string,
  style: PREPARATION_STYLE_TYPE,
  finished = false,
) {
  return {
    name,
    note: '',
    type: PREPARATION_TYPES.CUSTOM_PREPARATION,
    style_type: style,
    finished,
    config: { uuid },
  };
}

function used(brews: number, at: number): EquipmentUsage {
  return {
    brews,
    grindWeight: 0,
    quantity: 0,
    beans: new Set(),
    lastBrew: { config: { unix_timestamp: at } },
    speedUsed: false,
    timerUsed: false,
  };
}

const PREPS = [
  prep('a', 'V60 02', S.POUR_OVER),
  prep('b', 'Espresso Sanremo', S.ESPRESSO),
  prep('c', 'AeroPress', S.FULL_IMMERSION),
  prep('d', 'Espresso old', S.ESPRESSO, true),
  prep('e', 'Chemex', S.POUR_OVER, true),
];
const USAGE = new Map([
  ['a', used(412, 300)],
  ['b', used(2380, 500)],
  ['d', used(5, 100)],
]);
const state = (fields: Partial<PreparationListState>) => ({
  ...DEFAULT_LIST_STATE,
  ...fields,
});
const uuids = (list: readonly { config: { uuid: string } }[]) =>
  list.map((item) => item.config.uuid);

describe('preparationList', () => {
  it('shows the current methods, used last first, unused ones by name after them', () => {
    const list = preparationList(PREPS, USAGE, DEFAULT_LIST_STATE);

    expect(uuids(list.items)).toEqual(['b', 'a', 'c']);
    expect(list.archiveHits).toEqual([]);
    expect(list.counts).toEqual({ active: 3, archive: 2 });
    expect([list.shown, list.total]).toEqual([3, 5]);
  });

  it('sorts by name, by style and by brews, and the other way round', () => {
    expect(
      uuids(preparationList(PREPS, USAGE, state({ sort: 'name' })).items),
    ).toEqual(['c', 'b', 'a']);
    expect(
      uuids(
        preparationList(PREPS, USAGE, state({ sort: 'name', reversed: true }))
          .items,
      ),
    ).toEqual(['a', 'b', 'c']);
    expect(
      uuids(preparationList(PREPS, USAGE, state({ sort: 'style' })).items),
    ).toEqual(['a', 'c', 'b']);
    expect(
      uuids(preparationList(PREPS, USAGE, state({ sort: 'brews' })).items),
    ).toEqual(['b', 'a', 'c']);
  });

  it('shows the archive', () => {
    expect(
      uuids(preparationList(PREPS, USAGE, state({ show: 'archive' })).items),
    ).toEqual(['d', 'e']);
  });

  it('finds archived methods too, below the current ones', () => {
    const list = preparationList(PREPS, USAGE, state({ query: 'espresso' }));

    expect(uuids(list.items)).toEqual(['b']);
    expect(uuids(list.archiveHits)).toEqual(['d']);
    expect([list.shown, list.total]).toEqual([2, 5]);
  });

  it('keeps only the chosen styles', () => {
    const list = preparationList(
      PREPS,
      USAGE,
      state({ styles: [S.POUR_OVER] }),
    );

    expect(uuids(list.items)).toEqual(['a']);
  });

  it('counts the archived methods that match the search and the filters', () => {
    const archived = (fields: Partial<PreparationListState>) =>
      preparationList(PREPS, USAGE, state(fields)).archived;

    expect(archived({})).toBe(2);
    expect(archived({ styles: [S.ESPRESSO] })).toBe(1);
    expect(archived({ styles: [S.FULL_IMMERSION] })).toBe(0);
    expect(archived({ query: 'chemex' })).toBe(1);
    expect(archived({ query: 'siphon' })).toBe(0);
  });
});

describe('the method a new brew starts with', () => {
  it('is the first current method in the stored sort of the list', () => {
    expect(firstOfList(PREPS, USAGE, undefined)?.config.uuid).toBe('b');
    expect(
      firstOfList(PREPS, USAGE, {
        sort_after: PREPARATION_SORT_AFTER.NAME,
        sort_order: PREPARATION_SORT_ORDER.ASCENDING,
      })?.config.uuid,
    ).toBe('c');
    expect(firstOfList([PREPS[3]], USAGE, undefined)).toBeUndefined();
  });

  it('is the first of the chooser, which lists the archived methods after the list', () => {
    expect(uuids(inListOrder(PREPS, USAGE, undefined))).toEqual([
      'b',
      'a',
      'c',
      'd',
      'e',
    ]);
  });
});

describe('the state of the list', () => {
  it('counts only the chosen styles as filters for the badge', () => {
    expect(filterCount(state({ show: 'archive', sort: 'name' }))).toBe(0);
    expect(filterCount(state({ styles: [S.ESPRESSO, S.POUR_OVER] }))).toBe(2);
  });

  it('can be reset once anything differs from the start', () => {
    expect(isDefaultList(DEFAULT_LIST_STATE)).toBeTrue();
    expect(isDefaultList(state({ reversed: true }))).toBeFalse();
    expect(isDefaultList(state({ query: 'x' }))).toBeTrue();
  });

  it('shows the archive row under the current methods only without search', () => {
    const counts = { active: 3, archive: 2, all: 5 };

    expect(showsArchiveRow(DEFAULT_LIST_STATE, counts)).toBeTrue();
    expect(showsArchiveRow(state({ query: 'v' }), counts)).toBeFalse();
    expect(showsArchiveRow(state({ show: 'archive' }), counts)).toBeFalse();
    expect(
      showsArchiveRow(DEFAULT_LIST_STATE, { ...counts, archive: 0 }),
    ).toBeFalse();
  });

  it('leaves the archive with back first, before the page', () => {
    expect(afterBack(state({ show: 'archive', sort: 'name' }))).toEqual(
      state({ sort: 'name' }),
    );
    expect(afterBack(state({ sort: 'name' }))).toBeUndefined();
  });
});

describe('the rows of the list', () => {
  const kinds = (rows: readonly { kind: string }[]) =>
    rows.map((row) => row.kind);

  it('ends the current methods with the archive row', () => {
    const list = preparationList(PREPS, USAGE, DEFAULT_LIST_STATE);
    const rows = listRows(list, DEFAULT_LIST_STATE, true);

    expect(kinds(rows)).toEqual(['card', 'card', 'card', 'archiveRow']);
    expect(rows.map((row) => row.key)).toEqual(['b', 'a', 'c', 'archive-row']);
    expect(rows[3]).toEqual(jasmine.objectContaining({ count: 2 }));
  });

  it('puts archived hits of a search under their head', () => {
    const searching = state({ query: 'espresso' });
    const rows = listRows(
      preparationList(PREPS, USAGE, searching),
      searching,
      true,
    );

    expect(kinds(rows)).toEqual(['card', 'archiveHead', 'card']);
    expect(rows[1]).toEqual(jasmine.objectContaining({ count: 1 }));
    expect(rows[2]).toEqual(jasmine.objectContaining({ kind: 'card' }));
  });

  it('leaves the archive out where the settings hide it', () => {
    const searching = state({ query: 'espresso' });

    expect(
      kinds(
        listRows(preparationList(PREPS, USAGE, searching), searching, false),
      ),
    ).toEqual(['card']);
    expect(
      kinds(
        listRows(
          preparationList(PREPS, USAGE, DEFAULT_LIST_STATE),
          DEFAULT_LIST_STATE,
          false,
        ),
      ),
    ).toEqual(['card', 'card', 'card']);
  });

  it('leaves out the archive row where the filters leave no current method', () => {
    const filtered = state({ styles: [S.PERCOLATION] });
    expect(
      listRows(preparationList(PREPS, USAGE, filtered), filtered, true),
    ).toEqual([]);

    // Without a filter it is the way to methods that are all archived.
    const archived = PREPS.filter((item) => item.finished);
    expect(
      kinds(
        listRows(
          preparationList(archived, USAGE, DEFAULT_LIST_STATE),
          DEFAULT_LIST_STATE,
          true,
        ),
      ),
    ).toEqual(['archiveRow']);
  });

  it('has no rows without methods', () => {
    expect(
      listRows(
        preparationList([], USAGE, DEFAULT_LIST_STATE),
        DEFAULT_LIST_STATE,
        true,
      ),
    ).toEqual([]);
  });
});

describe('the method beside the list on a wide tablet', () => {
  const rows = () =>
    listRows(
      preparationList(PREPS, USAGE, DEFAULT_LIST_STATE),
      DEFAULT_LIST_STATE,
      true,
    );

  it('shows the chosen method while the list holds it', () => {
    expect(paneChoice(rows(), 'c')?.config.uuid).toBe('c');
  });

  it('shows the first card without a choice or once the chosen one left the list', () => {
    expect(paneChoice(rows(), null)?.config.uuid).toBe('b');
    expect(paneChoice(rows(), 'gone')?.config.uuid).toBe('b');
  });

  it('shows nothing without a card', () => {
    expect(paneChoice([], null)).toBeUndefined();
  });
});

describe('what the head of the list shows', () => {
  it('counts what it shows once a search, the archive or a filter narrows it', () => {
    expect(showsListStatus(DEFAULT_LIST_STATE)).toBeFalse();
    expect(
      showsListStatus(state({ sort: 'name', reversed: true })),
    ).toBeFalse();
    expect(showsListStatus(state({ query: ' ' }))).toBeFalse();
    expect(showsListStatus(state({ query: 'v' }))).toBeTrue();
    expect(showsListStatus(state({ show: 'archive' }))).toBeTrue();
    expect(showsListStatus(state({ styles: [S.ESPRESSO] }))).toBeTrue();
  });

  it('names the state shown and the chosen styles as chips', () => {
    expect(activeChips(DEFAULT_LIST_STATE)).toEqual([]);
    expect(activeChips(state({ show: 'archive' }))).toEqual([
      { key: 'show', labels: ['PREPARATION_LIST_SHOW_ARCHIVE'] },
    ]);
    expect(
      activeChips(
        state({ show: 'archive', styles: [S.ESPRESSO, S.POUR_OVER] }),
      ),
    ).toEqual([
      { key: 'show', labels: ['PREPARATION_LIST_SHOW_ARCHIVE'] },
      {
        key: 'styles',
        labels: ['PREPARATION_STYLE_ESPRESSO', 'PREPARATION_STYLE_POUR_OVER'],
      },
    ]);
  });

  it('removes what a chip names', () => {
    const narrowed = state({
      show: 'archive',
      styles: [S.ESPRESSO],
      sort: 'name',
    });

    expect(withoutChip(narrowed, 'show')).toEqual(
      state({ styles: [S.ESPRESSO], sort: 'name' }),
    );
    expect(withoutChip(narrowed, 'styles')).toEqual(
      state({ show: 'archive', sort: 'name' }),
    );
  });

  it('words the order in the terms of the sort', () => {
    expect(orderKey('lastUsed', false)).toBe('PREPARATION_LIST_ORDER_RECENT');
    expect(orderKey('lastUsed', true)).toBe('PREPARATION_LIST_ORDER_UNUSED');
    expect(orderKey('name', false)).toBe('PREPARATION_LIST_ORDER_AZ');
    expect(orderKey('name', true)).toBe('PREPARATION_LIST_ORDER_ZA');
    expect(orderKey('style', true)).toBe('PREPARATION_LIST_ORDER_STYLE_BACK');
    expect(orderKey('brews', false)).toBe('PREPARATION_LIST_ORDER_MOST');
    expect(orderKey('brews', true)).toBe('PREPARATION_LIST_ORDER_FEWEST');
  });
});

describe('the stored sort of the list', () => {
  const AFTER = PREPARATION_SORT_AFTER;
  const ORDER = PREPARATION_SORT_ORDER;

  it('reads the sort stored before: by name, by type as by style, else used last first', () => {
    expect(
      listSortOf({ sort_after: AFTER.NAME, sort_order: ORDER.DESCENDING }),
    ).toEqual({ sort: 'name', reversed: true });
    expect(
      listSortOf({ sort_after: AFTER.TYPE, sort_order: ORDER.ASCENDING }),
    ).toEqual({ sort: 'style', reversed: false });
    expect(
      listSortOf({ sort_after: AFTER.UNKNOWN, sort_order: ORDER.UNKNOWN }),
    ).toEqual({ sort: 'lastUsed', reversed: false });
    expect(listSortOf(undefined)).toEqual({
      sort: 'lastUsed',
      reversed: false,
    });
  });

  it('stores every sort so that it reads back the same', () => {
    for (const sort of ['lastUsed', 'name', 'style', 'brews'] as const) {
      for (const reversed of [false, true]) {
        expect(listSortOf(storedSortOf({ sort, reversed }))).toEqual({
          sort,
          reversed,
        });
      }
    }
  });

  it('stores used last first as no sort, which the choosers read as stored order', () => {
    expect(storedSortOf({ sort: 'lastUsed', reversed: false })).toEqual({
      sort_after: AFTER.UNKNOWN,
      sort_order: ORDER.UNKNOWN,
    });
    expect(storedSortOf({ sort: 'lastUsed', reversed: true })).toEqual({
      sort_after: AFTER.UNKNOWN,
      sort_order: ORDER.DESCENDING,
    });
  });
});
