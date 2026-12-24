import {
  legacyBeanEntry,
  legacyRoastedBeanEntry,
} from '../../../test-utils/legacy-bean-entries';
import { ingestBean } from '../../beans/bean.store';
import {
  portionRoastOf,
  roastAmountText,
  roastHistory,
  roastIndex,
  roastMonths,
  roastStats,
} from '../roast-history-rules';

let stamp = 0;

/** A bean roasted from `green` on `machine`, with its weights in g. */
const roast = (
  uuid: string,
  green: string,
  machine: string,
  date: string,
  weights: { green: number; roasted: number },
  frozenGroupId = '',
) => ({
  config: { uuid, unix_timestamp: ++stamp },
  roastingDate: date,
  weight: weights.roasted,
  frozenGroupId,
  // Grouped here only as a frozen portion, which always has an id.
  frozenId: frozenGroupId ? `F-${uuid}` : '',
  bean_roast_information: {
    bean_uuid: green,
    roaster_machine: machine,
    green_bean_weight: weights.green,
  },
});

const DAY = (day: number) =>
  `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`;

/**
 * Kenya: four roasts, one of them frozen in three portions with the empty
 * rest of its bag, one without green weight; one on a deleted machine.
 */
const beans = [
  roast('k-1', 'kenya', 'nano', DAY(1), { green: 100, roasted: 85 }),
  roast('k-p1', 'kenya', 'nano', DAY(14), { green: 92, roasted: 78 }, 'bag'),
  roast('k-p2', 'kenya', 'nano', DAY(14), { green: 92, roasted: 78 }, 'bag'),
  roast('k-rest', 'kenya', 'nano', DAY(14), { green: 0, roasted: 0 }),
  roast('k-p3', 'kenya', 'nano', DAY(14), { green: 46, roasted: 39 }, 'bag'),
  roast('k-none', 'kenya', 'gene', DAY(20), { green: 0, roasted: 150 }),
  roast('k-gone', 'kenya', '', DAY(7), { green: 200, roasted: 170 }),
  roast('s-1', 'sidamo', 'gene', DAY(10), { green: 200, roasted: 168 }),
  // Bought, not roasted.
  {
    config: { uuid: 'bought', unix_timestamp: 0 },
    weight: 250,
    bean_roast_information: {
      bean_uuid: '',
      roaster_machine: '',
      green_bean_weight: 0,
    },
  },
];

const uuids = (
  roasts: readonly { beans: readonly { config?: { uuid: string } }[] }[],
) => roasts.map((entry) => entry.beans.map((bean) => bean.config?.uuid));

