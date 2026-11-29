import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { ROASTS_ENUM } from '../../../enums/beans/roasts';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import {
  hasUnwrappedData,
  rankingBars,
  storedName,
  UnwrappedBean,
  unwrappedStats,
  unwrappedYears,
} from '../unwrapped-rules';

describe('unwrapped rules', () => {
  let beans: Bean[];
  let brews: Brew[];
  let beanByUuid: (uuid: string) => UnwrappedBean | undefined;

  function recap(year: number) {
    return unwrappedStats(year, {
      beans,
      brews: () => brews,
      preparationName: (uuid) => `Preparation ${uuid}`,
      millName: (uuid) => `Grinder ${uuid}`,
      bean: (uuid) => beanByUuid(uuid),
    });
  }

  beforeEach(() => {
    beans = [];
    brews = [];
    beanByUuid = (uuid) => beans.find((bean) => bean.config.uuid === uuid);
  });

  describe('unwrappedYears', () => {
    it('should return unique descending years from beans buyDate and roastingDate', () => {
      const b0 = new Bean();
      b0.buyDate = '2026-02-01T00:00:00.000Z';

      const b1 = new Bean();
      b1.buyDate = '2025-03-01T00:00:00.000Z';

      const b2 = new Bean();
      b2.roastingDate = '2024-11-01T00:00:00.000Z';

      const b3 = new Bean();
      b3.buyDate = '2025-06-15T00:00:00.000Z';

      const b4 = new Bean(); // No dates

      beans = [b0, b1, b2, b3, b4];

      expect(unwrappedYears(beans)).toEqual([2026, 2025, 2024]);
    });

    it('should read the year in local time and skip unparsable dates', () => {
      const dateOnly = new Bean();
      dateOnly.buyDate = '2027-01-01';
      const withOffset = new Bean();
      withOffset.buyDate = '2028-12-31T23:30:00+14:00';
      const yearOnly = new Bean();
      yearOnly.buyDate = '2029';
      const yearAndMonth = new Bean();
      yearAndMonth.buyDate = '2030-01';
      const invalid = new Bean();
      invalid.buyDate = 'not a date';
      beans = [dateOnly, withOffset, yearOnly, yearAndMonth, invalid];

      // 2028-12-31T09:30Z is still 2028 in every time zone from UTC-12 to UTC+14.
      expect(unwrappedYears(beans)).toEqual([2030, 2029, 2028, 2027]);
    });
  });

  describe('hasUnwrappedData', () => {
    it('should find a bean of the year by buy or roasting date without reading brews', () => {
      const roasted = new Bean();
      roasted.roastingDate = '2026-05-01';
      const bought = new Bean();
      bought.buyDate = '2025-12-01';
      bought.roastingDate = '2026-11-20';
      beans = [new Bean(), bought, roasted];

      expect(hasUnwrappedData(beans, 2026)).toBeTrue();
      expect(hasUnwrappedData(beans, 2025)).toBeTrue();
      expect(hasUnwrappedData(beans, 2024)).toBeFalse();
    });

    it('should agree with unwrappedStats', () => {
      const bean = new Bean();
      bean.buyDate = '2026-03-01';
      beans = [bean];
      brews = [];

      for (const year of [2025, 2026]) {
        expect(hasUnwrappedData(beans, year)).toBe(recap(year) !== null);
      }
    });
  });

  describe('unwrappedStats with frozen beans', () => {
    it('should deduplicate frozen beans with the same frozenGroupId for totalBeans and metadata', () => {
      // Bean 1: normal, unfrozen
      const bean1 = new Bean();
      bean1.config.uuid = 'uuid-bean-1';
      bean1.name = 'Colombia Supremo';
      bean1.buyDate = '2026-01-10T00:00:00.000Z';
      bean1.roaster = 'Roaster A';
      bean1.roast = ROASTS_ENUM.CITY_ROAST;
      bean1.weight = 250;
      bean1.cost = 15;
      bean1.bean_information = [
        {
          country: 'Colombia',
          processing: 'Washed',
          variety: 'Castillo',
        } as IBeanInformation,
      ];

      // Bean 2: split into 3 frozen portions with frozenGroupId 'frozen-group-1'
      const frozenBag1 = new Bean();
      frozenBag1.config.uuid = 'uuid-frozen-bag-1';
      frozenBag1.name = 'Ethiopia Yirgacheffe';
      frozenBag1.buyDate = '2026-02-15T00:00:00.000Z';
      frozenBag1.frozenGroupId = 'frozen-group-1';
      frozenBag1.roaster = 'Roaster B';
      frozenBag1.roast = ROASTS_ENUM.CINNAMON_ROAST;
      frozenBag1.weight = 100;
      frozenBag1.cost = 10;
      frozenBag1.bean_information = [
        {
          country: 'Ethiopia',
          processing: 'Natural',
          variety: 'Heirloom',
        } as IBeanInformation,
      ];

      const frozenBag2 = new Bean();
      frozenBag2.config.uuid = 'uuid-frozen-bag-2';
      frozenBag2.name = 'Ethiopia Yirgacheffe';
      frozenBag2.buyDate = '2026-02-15T00:00:00.000Z';
      frozenBag2.frozenGroupId = 'frozen-group-1';
      frozenBag2.roaster = 'Roaster B';
      frozenBag2.roast = ROASTS_ENUM.CINNAMON_ROAST;
      frozenBag2.weight = 100;
      frozenBag2.cost = 10;
      frozenBag2.bean_information = [
        {
          country: 'Ethiopia',
          processing: 'Natural',
          variety: 'Heirloom',
        } as IBeanInformation,
      ];

      const frozenBag3 = new Bean();
      frozenBag3.config.uuid = 'uuid-frozen-bag-3';
      frozenBag3.name = 'Ethiopia Yirgacheffe';
      frozenBag3.buyDate = '2026-02-15T00:00:00.000Z';
      frozenBag3.frozenGroupId = 'frozen-group-1';
      frozenBag3.roaster = 'Roaster B';
      frozenBag3.roast = ROASTS_ENUM.CINNAMON_ROAST;
      frozenBag3.weight = 50;
      frozenBag3.cost = 5;
      frozenBag3.bean_information = [
        {
          country: 'Ethiopia',
          processing: 'Natural',
          variety: 'Heirloom',
        } as IBeanInformation,
      ];

      beans = [bean1, frozenBag1, frozenBag2, frozenBag3];
      brews = [];

      const stats = recap(2026);
      expect(stats).not.toBeNull();

      // Total beans should be 2: bean1 + the single master group 'frozen-group-1'
      expect(stats.totalBeans).toBe(2);

      // Total weight: 250 (bean1) + (100 + 100 + 50) = 500
      expect(stats.totalWeight).toBe(500);

      // Total cost: 15 (bean1) + (10 + 10 + 5) = 40
      expect(stats.totalCost).toBe(40);

      // Ethiopia: 25 / 250 * 1000 = 100/kg, Colombia: 15 / 250 * 1000 = 60/kg
      expect(stats.mostExpensiveBean).not.toBeNull();
      expect(stats.mostExpensiveBean.name).toBe('Ethiopia Yirgacheffe');
      expect(stats.mostExpensiveBean.costPerKg).toBe(100);
      expect(frozenBag1.cost).toBe(10);
      expect(frozenBag1.weight).toBe(100);

      // Top countries: Ethiopia should count ONCE (1), Colombia count ONCE (1)
      expect(stats.topCountries.length).toBe(2);
      expect(
        stats.topCountries.find((c) => c.country === 'Ethiopia').count,
      ).toBe(1);
      expect(
        stats.topCountries.find((c) => c.country === 'Colombia').count,
      ).toBe(1);

      // Top roasters: Roaster A (1), Roaster B (1)
      expect(stats.topRoasters.length).toBe(2);
      expect(
        stats.topRoasters.find((r) => r.roaster === 'Roaster B').count,
      ).toBe(1);
    });

    it('should aggregate brew ratings from multiple frozen bags of the same coffee for bestRatedBean', () => {
      const frozenBag1 = new Bean();
      frozenBag1.config.uuid = 'bag-1';
      frozenBag1.name = 'Kenya Nyeri';
      frozenBag1.roaster = 'Specialty Roasters';
      frozenBag1.buyDate = '2026-01-01T00:00:00.000Z';
      frozenBag1.frozenGroupId = 'frozen-kenya';

      const frozenBag2 = new Bean();
      frozenBag2.config.uuid = 'bag-2';
      frozenBag2.name = 'Kenya Nyeri';
      frozenBag2.roaster = 'Specialty Roasters';
      frozenBag2.buyDate = '2026-01-01T00:00:00.000Z';
      frozenBag2.frozenGroupId = 'frozen-kenya';

      beans = [frozenBag1, frozenBag2];
      beanByUuid = (uuid: string) => {
        if (uuid === 'bag-1') return frozenBag1;
        if (uuid === 'bag-2') return frozenBag2;
        return undefined;
      };

      const brew1 = new Brew();
      brew1.config.unix_timestamp = 1768474800; // 2026
      brew1.bean = 'bag-1';
      brew1.rating = 5;

      const brew2 = new Brew();
      brew2.config.unix_timestamp = 1768561200; // 2026
      brew2.bean = 'bag-2';
      brew2.rating = 4;

      brews = [brew1, brew2];

      const stats = recap(2026);
      expect(stats).not.toBeNull();
      expect(stats.bestRatedBean).not.toBeNull();
      expect(stats.bestRatedBean.name).toBe('Kenya Nyeri');
      expect(stats.bestRatedBean.rating).toBe(4.5);
    });

    describe('most expensive bean by price per kg', () => {
      function createBean(name: string, cost: number, weight: number): Bean {
        const bean = new Bean();
        bean.config.uuid = name;
        bean.name = name;
        bean.buyDate = '2026-01-10T00:00:00.000Z';
        bean.cost = cost;
        bean.weight = weight;
        return bean;
      }

      beforeEach(() => {
        brews = [];
      });

      it('should rank by price per kg rather than total bag cost', () => {
        beans = [
          createBean('Ursprung', 50, 1000),
          createBean('Specialty', 75, 250),
          createBean('Higher bag price', 100, 1000),
        ];

        const stats = recap(2026);

        expect(stats.mostExpensiveBean).toEqual({
          name: 'Specialty',
          costPerKg: 300,
        });
        expect(stats.totalCost).toBe(225);
        expect(stats.totalWeight).toBe(2250);
      });

      it('should use combined cost and weight of frozen, thawed and archived portions', () => {
        const frozen = createBean('Frozen portion', 10, 100);
        frozen.frozenGroupId = 'shared-coffee';
        frozen.frozenDate = '2026-02-01T00:00:00.000Z';

        const thawed = createBean('Thawed portion', 20, 100);
        thawed.frozenGroupId = 'shared-coffee';
        thawed.frozenDate = frozen.frozenDate;
        thawed.unfrozenDate = '2026-03-01T00:00:00.000Z';

        const archived = createBean('Archived remainder', 10, 50);
        archived.frozenGroupId = 'shared-coffee';
        archived.finished = true;

        // The group costs 160/kg, although individual portions cost up to 200/kg.
        beans = [frozen, thawed, archived, createBean('Winner', 43.75, 250)];

        const stats = recap(2026);

        expect(stats.mostExpensiveBean).toEqual({
          name: 'Winner',
          costPerKg: 175,
        });
        expect(stats.totalBeans).toBe(2);
        expect(stats.totalCost).toBe(83.75);
        expect(stats.totalWeight).toBe(500);
      });

      it('should compare unrounded prices per kg', () => {
        beans = [
          createBean('Lower price', 10, 300),
          createBean('Higher price', 10.0001, 300),
        ];

        expect(recap(2026).mostExpensiveBean.name).toBe('Higher price');
      });

      it('should keep the purchase year filter and roasting date fallback', () => {
        const previousYear = createBean('Previous year', 100, 100);
        previousYear.buyDate = '2025-01-10T00:00:00.000Z';
        previousYear.roastingDate = '2026-01-01T00:00:00.000Z';
        const roastDateOnly = createBean('Roast date only', 25, 250);
        roastDateOnly.buyDate = '';
        roastDateOnly.roastingDate = '2026-01-01T00:00:00.000Z';
        beans = [previousYear, roastDateOnly];

        expect(recap(2026).mostExpensiveBean).toEqual({
          name: 'Roast date only',
          costPerKg: 100,
        });
      });

      for (const [label, cost, weight] of [
        ['missing weight', 100, 0],
        ['negative weight', 100, -100],
        ['non-finite weight', 100, Infinity],
        ['invalid weight', 100, NaN],
        ['missing cost', 0, 100],
        ['negative cost', -10, 100],
        ['non-finite cost', Infinity, 100],
        ['invalid cost', NaN, 100],
      ] as const) {
        it(`should not rank a bean with ${label}`, () => {
          const invalidBean = createBean(label, cost, weight);
          const validBean = createBean('Valid', 10, 250);
          beans = [invalidBean, validBean];

          expect(recap(2026).mostExpensiveBean).toEqual({
            name: 'Valid',
            costPerKg: 40,
          });

          beans = [invalidBean];
          expect(recap(2026).mostExpensiveBean).toBeNull();
        });
      }
    });
  });

  describe('unwrappedStats brew dates', () => {
    function brewAt(local: Date): Brew {
      const brew = new Brew();
      brew.config.unix_timestamp = local.getTime() / 1000;
      return brew;
    }

    it('should assign brews to year, day and hour in local time', () => {
      const bean = new Bean();
      bean.buyDate = '2026-06-01T12:00:00.000Z';
      beans = [bean];
      brews = [
        brewAt(new Date(2025, 11, 31, 23, 59, 59)),
        brewAt(new Date(2026, 0, 1, 0, 0, 0)),
        brewAt(new Date(2026, 0, 1, 7, 15)),
        brewAt(new Date(2026, 0, 1, 7, 45)),
        brewAt(new Date(2026, 2, 9, 18, 0)),
        brewAt(new Date(2026, 11, 31, 23, 59, 59)),
        brewAt(new Date(2027, 0, 1, 0, 0, 0)),
      ];

      const stats = recap(2026);

      expect(stats.totalBrews).toBe(5);
      expect(stats.mostActiveDay).toEqual({ date: '2026-01-01', count: 3 });
      expect(stats.averageBrewsPerDay).toBe(5 / 3);
      expect(stats.mostActiveHour).toEqual({ hour: 7, count: 2 });
    });

    it('should count 8 mg of caffeine per gram of ground coffee once', () => {
      const bean = new Bean();
      bean.buyDate = '2026-06-01T12:00:00.000Z';
      beans = [bean];
      const espresso = brewAt(new Date(2026, 3, 1, 8, 0));
      espresso.grind_weight = 18;
      const filter = brewAt(new Date(2026, 3, 2, 8, 0));
      filter.grind_weight = 15;
      const withoutWeight = brewAt(new Date(2026, 3, 3, 8, 0));
      withoutWeight.grind_weight = undefined;
      brews = [espresso, filter, withoutWeight];

      const stats = recap(2026);

      expect(stats.totalCaffeine).toBeCloseTo(144 + 120, 6);
    });
  });

  describe('unwrappedStats rankings', () => {
    function beanOf(uuid: string, info: Partial<IBeanInformation>[]): Bean {
      const bean = new Bean();
      bean.config.uuid = uuid;
      bean.name = `Bean ${uuid}`;
      bean.buyDate = '2026-05-01';
      bean.bean_information = info as IBeanInformation[];
      return bean;
    }

    function brewOf(bean: string, mill: string, preparation: string): Brew {
      const brew = new Brew();
      brew.config.unix_timestamp = new Date(2026, 4, 2, 8).getTime() / 1000;
      brew.bean = bean;
      brew.mill = mill;
      brew.method_of_preparation = preparation;
      return brew;
    }

    it('should split and trim processing and varieties, and count countries once per bean', () => {
      beans = [
        beanOf('a', [
          {
            country: ' Kenya ',
            processing: 'Washed; Natural',
            variety: 'SL28, SL34|Batian',
          },
          { country: 'Kenya', processing: ' ', variety: '' },
        ]),
        beanOf('b', [{ country: '  ', processing: 'Natural' }]),
      ];

      const result = recap(2026);

      expect(result.topCountries).toEqual([{ country: 'Kenya', count: 2 }]);
      expect(result.topProcessingMethods).toEqual([
        { method: 'Natural', count: 2 },
        { method: 'Washed', count: 1 },
      ]);
      expect(result.topVarieties).toEqual([
        { variety: 'SL28', count: 1 },
        { variety: 'SL34', count: 1 },
        { variety: 'Batian', count: 1 },
      ]);
    });

    it('should rank roasters, the roast, the rating and keep the first of equal counts', () => {
      const north = beanOf('a', []);
      north.roaster = ' North ';
      north.roast = ROASTS_ENUM.CITY_ROAST;
      north.rating = 4;
      const south = beanOf('b', []);
      south.roaster = 'South';
      south.roast = ROASTS_ENUM.FRENCH_ROAST;
      south.rating = 3;
      const southAgain = beanOf('c', []);
      southAgain.roaster = 'South';
      southAgain.roast = ROASTS_ENUM.FRENCH_ROAST;
      const blank = beanOf('d', []);
      blank.roaster = '   ';
      beans = [north, south, southAgain, blank];

      const result = recap(2026);

      expect(result.topRoasters).toEqual([
        { roaster: 'South', count: 2 },
        { roaster: 'North', count: 1 },
      ]);
      expect(result.favoriteRoast).toBe(ROASTS_ENUM.FRENCH_ROAST.toString());
      expect(result.averageRating).toBe(3.5);
    });

    it('should rank methods, grinders and beans by their brews, skipping unknown names', () => {
      beans = [beanOf('a', []), beanOf('b', [])];
      brews = [
        brewOf('a', 'm1', 'p1'),
        brewOf('b', 'm2', 'p2'),
        brewOf('b', 'm2', 'p2'),
        brewOf('gone', '', ''),
      ];

      const result = unwrappedStats(2026, {
        beans,
        brews: () => brews,
        preparationName: (uuid) => (uuid === 'p2' ? 'V60' : ''),
        millName: (uuid) => (uuid === 'm1' ? 'Comandante' : 'Niche'),
        bean: (uuid) => beans.find((bean) => bean.config.uuid === uuid),
      });

      expect(result.totalBrews).toBe(4);
      expect(result.topPreparations).toEqual([
        { preparation: 'V60', count: 2 },
      ]);
      expect(result.topGrinders).toEqual([
        { grinder: 'Niche', count: 2 },
        { grinder: 'Comandante', count: 1 },
      ]);
      expect(result.mostUsedBean).toEqual({ name: 'Bean b', count: 2 });
      expect(result.bestRatedBean).toBeNull();
    });

    it('should not read the brews for a year without beans', () => {
      beans = [beanOf('a', [])];
      const readBrews = jasmine.createSpy('brews').and.returnValue([]);

      const result = unwrappedStats(2025, {
        beans,
        brews: readBrews,
        preparationName: () => '',
        millName: () => '',
        bean: () => null,
      });

      expect(result).toBeNull();
      expect(readBrews).not.toHaveBeenCalled();
    });

    it('should leave the brew numbers empty for a year without brews', () => {
      beans = [beanOf('a', [])];

      const result = recap(2026);

      expect(result.totalBrews).toBe(0);
      expect(result.totalCaffeine).toBe(0);
      expect(result.averageBrewsPerDay).toBe(0);
      expect(result.mostActiveDay).toEqual({ date: '', count: 0 });
      expect(result.mostActiveHour).toEqual({ hour: 0, count: 0 });
      expect(result.mostUsedBean).toBeNull();
      // A new bean's roast is unknown, which counts as a roast.
      expect(result.favoriteRoast).toBe('UNKNOWN');
      expect(result.averageRating).toBe(0);
    });
  });

  describe('storedName', () => {
    const entries = [
      { name: 'Niche', config: { uuid: 'a' } },
      { name: 'Copy', config: { uuid: 'a' } },
    ];

    it('names the first stored entry with the uuid', () => {
      expect(storedName(entries, 'a', 'Not found')).toBe('Niche');
    });

    it('names the built-in Standard whatever its case', () => {
      expect(storedName(entries, 'STANDARD', 'Not found')).toBe('Standard');
    });

    it('names an unknown uuid as not found', () => {
      expect(storedName(entries, 'b', 'Not found')).toBe('Not found');
    });
  });

  describe('rankingBars', () => {
    it('gives the first ten their width in percent of the first', () => {
      const ranking = Array.from({ length: 12 }, (_, i) => ({
        country: `C${i}`,
        count: 12 - i,
      }));

      const bars = rankingBars(ranking);

      expect(bars.length).toBe(10);
      expect(bars[0]).toEqual({ country: 'C0', count: 12, width: 100 });
      expect(bars[9].width).toBe((3 / 12) * 100);
    });

    it('has no bars for an empty ranking', () => {
      expect(rankingBars([])).toEqual([]);
    });
  });
});
