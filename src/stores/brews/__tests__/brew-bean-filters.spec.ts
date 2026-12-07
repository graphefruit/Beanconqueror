import { Bean } from '../../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../enums/brews/brewSortOrder';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { IBrewPageFilter } from '../../../interfaces/brew/iBrewPageFilter';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import {
  BrewListRow,
  brewReferences,
  filterAndSort,
  matchesFilter,
  rowsOf,
  search,
  toListRows,
} from '../brew-list-rules';
import { brewTotals, ratingsByBean, toBrewFacts } from '../statistic-rules';
import { unwrappedStats } from '../unwrapped-rules';

type StoredEntry = Record<string, unknown> & {
  config: { uuid: string; unix_timestamp: number };
};

/** A + B, 9 g each, rated 4. */
function twoBeans(
  uuid: string,
  fields: Record<string, unknown> = {},
): StoredEntry {
  return {
    config: { uuid, unix_timestamp: 100 },
    bean: 'A',
    grind_weight: 18,
    bean_weight_in: 0,
    brew_quantity: 300,
    brew_beverage_quantity: 300,
    rating: 4,
    mill: 'mill',
    method_of_preparation: 'prep',
    bean_parts: [
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 9 },
    ],
    ...fields,
  };
}

function single(
  uuid: string,
  bean: string,
  fields: Record<string, unknown> = {},
): StoredEntry {
  return {
    config: { uuid, unix_timestamp: 50 },
    bean,
    grind_weight: 18,
    bean_weight_in: 0,
    brew_quantity: 300,
    brew_beverage_quantity: 300,
    rating: 2,
    mill: 'mill',
    method_of_preparation: 'prep',
    ...fields,
  };
}

const references = brewReferences(
  [
    { config: { uuid: 'A' }, name: 'Kenia', roaster: 'North', finished: false },
    {
      config: { uuid: 'B' },
      name: 'Brasil',
      roaster: 'South',
      finished: false,
    },
    { config: { uuid: 'C' }, name: 'Colombia', roaster: '', finished: false },
  ],
  [{ config: { uuid: 'mill' }, name: 'Comandante', finished: false }],
  [{ config: { uuid: 'prep' }, name: 'V60', finished: false }],
);

function beanFilter(beans: string[]): IBrewPageFilter {
  const filter = new Settings().GET_BREW_FILTER();
  filter.bean = beans;
  return filter;
}

const uuids = (rows: readonly BrewListRow[]) => rows.map((_row) => _row.uuid);

