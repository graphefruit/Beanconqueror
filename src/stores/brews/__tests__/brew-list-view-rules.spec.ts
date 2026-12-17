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

    it('heads only the current brews, not the archived hits of a search', () => {
      const view = brewListView(
        {
          open: [brewAt('b1', '2026-12-14')],
          archive: [brewAt('a1', '2026-12-14')],
        },
        counts,
        'ki',
        'active',
        true,
      );
      const rows = brewListRows(view, 'ki', 'active', true, false, true);
      expect(shown(rows)).toEqual([
        '[month first, day 1] b1 time',
        'archive-head',
        'a1',
      ]);
    });
  });

  describe('brewListView', () => {
    it('shows the current brews and counts the archived ones that match', () => {
      const view = brewListView({ open, archive }, counts, '', 'active', true);
      expect(view.items).toEqual(open);
      expect(view.archiveHits).toEqual([]);
      expect(view.archived).toBe(1);
      expect(view.shown).toBe(2);
      expect(view.total).toBe(8);
    });

    it('lists the archived hits of a search apart', () => {
      const view = brewListView(
        { open, archive },
        counts,
        'ki',
        'active',
        true,
      );
      expect(view.archiveHits).toEqual(archive);
      expect(view.shown).toBe(3);
    });

    it('shows only the archive while it is chosen', () => {
      const view = brewListView(
        { open, archive },
        counts,
        'ki',
        'archive',
        true,
      );
      expect(view.items).toEqual(archive);
      expect(view.archiveHits).toEqual([]);
    });

    it('leaves the archive out where the settings hide it', () => {
      const view = brewListView(
        { open, archive },
        counts,
        'ki',
        'active',
        false,
      );
      expect(view.archiveHits).toEqual([]);
      expect(view.archived).toBe(0);
      expect(view.total).toBe(5);
    });
  });

  describe('brewListRows', () => {
    it('ends the current brews with the archive row, counted with the filters', () => {
      const view = brewListView({ open, archive }, counts, '', 'active', true);
      expect(
        brewListRows(view, '', 'active', true, false).map((one) => one.kind),
      ).toEqual(['card', 'card', 'archiveRow']);
      expect(brewListRows(view, '', 'active', true, false)[2]).toEqual(
        jasmine.objectContaining({ count: 1 }),
      );
    });

    it('puts the archived hits of a search under their head', () => {
      const view = brewListView(
        { open, archive },
        counts,
        'ki',
        'active',
        true,
      );
      const rows = brewListRows(view, 'ki', 'active', true, false);
      expect(rows.map((one) => one.key)).toEqual([
        'o1',
        'o2',
        'archive-head',
        'a1',
      ]);
    });

    it('leaves the archive to the empty list where filters leave no current brew', () => {
      const none = brewListView(
        { open: [], archive },
        counts,
        '',
        'active',
        true,
      );
      expect(brewListRows(none, '', 'active', true, true)).toEqual([]);
      expect(brewListRows(none, '', 'active', true, false).length).toBe(1);
    });

    it('has no archive row without archived matches or with the archive hidden', () => {
      const none = brewListView(
        { open, archive: [] },
        counts,
        '',
        'active',
        true,
      );
      expect(brewListRows(none, '', 'active', true, false).length).toBe(2);
      const hidden = brewListView(
        { open, archive },
        counts,
        '',
        'active',
        false,
      );
      expect(brewListRows(hidden, '', 'active', false, false).length).toBe(2);
    });
  });

  describe('brewFilterCount', () => {
    it('counts every value once, as the chips show them', () => {
      expect(brewFilterCount(filter(), 'active', 5)).toBe(0);
      expect(
        brewFilterCount(
          filter({ bean: ['b1', 'b2'], favourite: true, chart_data: true }),
          'archive',
          5,
        ),
      ).toBe(5);
    });

    it('counts a rating range only when it narrows', () => {
      expect(
        brewFilterCount(
          filter({ rating: { lower: -1, upper: 5 } }),
          'active',
          5,
        ),
      ).toBe(0);
      expect(
        brewFilterCount(
          filter({ rating: { lower: 3, upper: 5 } }),
          'active',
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
        'archive',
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
        brewFilterValues(filter(values), 'active', 5).map((one) => one.key);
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
      expect(brewFilterValues(old, 'active', 5)).toEqual([]);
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
      const next = withoutBrewFilterValue(set, 'archive', 5, 'bean:b1');
      expect(next.filter).toEqual({ ...set, bean: ['b2'] });
      expect(next.show).toBe('archive');
      expect(
        withoutBrewFilterValue(set, 'active', 5, 'state:best_brew').filter,
      ).toEqual({ ...set, best_brew: false });
      expect(
        withoutBrewFilterValue(set, 'active', 5, 'rating').filter.rating,
      ).toEqual({ lower: -1, upper: 5 });
    });

    it('leaves the archive by its chip', () => {
      const next = withoutBrewFilterValue(set, 'archive', 5, 'state:archive');
      expect(next).toEqual({ filter: set, show: 'active' });
    });

    it('drops the tools with the last method', () => {
      const next = withoutBrewFilterValue(
        set,
        'active',
        5,
        'method_of_preparation:p1',
      ).filter;
      expect(next.method_of_preparation).toEqual([]);
      expect(next.method_of_preparation_tools).toEqual([]);
    });

    it('keeps the filter for a chip it does not know, and does not change it', () => {
      const next = withoutBrewFilterValue(set, 'active', 5, 'mill:gone');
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
      const state = toBrewFilterState(stored, sort, 'archive', 5);
      expect(state.sort).toBe(BREW_SORT_AFTER.BEAN_NAME);
      // Names run from A to Z unless reversed.
      expect(state.reversed).toBeTrue();
      // The archive is a part of its own; the states narrow within it.
      expect(state.only).toEqual(['favourite', 'best_brew', 'chart_data']);
      expect(state.segment).toBe('archive');
      expect(state.range).toEqual({ lower: 3, upper: 5 });
      expect(fromBrewFilterState(state, 5)).toEqual({
        filter: stored,
        sort,
        show: 'archive',
      });
    });

    it('sorts the newest and the best first unless reversed', () => {
      const newest = toBrewFilterState(
        filter(),
        {
          sort_after: BREW_SORT_AFTER.BREW_DATE,
          sort_order: BREW_SORT_ORDER.DESCENDING,
        },
        'active',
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
        'active',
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

    it('shows the rating as a range from 0, which stores the whole scale', () => {
      const state = toBrewFilterState(filter(), sort, 'active', 5);
      expect(state.segment).toBe('open');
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
      expect(fromBrewFilterState(state, 5).show).toBe('active');
      // Without a range the sheet keeps the whole scale of the settings.
      expect(
        fromBrewFilterState({ ...state, range: undefined }, 10).filter.rating,
      ).toEqual({ lower: -1, upper: 10 });
    });
  });
});
