import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanPageSort } from '../../../interfaces/bean/iBeanPageSort';
import {
  legacyBeanEntry,
  legacyRoastedBeanEntry,
} from '../../../test-utils/legacy-bean-entries';
import { ingestBean } from '../../beans/bean.store';
import { roastIndex } from '../../roasts/roast-history-rules';
import {
  greenBeanDeleteCounts,
  greenBeanMatches,
  greenBeanStock,
  greenBeanView,
  isSortActive,
  repeatedGreenBean,
  roastedFrom,
  roastUse,
  sortedGreenBeans,
} from '../green-bean-rules';

const greenBean = (
  name: string,
  fields: Partial<{
    note: string;
    aromatics: string;
    ean_article_number: string;
    date: string;
    unix_timestamp: number;
  }> = {},
) => ({
  name,
  note: fields.note ?? '',
  aromatics: fields.aromatics ?? '',
  ean_article_number: fields.ean_article_number ?? '',
  date: fields.date ?? '',
  config: { uuid: name, unix_timestamp: fields.unix_timestamp ?? 0 },
});

const sortBy = (
  sort_after: BEAN_SORT_AFTER,
  sort_order = BEAN_SORT_ORDER.ASCENDING,
): IBeanPageSort => ({ sort_after, sort_order });

const UNSORTED = sortBy(BEAN_SORT_AFTER.UNKOWN, BEAN_SORT_ORDER.UNKOWN);

const names = (beans: readonly { name: string }[]) =>
  beans.map((bean) => bean.name);