describe('filters of brews with more than one bean', () => {
  const rows = toListRows([single('a', 'A'), twoBeans('ab'), single('c', 'C')]);

  describe('brew list', () => {
    it('finds the brew of A and B with a filter on either bean', () => {
      const [, both] = rows;

      expect(matchesFilter(both, beanFilter(['B']))).toBeTrue();
      expect(matchesFilter(both, beanFilter(['A']))).toBeTrue();
      expect(matchesFilter(both, beanFilter(['C', 'B']))).toBeTrue();
      expect(matchesFilter(both, beanFilter(['C']))).toBeFalse();
    });

    it('filters single beans as before', () => {
      expect(
        uuids(rows.filter((_row) => matchesFilter(_row, beanFilter(['B'])))),
      ).toEqual(['ab']);
      expect(
        uuids(rows.filter((_row) => matchesFilter(_row, beanFilter(['A'])))),
      ).toEqual(['a', 'ab']);
    });

    it('leaves the bean of the brew alone when 8.8 changed it', () => {
      const [changed] = toListRows([twoBeans('x', { bean: 'C' })]);

      expect(matchesFilter(changed, beanFilter(['C']))).toBeTrue();
      expect(matchesFilter(changed, beanFilter(['B']))).toBeFalse();
    });

    it('finds the brew of A and B by the name, roaster or origin of B', () => {
      expect(uuids(search(rows, 'brasil', references))).toEqual(['ab']);
      expect(uuids(search(rows, 'south', references))).toEqual(['ab']);
      expect(uuids(search(rows, 'kenia', references))).toEqual(['a', 'ab']);
      expect(uuids(search(rows, 'colombia', references))).toEqual(['c']);
    });

    it('lists the brew of A and B among the brews of either bean', () => {
      expect(uuids(rowsOf(rows, 'bean', 'B'))).toEqual(['ab']);
      expect(uuids(rowsOf(rows, 'bean', 'A'))).toEqual(['ab', 'a']);
      expect(uuids(rowsOf(rows, 'mill', 'mill'))).toEqual(['ab', 'a', 'c']);
    });

    it('reads the beans the rows were built with, creating nothing per row', () => {
      const built = toListRows([single('a', 'A'), twoBeans('ab')]);
      const beansOfRow = built[1].beans;
      // A filter pass that went back to the stored brew would rebuild its
      // beans; the stored brews are out of reach here.
      const unreachable = new Proxy(
        {},
        {
          get: () => {
            throw new Error('the stored brew was read');
          },
        },
      );
      const sealed = built.map((_row) => ({ ..._row, raw: unreachable }));
      const isArray = spyOn(Array, 'isArray').and.callThrough();

      const found = filterAndSort(
        sealed,
        beanFilter(['B']),
        {
          sort_after: BREW_SORT_AFTER.BREW_DATE,
          sort_order: BREW_SORT_ORDER.DESCENDING,
        },
        references,
      );
      const searched = search(sealed, 'brasil', references);

      expect(uuids(found)).toEqual(['ab']);
      expect(uuids(searched)).toEqual(['ab']);
      expect(isArray).not.toHaveBeenCalled();
      expect(sealed[1].beans).toBe(beansOfRow);
      expect(sealed[0].beans).toBeUndefined();
    });
  });

  describe('statistics', () => {
    const facts = toBrewFacts([single('a', 'A'), twoBeans('ab')]);

    it('counts the rating of the brew of A and B for both beans', () => {
      const ratings = ratingsByBean(facts);

      expect(ratings.get('A')).toEqual({ sum: 6, count: 2 });
      expect(ratings.get('B')).toEqual({ sum: 4, count: 1 });
      expect(ratings.has('C')).toBeFalse();
    });

    it('counts no rating of 0 or none, also not for several beans', () => {
      const ratings = ratingsByBean(
        toBrewFacts([
          twoBeans('x', { rating: 0 }),
          twoBeans('y', { rating: Number.NaN }),
        ]),
      );

      expect(ratings.size).toBe(0);
    });

    it('keeps the beans of the fact only for a brew of several', () => {
      expect(facts[0].beans).toBeUndefined();
      expect(facts[1].beans).toEqual(['A', 'B']);
      expect(facts[1].bean).toBe('A');
    });

    it('adds up the total dose of the brew once', () => {
      const totals = brewTotals(facts);

      expect(totals.brews).toBe(2);
      expect(totals.grindWeight).toBe(36);
      expect(totals.groundKg).toBeCloseTo(0.036, 10);
      expect(totals.drunk).toBe(0.6);
    });

    it('keeps the ratio of the total dose', () => {
      const brewOf = (_stored: StoredEntry) => {
        const brew = new Brew();
        brew.initializeByObject(_stored as unknown as IBrew);
        spyOn(brew, 'getPreparation').and.returnValue(new Preparation());
        return brew;
      };

      expect(brewOf(twoBeans('x')).getBrewRatio()).toBe('1 / 16.67');
      expect(brewOf(twoBeans('x')).getBrewRatio()).toBe(
        brewOf(single('y', 'A')).getBrewRatio(),
      );
    });
  });

  describe('year recap', () => {
    function beanOf(uuid: string, name: string, frozenGroupId = ''): Bean {
      const bean = new Bean();
      bean.config.uuid = uuid;
      bean.name = name;
      bean.buyDate = '2026-05-01';
      bean.frozenGroupId = frozenGroupId;
      return bean;
    }

    function brewOf(stored: StoredEntry): Brew {
      const brew = new Brew();
      brew.initializeByObject(stored as unknown as IBrew);
      brew.config.unix_timestamp = new Date(2026, 4, 2, 8).getTime() / 1000;
      spyOn(brew, 'getCaffeineAmount').and.returnValue(0);
      return brew;
    }

    function recap(beans: Bean[], brews: Brew[]) {
      return unwrappedStats(2026, {
        beans,
        brews: () => brews,
        preparationName: () => '',
        millName: () => '',
        bean: (_uuid) => beans.find((_bean) => _bean.config.uuid === _uuid),
      });
    }

    it('counts the brew of A and B as a use of both beans', () => {
      const result = recap(
        [beanOf('A', 'Kenia'), beanOf('B', 'Brasil')],
        [
          brewOf(twoBeans('x', { rating: 0 })),
          brewOf(single('y', 'B', { rating: 0 })),
        ],
      );

      expect(result.totalBrews).toBe(2);
      expect(result.mostUsedBean).toEqual({ name: 'Brasil', count: 2 });
    });

    it('rates both beans of the brew of A and B', () => {
      const result = recap(
        [beanOf('A', 'Kenia'), beanOf('B', 'Brasil')],
        [
          brewOf(twoBeans('x', { rating: 5 })),
          brewOf(single('y', 'A', { rating: 1 })),
        ],
      );

      expect(result.bestRatedBean).toEqual({
        name: 'Brasil',
        rating: 5,
        roaster: '',
      });
    });

    it('counts two beans of one name or frozen bean once per brew', () => {
      const result = recap(
        [beanOf('A', 'Kenia', 'frozen'), beanOf('B', 'Kenia', 'frozen')],
        [brewOf(twoBeans('x', { rating: 3 }))],
      );

      expect(result.mostUsedBean).toEqual({ name: 'Kenia', count: 1 });
      expect(result.bestRatedBean.rating).toBe(3);
    });
  });

  describe('beans of a brew instance', () => {
    beforeEach(() => {
      BrewInstanceHelper.setEntryAmountBackToZero();
      spyOn(UIBeanStorage, 'getInstance').and.returnValue({
        getByUUID: (_uuid: string) =>
          ['A', 'B'].includes(_uuid)
            ? { config: { uuid: _uuid }, name: `Bean ${_uuid}` }
            : undefined,
      } as unknown as UIBeanStorage);
    });

    function brewOf(stored: StoredEntry): Brew {
      const brew = new Brew();
      brew.initializeByObject(stored as unknown as IBrew);
      return brew;
    }

    it('are each bean of several, in their order', () => {
      const names = brewOf(twoBeans('x'))
        .getBeans()
        .map((_bean) => _bean.name);

      expect(names).toEqual(['Bean A', 'Bean B']);
    });

    it('are the bean of a single bean, also when it is gone', () => {
      expect(brewOf(single('y', 'B')).getBeans()[0].name).toBe('Bean B');
      expect(brewOf(single('z', 'gone')).getBeans().length).toBe(1);
      expect(
        brewOf(
          twoBeans('w', {
            bean: '',
            bean_parts: [
              { bean: '', grind_weight: 9 },
              { bean: '', grind_weight: 9 },
            ],
          }),
        ).getBeans().length,
      ).toBe(1);
    });
  });
});