describe('roast history rules', () => {
  const index = roastIndex(beans);
  const kenya = index.byGreenBean.get('kenya') ?? [];

  describe('roastIndex', () => {
    it('groups the frozen portions of a bag into one roast, newest first', () => {
      expect(uuids(kenya)).toEqual([
        ['k-none'],
        ['k-p1', 'k-p2', 'k-p3'],
        ['k-gone'],
        ['k-1'],
      ]);
      expect(kenya[1]).toEqual(
        jasmine.objectContaining({
          greenBean: 'kenya',
          machine: 'nano',
          date: DAY(14),
          green: 230,
          roasted: 195,
        }),
      );
    });

    it('finds the whole roast of a frozen portion, none for a bean roasted in one piece', () => {
      const p3 = beans.find((bean) => bean.config.uuid === 'k-p3');
      const whole = portionRoastOf(index, p3);
      expect(uuids(whole ? [whole] : [])).toEqual([['k-p1', 'k-p2', 'k-p3']]);
      expect([whole?.green, whole?.roasted]).toEqual([230, 195]);
      expect(
        portionRoastOf(
          index,
          beans.find((bean) => bean.config.uuid === 'k-1'),
        ),
      ).toBeUndefined();
    });

    it('keeps the empty rest of a frozen bag with its roast, not as a roast of its own', () => {
      expect(kenya[1].rests.map((bean) => bean.config?.uuid)).toEqual([
        'k-rest',
      ]);
      expect(kenya.flatMap((entry) => entry.rests).length).toBe(1);
    });

    it('lists the roasts of a machine from the same roasts, without a deleted one', () => {
      expect(uuids(index.byMachine.get('nano') ?? [])).toEqual([
        ['k-p1', 'k-p2', 'k-p3'],
        ['k-1'],
      ]);
      expect(uuids(index.byMachine.get('gene') ?? [])).toEqual([
        ['k-none'],
        ['s-1'],
      ]);
      expect(index.byMachine.get('nano')?.[0]).toBe(kenya[1]);
      expect(index.byMachine.has('')).toBeFalse();
      expect(index.byGreenBean.has('')).toBeFalse();
    });

    it('keeps an empty roast without a frozen bag of its date as a roast', () => {
      const lonely = roastIndex([
        roast('rest', 'kenya', 'nano', DAY(3), { green: 0, roasted: 0 }),
        roast('p', 'kenya', 'nano', DAY(4), { green: 92, roasted: 78 }, 'bag'),
      ]).byGreenBean.get('kenya');

      expect(uuids(lonely ?? [])).toEqual([['p'], ['rest']]);
    });

    it('puts the one stored later first on the same date', () => {
      const sameDay = roastIndex([
        roast('first', 'kenya', 'nano', DAY(3), { green: 1, roasted: 1 }),
        roast('second', 'kenya', 'nano', DAY(3), { green: 1, roasted: 1 }),
      ]).byGreenBean.get('kenya');

      expect(uuids(sameDay ?? [])).toEqual([['second'], ['first']]);
    });

    it('reads roasts of an older version and skips beans without roast information', () => {
      const legacy = legacyRoastedBeanEntry('green');
      const notRoasted = legacyBeanEntry();
      notRoasted.bean_roast_information = null;
      const read = roastIndex([
        ingestBean(JSON.stringify(legacy)),
        ingestBean(JSON.stringify(notRoasted)),
        { bean_roast_information: null },
      ]);

      expect(read.byGreenBean.get('green')?.length).toBe(1);
      expect(read.byMachine.size).toBe(0);
    });
  });

  describe('roastStats', () => {
    it('counts frozen portions once, sums the green weight and counts the roasts without it', () => {
      expect(roastStats(kenya)).toEqual({
        count: 4,
        green: 530,
        withoutGreen: 1,
        last: DAY(20),
      });
      expect(roastStats(index.byMachine.get('nano') ?? [])).toEqual({
        count: 2,
        green: 330,
        withoutGreen: 0,
        last: DAY(14),
      });
    });

    it('has no last roast before the first', () => {
      expect(roastStats([])).toEqual({
        count: 0,
        green: 0,
        withoutGreen: 0,
        last: null,
      });
    });
  });

  describe('roastHistory', () => {
    it('makes a row of each roast, the portions as one with their sums', () => {
      const { rows, total } = roastHistory(kenya);

      expect(total).toBe(4);
      expect(rows.map((row) => row.bean.config?.uuid)).toEqual([
        'k-none',
        'k-p1',
        'k-gone',
        'k-1',
      ]);
      expect(rows[0]).toEqual(
        jasmine.objectContaining({
          green: null,
          roasted: 150,
          loss: null,
          machine: 'gene',
          portions: 1,
        }),
      );
      expect(rows[1]).toEqual(
        jasmine.objectContaining({
          date: DAY(14),
          green: 230,
          roasted: 195,
          greenBean: 'kenya',
          machine: 'nano',
          portions: 3,
        }),
      );
      expect(rows[1].loss).toBeCloseTo(15.217, 3);
      expect(rows[2].machine).toBe('');
    });

    it('counts the frozen portions without the bag left open and opens the first portion', () => {
      const open = {
        ...roast('o', 'kenya', 'nano', DAY(3), { green: 300, roasted: 275 }),
        frozenGroupId: 'roast',
      };
      const [row] = roastHistory(
        roastIndex([
          open,
          roast(
            'o-1',
            'kenya',
            'nano',
            DAY(3),
            { green: 1000, roasted: 900 },
            'roast',
          ),
          roast(
            'o-2',
            'kenya',
            'nano',
            DAY(3),
            { green: 1000, roasted: 900 },
            'roast',
          ),
          roast(
            'o-3',
            'kenya',
            'nano',
            DAY(3),
            { green: 1000, roasted: 900 },
            'roast',
          ),
        ]).byGreenBean.get('kenya') ?? [],
      ).rows;

      expect(row.portions).toBe(3);
      expect(row.bean.config?.uuid).toBe('o-1');
      expect(row.green).toBe(3300);
      expect(row.roasted).toBe(2975);
    });

    it('shows at most five rows and tells how many there are', () => {
      const many = roastIndex(
        Array.from({ length: 7 }, (_, day) =>
          roast(`r${day}`, 'kenya', 'nano', DAY(day + 1), {
            green: 100,
            roasted: 85,
          }),
        ),
      ).byGreenBean.get('kenya');

      const history = roastHistory(many ?? []);

      expect(history.total).toBe(7);
      expect(history.rows.map((row) => row.bean.config?.uuid)).toEqual([
        'r6',
        'r5',
        'r4',
        'r3',
        'r2',
      ]);
      expect(roastHistory(many ?? [], 2).rows.length).toBe(2);
    });

    it('has no loss for a roasted weight above the green one, and 0 for the same weight, as the bean itself shows it', () => {
      const lossOf = (roasted: number) =>
        roastHistory(
          roastIndex([
            roast('r', 'kenya', 'nano', DAY(1), { green: 100, roasted }),
          ]).byGreenBean.get('kenya') ?? [],
        ).rows[0].loss;

      expect(lossOf(101)).toBeNull();
      expect(lossOf(100)).toBe(0);
    });
  });

  describe('roastAmountText', () => {
    it('writes the weights with "? g" for one not recorded', () => {
      expect(roastAmountText({ green: 1250, roasted: 1062.6 }, 'de')).toBe(
        '1.250\u00a0g → 1.063\u00a0g',
      );
      expect(roastAmountText({ green: null, roasted: 150 }, 'en')).toBe(
        '?\u00a0g → 150\u00a0g',
      );
      expect(roastAmountText({ green: 250, roasted: null }, 'en')).toBe(
        '250\u00a0g → ?\u00a0g',
      );
    });
  });

  describe('roastMonths', () => {
    it('groups rows by the month of their date in the given order, unreadable dates last', () => {
      const rows = [
        { date: '2026-12-08T10:00:00' },
        { date: '' },
        { date: '2026-12-02T10:00:00' },
        { date: '2026-11-26T10:00:00' },
      ];
      expect(roastMonths(rows)).toEqual([
        {
          at: new Date(2026, 11, 1).getTime() / 1000,
          rows: [rows[0], rows[2]],
        },
        { at: new Date(2026, 10, 1).getTime() / 1000, rows: [rows[3]] },
        { at: null, rows: [rows[1]] },
      ]);
    });
  });
});