describe('green bean rules', () => {
  describe('isSortActive', () => {
    it('needs both a field and an order', () => {
      expect(isSortActive(UNSORTED)).toBeFalse();
      expect(
        isSortActive(sortBy(BEAN_SORT_AFTER.NAME, BEAN_SORT_ORDER.UNKOWN)),
      ).toBeFalse();
      expect(
        isSortActive(
          sortBy(BEAN_SORT_AFTER.UNKOWN, BEAN_SORT_ORDER.DESCENDING),
        ),
      ).toBeFalse();
      expect(isSortActive(sortBy(BEAN_SORT_AFTER.NAME))).toBeTrue();
    });
  });

  describe('greenBeanView', () => {
    const beans = [
      greenBean('kenya', { date: '2026-02-19', unix_timestamp: 2 }),
      greenBean('Brazil', { date: '2026-01-30', unix_timestamp: 3 }),
      greenBean('ethiopia', { unix_timestamp: 1 }),
    ];

    it('keeps the order given without a sort and does not change the list', () => {
      const given = Object.freeze([...beans]);

      expect(names(greenBeanView(given, '', UNSORTED))).toEqual([
        'kenya',
        'Brazil',
        'ethiopia',
      ]);
      expect(
        names(
          greenBeanView(
            given,
            '',
            sortBy(BEAN_SORT_AFTER.NAME, BEAN_SORT_ORDER.UNKOWN),
          ),
        ),
      ).toEqual(['kenya', 'Brazil', 'ethiopia']);
    });

    it('sorts by the upper-case name, descending in reverse', () => {
      expect(
        names(greenBeanView(beans, '', sortBy(BEAN_SORT_AFTER.NAME))),
      ).toEqual(['Brazil', 'ethiopia', 'kenya']);
      expect(
        names(
          greenBeanView(
            beans,
            '',
            sortBy(BEAN_SORT_AFTER.NAME, BEAN_SORT_ORDER.DESCENDING),
          ),
        ),
      ).toEqual(['kenya', 'ethiopia', 'Brazil']);
    });

    it('puts the newest first for "ascending" by either date', () => {
      expect(
        names(greenBeanView(beans, '', sortBy(BEAN_SORT_AFTER.PURCHASE_DATE))),
      ).toEqual(['kenya', 'Brazil', 'ethiopia']);
      expect(
        names(greenBeanView(beans, '', sortBy(BEAN_SORT_AFTER.CREATION_DATE))),
      ).toEqual(['Brazil', 'kenya', 'ethiopia']);
      expect(
        names(
          greenBeanView(
            beans,
            '',
            sortBy(BEAN_SORT_AFTER.PURCHASE_DATE, BEAN_SORT_ORDER.DESCENDING),
          ),
        ),
      ).toEqual(['ethiopia', 'Brazil', 'kenya']);
    });

    it('keeps the order for a criterion the page does not offer', () => {
      expect(
        names(greenBeanView(beans, '', sortBy(BEAN_SORT_AFTER.RATING))),
      ).toEqual(['kenya', 'Brazil', 'ethiopia']);
    });

    it('finds the search text in name, notes, flavours and article number', () => {
      const searched = [
        greenBean('Kenya AA'),
        greenBean('Brazil', {
          note: 'Cooperative',
          ean_article_number: '4006',
        }),
        greenBean('Ethiopia', { aromatics: 'Jasmine' }),
        { ...greenBean('Broken'), note: undefined as unknown as string },
      ];
      const found = (text: string) =>
        names(greenBeanView(searched, text, UNSORTED));

      expect(found('KENYA')).toEqual(['Kenya AA']);
      expect(found('cooperative')).toEqual(['Brazil']);
      expect(found('jasmine')).toEqual(['Ethiopia']);
      expect(found('4006')).toEqual(['Brazil']);
      expect(found('sumatra')).toEqual([]);
      expect(found('')).toEqual(['Kenya AA', 'Brazil', 'Ethiopia', 'Broken']);
    });
  });

  describe('roasts', () => {
    const roast = (
      greenBeanUuid: string | undefined,
      weight: number,
      frozenGroupId = '',
    ) => ({
      frozenGroupId,
      bean_roast_information:
        greenBeanUuid === undefined
          ? (undefined as never)
          : ({ bean_uuid: greenBeanUuid, green_bean_weight: weight } as never),
    });
    const beans = [
      roast('brazil', 1000),
      roast('kenya', 100, 'bag'),
      roast('brazil', 500),
      roast(undefined, 80),
      roast('kenya', 100, 'bag'),
      roast('kenya', 200, 'other bag'),
    ];

    it('finds the beans roasted from a green bean in the order given', () => {
      expect(roastedFrom(beans, 'brazil')).toEqual([beans[0], beans[2]]);
      expect(roastedFrom(beans, 'none')).toEqual([]);
    });

    it('counts the portions of a frozen bag as one roast and sums the green weight', () => {
      expect(roastUse(beans, 'brazil')).toEqual({ count: 2, used: 1500 });
      expect(roastUse(beans, 'kenya')).toEqual({ count: 2, used: 400 });
      expect(roastUse(beans, 'none')).toEqual({ count: 0, used: 0 });
    });

    it('counts the empty rest of a frozen bag not as a roast of its own', () => {
      const day = { roastingDate: '2026-11-28', weight: 78 };
      expect(
        roastUse(
          [
            { ...roast('kenya', 92, 'bag'), ...day },
            { ...roast('kenya', 92, 'bag'), ...day },
            { ...roast('kenya', 0), ...day, weight: 0 },
          ],
          'kenya',
        ),
      ).toEqual({ count: 1, used: 184 });
    });

    describe('of older data, as the bean store reads it', () => {
      let roasts = 0;
      /** A roast of `green` with its green bean weight in a stored form. */
      const stored = (weight: unknown, frozenGroupId = '') => {
        const entry = legacyRoastedBeanEntry('green');
        entry.config.uuid = `roast-${++roasts}`;
        entry.bean_roast_information.green_bean_weight = weight;
        entry.frozenGroupId = frozenGroupId;
        return ingestBean(JSON.stringify(entry));
      };
      const notRoasted = () => {
        const entry = legacyBeanEntry();
        delete entry.bean_roast_information;
        return ingestBean(JSON.stringify(entry));
      };

      it('counts a roast without green bean weight with 0 and ignores a bean without roast information', () => {
        expect(
          roastUse([stored(null), stored(250), notRoasted()], 'green'),
        ).toEqual({ count: 2, used: 250 });
      });

      it('counts the frozen portions of a roast stored as text as one roast', () => {
        expect(
          roastUse([stored(100, 'bag'), stored(100, 'bag')], 'green').count,
        ).toBe(1);
      });

      it('adds up green bean weights stored as text as numbers', () => {
        expect(roastUse([stored('300'), stored(100)], 'green').used).toBe(400);
      });

      it('ignores a roast information stored as null', () => {
        const entry = legacyRoastedBeanEntry('green');
        entry.bean_roast_information = null;
        expect(roastUse([ingestBean(JSON.stringify(entry))], 'green')).toEqual({
          count: 0,
          used: 0,
        });
      });
    });
  });

  describe('greenBeanStock', () => {
    it('shows the rest in quarters, all four only before the first roast', () => {
      const levels = [0, 1, 200, 500, 874, 999, 1000].map(
        (used) => greenBeanStock(1000, used).level,
      );
      expect(levels).toEqual([4, 3, 3, 2, 1, 1, 0]);
    });

    it('turns red from a quarter left', () => {
      expect(greenBeanStock(1000, 749).low).toBeFalse();
      expect(greenBeanStock(1000, 750)).toEqual({
        level: 1,
        grams: 250,
        over: 0,
        low: true,
      });
    });

    it('shows nothing left and how much more was roasted than recorded', () => {
      expect(greenBeanStock(3000, 3200)).toEqual({
        level: 0,
        grams: 0,
        over: 200,
        low: true,
      });
    });

    it('has no bar without a weight', () => {
      expect(greenBeanStock(0, 300)).toEqual({
        level: undefined,
        grams: 0,
        over: 0,
        low: false,
      });
    });
  });

  describe('greenBeanMatches', () => {
    const kenya = {
      ...greenBean('Raw Kenya', {
        note: 'Cooperative',
        aromatics: 'Blackcurrant',
      }),
      bean_information: [
        {
          country: 'Kenya',
          region: 'Kiambu',
          variety: 'SL28',
          processing: 'Washed',
        },
        {
          country: 'Ethiopia',
          region: null,
          variety: 74110,
          processing: undefined,
        },
        null,
      ] as never,
    };

    it('finds the text in name, notes, flavours, article number and every origin', () => {
      for (const text of [
        'raw',
        'COOPERATIVE',
        'currant',
        'kiambu',
        'sl28',
        'washed',
        'ethiopia',
        '7411',
        '',
        ' kenya ',
      ]) {
        expect(greenBeanMatches(kenya, text)).withContext(text).toBeTrue();
      }
      expect(greenBeanMatches(kenya, 'natural')).toBeFalse();
      expect(greenBeanMatches(kenya, 'null')).toBeFalse();
    });

    it('reads a green bean of an older version without origins', () => {
      const older = {
        ...greenBean('Old'),
        ean_article_number: 4006381333931 as never,
        bean_information: undefined as never,
      };
      expect(greenBeanMatches(older, '4006')).toBeTrue();
      expect(greenBeanMatches(older, 'kenya')).toBeFalse();
    });
  });

  describe('sortedGreenBeans', () => {
    const shelf = [
      {
        ...greenBean('Peru', { date: '2026-03-01', unix_timestamp: 1 }),
        weight: 1000,
      },
      {
        ...greenBean('Huila', { date: '2026-12-01', unix_timestamp: 5 }),
        weight: 500,
      },
      {
        ...greenBean('kenya', { date: '2026-02-19', unix_timestamp: 2 }),
        weight: 1000,
      },
      { ...greenBean('Sidamo', { unix_timestamp: 3 }), weight: 0 },
      {
        ...greenBean('Sample', { date: '2026-12-10', unix_timestamp: 4 }),
        weight: 100,
      },
    ];
    const roasted = (green: string, date: string, weight: number) => ({
      config: { uuid: `${green}-${date}`, unix_timestamp: 0 },
      roastingDate: date,
      weight: weight * 0.85,
      bean_roast_information: {
        bean_uuid: green,
        roaster_machine: 'nano',
        green_bean_weight: weight,
      },
    });
    const index = roastIndex([
      roasted('Peru', '2026-12-12', 900),
      roasted('kenya', '2026-11-01', 100),
      roasted('kenya', '2026-12-05', 100),
      roasted('Sidamo', '2026-10-30', 200),
    ]);
    const order = (
      sort_after: BEAN_SORT_AFTER,
      sort_order = BEAN_SORT_ORDER.ASCENDING,
    ) => names(sortedGreenBeans(shelf, sortBy(sort_after, sort_order), index));

    it('puts the last roasted first by default, the never roasted before them by purchase date', () => {
      const expected = ['Sample', 'Huila', 'Peru', 'kenya', 'Sidamo'];
      expect(names(sortedGreenBeans(shelf, UNSORTED, index))).toEqual(expected);
      expect(order(BEAN_SORT_AFTER.ROASTING_DATE)).toEqual(expected);
      // A stored order the list does not offer.
      expect(order(BEAN_SORT_AFTER.RATING)).toEqual(expected);
      expect(
        order(BEAN_SORT_AFTER.ROASTING_DATE, BEAN_SORT_ORDER.DESCENDING),
      ).toEqual(['Sample', 'Huila', 'Sidamo', 'kenya', 'Peru']);
    });

    it('sorts by purchase or creation date, the newest first for "ascending"', () => {
      expect(order(BEAN_SORT_AFTER.PURCHASE_DATE)).toEqual([
        'Sample',
        'Huila',
        'Peru',
        'kenya',
        'Sidamo',
      ]);
      expect(
        order(BEAN_SORT_AFTER.PURCHASE_DATE, BEAN_SORT_ORDER.DESCENDING),
      ).toEqual(['kenya', 'Peru', 'Huila', 'Sample', 'Sidamo']);
      expect(order(BEAN_SORT_AFTER.CREATION_DATE)).toEqual([
        'Huila',
        'Sample',
        'Sidamo',
        'kenya',
        'Peru',
      ]);
    });

    it('sorts by the weight left, the least first, those without weight last', () => {
      expect(order(BEAN_SORT_AFTER.WEIGHT_REMAINING)).toEqual([
        'Peru',
        'Sample',
        'Huila',
        'kenya',
        'Sidamo',
      ]);
      expect(
        order(BEAN_SORT_AFTER.WEIGHT_REMAINING, BEAN_SORT_ORDER.DESCENDING),
      ).toEqual(['kenya', 'Huila', 'Peru', 'Sample', 'Sidamo']);
    });

    it('sorts by name in the order of the language', () => {
      expect(order(BEAN_SORT_AFTER.NAME)).toEqual([
        'Huila',
        'kenya',
        'Peru',
        'Sample',
        'Sidamo',
      ]);
      expect(order(BEAN_SORT_AFTER.NAME, BEAN_SORT_ORDER.DESCENDING)).toEqual([
        'Sidamo',
        'Sample',
        'Peru',
        'kenya',
        'Huila',
      ]);
    });

    it('does not change the list given', () => {
      const given = Object.freeze([...shelf]);
      sortedGreenBeans(given, UNSORTED, index);
      expect(names(given)).toEqual(names(shelf));
    });
  });

  describe('greenBeanDeleteCounts', () => {
    const portion = (uuid: string, weight: number, frozenGroupId = '') => ({
      config: { uuid, unix_timestamp: 0 },
      roastingDate: '2026-11-28',
      weight,
      frozenGroupId,
      bean_roast_information: {
        bean_uuid: 'kenya',
        roaster_machine: '',
        green_bean_weight: weight,
      },
    });

    it('counts the beans the list shows and their roasts, not the empty rest of a bag', () => {
      const roasts =
        roastIndex([
          portion('p1', 92, 'bag'),
          portion('p2', 92, 'bag'),
          portion('rest', 0),
          portion('p3', 46, 'bag'),
          { ...portion('single', 100), roastingDate: '2026-12-01' },
        ]).byGreenBean.get('kenya') ?? [];

      expect(greenBeanDeleteCounts(roasts, { deleted: 28, kept: 2 })).toEqual({
        beans: 4,
        roasts: 2,
        brews: 28,
        keptBrews: 2,
      });
      expect(greenBeanDeleteCounts([], { deleted: 0, kept: 0 })).toEqual({
        beans: 0,
        roasts: 0,
        brews: 0,
        keptBrews: 0,
      });
    });
  });

  describe('repeatedGreenBean', () => {
    const indonesia = () =>
      ({ country: 'Indonesia', percentage: 100 }) as IBeanInformation;
    const template = Object.freeze({
      name: 'Sumatra',
      note: 'wet hulled',
      aromatics: 'Earthy',
      weight: 1000,
      cost: 20,
      decaffeinated: true,
      url: 'https://example.com',
      ean_article_number: '123',
      cupping_points: '84',
      bean_information: Object.freeze([Object.freeze(indonesia())]),
      date: '2026-01-01',
      rating: 4,
      finished: true,
      attachments: ['a.jpg'],
    });

    it('takes over the fields of the template, roastable', () => {
      expect(repeatedGreenBean(template)).toEqual({
        name: 'Sumatra',
        note: 'wet hulled',
        aromatics: 'Earthy',
        weight: 1000,
        cost: 20,
        decaffeinated: true,
        url: 'https://example.com',
        ean_article_number: '123',
        cupping_points: '84',
        bean_information: [indonesia()],
        finished: false,
      });
    });

    it('copies the varieties, so changing them leaves the template as it is', () => {
      const repeated = repeatedGreenBean(template);
      repeated.bean_information[0].country = 'Brazil';
      repeated.bean_information.push({ country: 'Peru' } as IBeanInformation);

      expect(template.bean_information).toEqual([indonesia()]);
    });
  });
});
