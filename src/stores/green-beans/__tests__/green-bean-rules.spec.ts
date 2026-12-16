import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanPageSort } from '../../../interfaces/bean/iBeanPageSort';
import {
  legacyBeanEntry,
  legacyRoastedBeanEntry,
} from '../../../test-utils/legacy-bean-entries';
import { ingestBean } from '../../beans/bean.store';
import {
  greenBeanView,
  isSortActive,
  repeatedGreenBean,
  roastedFrom,
  roastUse,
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
