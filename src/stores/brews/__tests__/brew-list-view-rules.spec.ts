import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../enums/brews/brewSortOrder';
import { IBrewPageFilter } from '../../../interfaces/brew/iBrewPageFilter';
import { BrewListRow, filterAndSort, toListRows } from '../brew-list-rules';
import {
  brewFilterCount,
  brewFilterValues,
  brewListRows,
  brewListView,
  BrewRow,
  defaultBrewFilter,
  fromBrewFilterState,
  toBrewFilterState,
  withDayHeads,
  withoutBrewFilterValue,
  withSuggestion,
} from '../brew-list-view-rules';

function row(key: string): BrewListRow {
  return { key, uuid: key } as BrewListRow;
}

const open = [row('o1'), row('o2')];
const archive = [row('a1')];
const counts = { open: 5, archive: 3 };

function filter(values: Partial<IBrewPageFilter> = {}): IBrewPageFilter {
  return { ...defaultBrewFilter(5), ...values };
}

/** A stored brew made at noon of `date` ("2026-12-14"), or with `stamp` as stored. */
function brewAt(
  key: string,
  date: string | undefined,
  stamp?: unknown,
): BrewListRow {
  const stored = {
    config: {
      uuid: key,
      unix_timestamp:
        date === undefined
          ? stamp
          : new Date(`${date}T12:00:00`).getTime() / 1000,
    },
  };
  return { ...toListRows([stored])[0], key };
}

