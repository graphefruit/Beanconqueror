import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { EquipmentUsage } from '../../brews/brew-usage.store';
import {
  afterBack,
  DEFAULT_LIST_STATE,
  filterCount,
  isDefaultList,
  preparationList,
  PreparationListState,
  showsArchiveRow,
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
    expect(list.counts).toEqual({ active: 3, archive: 2, all: 5 });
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

  it('shows the archive or all methods', () => {
    expect(
      uuids(preparationList(PREPS, USAGE, state({ show: 'archive' })).items),
    ).toEqual(['d', 'e']);
    expect(
      preparationList(PREPS, USAGE, state({ show: 'all' })).items.length,
    ).toBe(5);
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
      state({ show: 'all', styles: [S.POUR_OVER] }),
    );

    expect(uuids(list.items)).toEqual(['a', 'e']);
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