describe('brew-list-view-rules', () => {
  describe('withDayHeads', () => {
    /** Each row; the first card of a day with its heads in brackets. */
    const shown = (rows: readonly BrewRow[]) =>
      rows.map((one) => {
        if (one.kind !== 'card') {
          return one.key;
        }
        const heads = one.heads;
        const month = heads?.month
          ? `month${heads.month.first ? ' first' : ''}, `
          : '';
        return `${heads ? `[${month}day ${heads.count}] ` : ''}${one.key}${
          one.timeOnly ? ' time' : ''
        }`;
      });

    it('heads each day with its count and each change of month in the first card of the day, the first month only read out', () => {
      const rows = [
        brewAt('b1', '2026-12-14'),
        brewAt('b2', '2026-12-14'),
        brewAt('b3', '2026-12-13'),
        brewAt('b4', '2026-11-30'),
      ];
      const headed = withDayHeads(rows);
      expect(shown(headed)).toEqual([
        '[month first, day 2] b1 time',
        'b2 time',
        '[day 1] b3 time',
        '[month, day 1] b4 time',
      ]);
      expect(headed[0].heads?.at).toBe(rows[0].time);
      // The list keeps one row per brew.
      expect(headed.length).toBe(rows.length);
    });

    for (const order of [
      BREW_SORT_ORDER.DESCENDING,
      BREW_SORT_ORDER.ASCENDING,
    ]) {
      it(`gives every row its own key and each day one head with brews without a time, ${order}`, () => {
        const sorted = filterAndSort(
          [
            brewAt('a1', '2026-12-14'),
            brewAt('none', undefined, undefined),
            brewAt('b', '2026-12-13'),
            brewAt('text', undefined, 'gestern'),
            brewAt('a2', '2026-12-14'),
          ],
          filter(),
          { sort_after: BREW_SORT_AFTER.BREW_DATE, sort_order: order },
          { beans: new Map(), mills: new Map(), preparations: new Map() },
        );
        const rows = withDayHeads(sorted);
        const keys = rows.map((one) => one.key);
        expect(new Set(keys).size).toBe(keys.length);
        // Without a time: last, without a head, with their date.
        expect(shown(rows).slice(-2)).toEqual(['none', 'text']);
        expect(rows.filter((one) => one.heads).length).toBe(2);
        expect(rows.find((one) => one.heads?.count === 2)).toBeDefined();
      });
    }

    it('heads the days within each state, under the head of the state', () => {
      const view = brewListView(
        {
          open: [brewAt('b1', '2026-12-14')],
          archive: [brewAt('a1', '2026-12-14'), brewAt('a2', '2026-12-14')],
        },
        counts,
        'ki',
        ['open'],
        true,
      );
      const rows = brewListRows(view, false, true);
      expect(shown(rows)).toEqual([
        '[month first, day 1] b1 time',
        '[month first, day 2] a1 time',
        'a2 time',
      ]);
      expect(rows.map((one) => one.kind === 'card' && one.head)).toEqual([
        { state: 'open', count: 1 },
        { state: 'archive', count: 2 },
        undefined,
      ]);
    });
  });

  describe('brewListView', () => {
    it('shows the open brews and counts the archived ones that match', () => {
      const view = brewListView({ open, archive }, counts, '', ['open'], true);
      expect(view.items).toEqual({ open, archive: [] });
      expect(view.archived).toBe(1);
      expect(view.shown).toBe(2);
      expect(view.total).toBe(8);
    });

    it('finds over both states with a search', () => {
      const view = brewListView(
        { open, archive },
        counts,
        'ki',
        ['open'],
        true,
      );
      expect(view.items).toEqual({ open, archive });
      expect(view.archived).toBe(0);
      expect(view.shown).toBe(3);
    });

    it('shows the states ticked, the archive alone too', () => {
      const only = brewListView(
        { open, archive },
        counts,
        '',
        ['archive'],
        true,
      );
      expect(only.items).toEqual({ open: [], archive });
      expect(only.archived).toBe(0);
      const both = brewListView(
        { open, archive },
        counts,
        '',
        ['open', 'archive'],
        true,
      );
      expect(both.items).toEqual({ open, archive });
      expect(both.shown).toBe(3);
    });

    it('leaves the archive out where the settings hide it', () => {
      const view = brewListView(
        { open, archive },
        counts,
        'ki',
        ['open', 'archive'],
        false,
      );
      expect(view.items).toEqual({ open, archive: [] });
      expect(view.archived).toBe(0);
      expect(view.total).toBe(5);
    });
  });

  describe('brewListRows', () => {
    it('ends the open brews with the archive row, counted with the filters', () => {
      const view = brewListView({ open, archive }, counts, '', ['open'], true);
      const rows = brewListRows(view, false);
      expect(rows.map((one) => one.kind)).toEqual([
        'card',
        'card',
        'archiveRow',
      ]);
      expect(rows[2]).toEqual(jasmine.objectContaining({ count: 1 }));
    });

    it('heads each state while both show, without the archive row', () => {
      for (const query of ['', 'ki']) {
        const view = brewListView(
          { open, archive },
          counts,
          query,
          query ? ['open'] : ['open', 'archive'],
          true,
        );
        const rows = brewListRows(view, false);
        expect(rows.map((one) => one.key)).toEqual(['o1', 'o2', 'a1']);
        expect(rows.map((one) => one.kind === 'card' && one.head)).toEqual([
          { state: 'open', count: 2 },
          undefined,
          { state: 'archive', count: 1 },
        ]);
      }
    });

    it('has no head with brews of one state only', () => {
      const view = brewListView(
        { open: [], archive },
        counts,
        '',
        ['open', 'archive'],
        true,
      );
      const rows = brewListRows(view, false);
      expect(rows.map((one) => one.kind === 'card' && one.head)).toEqual([
        undefined,
      ]);
    });

    it('leaves the archive to the empty list where filters leave no open brew', () => {
      const none = brewListView(
        { open: [], archive },
        counts,
        '',
        ['open'],
        true,
      );
      expect(brewListRows(none, true)).toEqual([]);
      expect(brewListRows(none, false).length).toBe(1);
    });

    it('has no archive row without archived matches or with the archive hidden', () => {
      const none = brewListView(
        { open, archive: [] },
        counts,
        '',
        ['open'],
        true,
      );
      expect(brewListRows(none, false).length).toBe(2);
      const hidden = brewListView(
        { open, archive },
        counts,
        '',
        ['open'],
        false,
      );
      expect(brewListRows(hidden, false).length).toBe(2);
    });
  });

  describe('brewFilterCount', () => {
    it('counts every value once, as the chips show them', () => {
      expect(brewFilterCount(filter(), ['open'], 5)).toBe(0);
      expect(
        brewFilterCount(
          filter({ bean: ['b1', 'b2'], favourite: true, chart_data: true }),
          ['archive'],
          5,
        ),
      ).toBe(5);
      // Both states: each a chip, as with the beans.
      expect(brewFilterCount(filter(), ['open', 'archive'], 5)).toBe(2);
    });

    it('counts a rating range only when it narrows', () => {
      expect(
        brewFilterCount(
          filter({ rating: { lower: -1, upper: 5 } }),
          ['open'],
          5,
        ),
      ).toBe(0);
      expect(
        brewFilterCount(
          filter({ rating: { lower: 3, upper: 5 } }),
          ['open'],
          5,
        ),
      ).toBe(1);
    });
  });

  describe('brewFilterValues', () => {
    it('gives a chip to each state, each value and the rating range', () => {
      const values = brewFilterValues(
        filter({
          favourite: true,
          bean: ['b1', 'b2', 'b1'],
          mill: ['m1'],
          rating: { lower: 3, upper: 5 },
        }),
        ['archive'],
        5,
      );
      expect(values.map((one) => one.key)).toEqual([
        'state:favourite',
        'state:archive',
        'bean:b1',
        'bean:b2',
        'mill:m1',
        'rating',
      ]);
      expect(values[2]).toEqual({ key: 'bean:b1', kind: 'bean', value: 'b1' });
    });

    it('shows tools only with a method, as only then they narrow', () => {
      const keys = (values: Partial<IBrewPageFilter>) =>
        brewFilterValues(filter(values), ['open'], 5).map((one) => one.key);
      expect(keys({ method_of_preparation_tools: ['t1'] })).toEqual([]);
      expect(
        keys({
          method_of_preparation: ['p1'],
          method_of_preparation_tools: ['t1'],
        }),
      ).toEqual(['method_of_preparation:p1', 'method_of_preparation_tools:t1']);
    });

    it('reads a stored filter of before without pressure profiles', () => {
      const old = { ...filter(), profiles: undefined };
      expect(brewFilterValues(old, [], 5)).toEqual([]);
    });
  });

  describe('withoutBrewFilterValue', () => {
    const set = filter({
      favourite: true,
      best_brew: true,
      bean: ['b1', 'b2'],
      method_of_preparation: ['p1'],
      method_of_preparation_tools: ['t1'],
      rating: { lower: 3, upper: 5 },
    });

    it('removes only the value of the chip', () => {
      const next = withoutBrewFilterValue(set, ['archive'], 5, 'bean:b1');
      expect(next.filter).toEqual({ ...set, bean: ['b2'] });
      expect(next.states).toEqual(['archive']);
      expect(
        withoutBrewFilterValue(set, ['open'], 5, 'state:best_brew').filter,
      ).toEqual({ ...set, best_brew: false });
      expect(
        withoutBrewFilterValue(set, ['open'], 5, 'rating').filter.rating,
      ).toEqual({ lower: -1, upper: 5 });
    });

    it('takes a state away by its chip, back to the open brews after the last', () => {
      expect(
        withoutBrewFilterValue(set, ['archive'], 5, 'state:archive'),
      ).toEqual({ filter: set, states: ['open'] });
      expect(
        withoutBrewFilterValue(set, ['open', 'archive'], 5, 'state:open')
          .states,
      ).toEqual(['archive']);
    });

    it('drops the tools with the last method', () => {
      const next = withoutBrewFilterValue(
        set,
        ['open'],
        5,
        'method_of_preparation:p1',
      ).filter;
      expect(next.method_of_preparation).toEqual([]);
      expect(next.method_of_preparation_tools).toEqual([]);
    });

    it('keeps the filter for a chip it does not know, and does not change it', () => {
      const next = withoutBrewFilterValue(set, ['open'], 5, 'mill:gone');
      expect(next.filter).toEqual(set);
      expect(next.filter).not.toBe(set);
    });
  });

  describe('withSuggestion', () => {
    it('adds the values of a suggestion to the filter of its field once', () => {
      const next = withSuggestion(filter({ bean: ['b1'] }), 'bean', [
        'b1',
        'b2',
      ]);
      expect(next.bean).toEqual(['b1', 'b2']);
      expect(withSuggestion(filter(), 'mill', ['m1']).mill).toEqual(['m1']);
    });
  });

  describe('filter state of the sheet', () => {
    const sort = {
      sort_after: BREW_SORT_AFTER.BEAN_NAME,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    };

    it('reads the stored filter and sort into the sheet and back', () => {
      const stored = filter({
        bean: ['b1'],
        method_of_preparation: ['p1'],
        method_of_preparation_tools: ['t1'],
        mill: ['m1'],
        water: ['w1'],
        profiles: ['Lever'],
        favourite: true,
        best_brew: true,
        chart_data: true,
        rating: { lower: 3, upper: 5 },
      });
      const state = toBrewFilterState(stored, sort, ['open', 'archive'], 5);
      expect(state.sort).toBe(BREW_SORT_AFTER.BEAN_NAME);
      // Names run from A to Z unless reversed.
      expect(state.reversed).toBeTrue();
      // The states shown together; the others narrow within them.
      expect(state.only).toEqual(['favourite', 'best_brew', 'chart_data']);
      expect(state.show).toEqual(['open', 'archive']);
      expect(state.range).toEqual({ lower: 3, upper: 5 });
      expect(fromBrewFilterState(state, 5)).toEqual({
        filter: stored,
        sort,
        states: ['open', 'archive'],
      });
    });

    it('sorts the newest and the best first unless reversed', () => {
      const newest = toBrewFilterState(
        filter(),
        {
          sort_after: BREW_SORT_AFTER.BREW_DATE,
          sort_order: BREW_SORT_ORDER.DESCENDING,
        },
        ['open'],
        5,
      );
      expect(newest.reversed).toBeFalse();
      expect(
        fromBrewFilterState({ ...newest, sort: BREW_SORT_AFTER.RATING }, 5)
          .sort,
      ).toEqual({
        sort_after: BREW_SORT_AFTER.RATING,
        sort_order: BREW_SORT_ORDER.DESCENDING,
      });
    });

    it('brings the methods of tools chosen alone, and drops tools of no method', () => {
      const state = toBrewFilterState(
        filter({ method_of_preparation_tools: ['t1', 't2', 'gone'] }),
        sort,
        ['open'],
        5,
      );
      const methods = new Map([
        ['t1', 'p1'],
        ['t2', 'p1'],
      ]);
      const methodOf = (tool: string) => methods.get(tool);
      const chosen = fromBrewFilterState(state, 5, methodOf).filter;
      expect(chosen.method_of_preparation).toEqual(['p1']);
      expect(chosen.method_of_preparation_tools).toEqual(['t1', 't2', 'gone']);
      expect(
        fromBrewFilterState(state, 5).filter.method_of_preparation_tools,
      ).toEqual([]);
    });

    it('keeps a stored rating range within a scale lowered since', () => {
      const state = toBrewFilterState(
        filter({ rating: { lower: 7, upper: 10 } }),
        sort,
        ['open'],
        5,
      );
      expect(state.range).toEqual({ lower: 5, upper: 5 });
      const whole = toBrewFilterState(
        filter({ rating: { lower: -1, upper: 10 } }),
        sort,
        ['open'],
        5,
      );
      // The whole scale stays the whole scale: nothing to reset.
      expect(whole.range).toEqual({ lower: 0, upper: 5 });
      expect(fromBrewFilterState(whole, 5).filter.rating).toEqual({
        lower: -1,
        upper: 5,
      });
    });

    it('shows the rating as a range from 0, which stores the whole scale', () => {
      const state = toBrewFilterState(filter(), sort, ['open'], 5);
      expect(state.show).toEqual(['open']);
      expect(state.range).toEqual({ lower: 0, upper: 5 });
      // 0 below takes the unrated brews along, as -1 stored did.
      expect(fromBrewFilterState(state, 5).filter.rating).toEqual({
        lower: -1,
        upper: 5,
      });
      expect(
        fromBrewFilterState({ ...state, range: { lower: 2.5, upper: 4 } }, 5)
          .filter.rating,
      ).toEqual({ lower: 2.5, upper: 4 });
      expect(fromBrewFilterState(state, 5).states).toEqual(['open']);
      // The archive where the settings hide it falls back to the open brews.
      expect(
        fromBrewFilterState({ ...state, show: ['archive'] }, 5, undefined, [
          'open',
        ]).states,
      ).toEqual(['open']);
      // Without a range the sheet keeps the whole scale of the settings.
      expect(
        fromBrewFilterState({ ...state, range: undefined }, 10).filter.rating,
      ).toEqual({ lower: -1, upper: 10 });
    });
  });
});
