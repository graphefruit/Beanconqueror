import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Settings } from '../../../classes/settings/settings';
import { backupToImport } from '../../settings/backup-rules';
import {
  BREW_FIELD_TOPIC,
  BREW_ORDER_FIELDS,
  brewBlocksPlace,
  brewFieldsSorted,
  BrewOrderField,
  DEFAULT_BREW_FIELD_ORDER,
  flatBrewOrderStored,
  movedBrewFields,
  newInstallBrewOrder,
  readBrewFieldOrder,
  withUnlistedInPlace,
  writtenBrewOrder,
} from '../brew-field-order-rules';

/** The order of the class: the three parts one after the other. */
const CLASS_ORDER: BrewOrderField[] = [
  'bean_type',
  'bean_weight_in',
  'grind_weight',
  'mill',
  'grind_size',
  'mill_timer',
  'mill_speed',
  'mill_feed',
  'method_of_preparation',
  'method_of_preparation_tool',
  'brew_temperature',
  'water',
  'vessel',
  'pressure_profile',
  'brew_temperature_time',
  'brew_time',
  'coffee_blooming_time',
  'coffee_first_drip_time',
  'coffee_type',
  'coffee_concentration',
  'brew_quantity',
  'target_weight',
  'brew_beverage_quantity',
  'tds',
  'rating',
  'note',
  'set_custom_brew_time',
  'attachments',
];

/**
 * The order of the brew form before the sections were dropped: the parts one
 * after the other, each in the order of `BREW_FORM_FIELDS`. It decides
 * between equal numbers.
 */
const FORM_ORDER: BrewOrderField[] = [
  'grind_size',
  'grind_weight',
  'brew_temperature',
  'method_of_preparation',
  'bean_type',
  'mill',
  'mill_speed',
  'mill_feed',
  'mill_timer',
  'pressure_profile',
  'method_of_preparation_tool',
  'water',
  'bean_weight_in',
  'vessel',
  'brew_temperature_time',
  'brew_time',
  'coffee_blooming_time',
  'coffee_first_drip_time',
  'brew_quantity',
  'target_weight',
  'coffee_type',
  'coffee_concentration',
  'rating',
  'note',
  'brew_beverage_quantity',
  'tds',
  'set_custom_brew_time',
  'attachments',
];

/**
 * The order of a new installation by topic: bean and method of preparation,
 * grind, recipe, measured, rating.
 */
const NEW_INSTALL_ORDER: BrewOrderField[] = [
  'bean_type',
  'bean_weight_in',
  'method_of_preparation',
  'mill',
  'grind_size',
  'mill_timer',
  'mill_speed',
  'mill_feed',
  'method_of_preparation_tool',
  'pressure_profile',
  'grind_weight',
  'brew_quantity',
  'target_weight',
  'brew_temperature',
  'water',
  'vessel',
  'coffee_type',
  'coffee_concentration',
  'brew_time',
  'coffee_blooming_time',
  'coffee_first_drip_time',
  'brew_temperature_time',
  'brew_beverage_quantity',
  'tds',
  'rating',
  'note',
  'set_custom_brew_time',
  'attachments',
];

/** The stored order as the app keeps it: a plain copy of the class. */
function stored(): {
  before: Record<string, number>;
  while: Record<string, number>;
  after: Record<string, number>;
  fields?: unknown;
} {
  return structuredClone({ ...new OrderBrewParameter() });
}

/** What 8.x writes after moving a field of one part (numbers from 0). */
function movedIn8x(
  part: Record<string, number>,
  from: number,
  to: number,
): Record<string, number> {
  const keys = Object.keys(part).sort((a, b) => part[a] - part[b]);
  keys.splice(to, 0, ...keys.splice(from, 1));
  return Object.fromEntries(keys.map((key, index) => [key, index]));
}

describe('brew field order rules', () => {
  describe('reading', () => {
    it('lists the old default as the three parts one after the other', () => {
      expect(readBrewFieldOrder(stored())).toEqual(CLASS_ORDER);
    });

    it('sorts each part by its own numbers', () => {
      const order = stored();
      order.while = {
        brew_temperature_time: 4,
        brew_time: 2,
        coffee_blooming_time: 1,
        coffee_first_drip_time: 3,
      };
      order.after.attachments = 0;

      const read = readBrewFieldOrder(order);

      expect(read.slice(14, 18)).toEqual([
        'coffee_blooming_time',
        'brew_time',
        'coffee_first_drip_time',
        'brew_temperature_time',
      ]);
      expect(read[18]).toBe('attachments');
    });

    it('keeps the fields that an update appended at the end of their part', () => {
      const order = stored();
      // Before the update the part had no water, bean weight in and vessel;
      // it appended them after the highest number.
      order.before = {
        bean_type: 1,
        grind_weight: 2,
        mill: 3,
        grind_size: 4,
        mill_timer: 5,
        mill_speed: 6,
        method_of_preparation: 7,
        method_of_preparation_tool: 8,
        brew_temperature: 9,
        pressure_profile: 10,
        water: 11,
        bean_weight_in: 12,
        vessel: 13,
      };

      expect(readBrewFieldOrder(order).slice(0, 14)).toEqual([
        'bean_type',
        'grind_weight',
        'mill',
        'grind_size',
        'mill_timer',
        'mill_speed',
        'mill_feed',
        'method_of_preparation',
        'method_of_preparation_tool',
        'brew_temperature',
        'pressure_profile',
        'water',
        'bean_weight_in',
        'vessel',
      ]);
    });

    it('reads numbers from 0 after a move, and a missing number as 0', () => {
      const order = stored();
      order.while = movedIn8x(order.while, 1, 3);
      delete order.before.vessel;
      order.before.water = Number.NaN;

      const read = readBrewFieldOrder(order);

      expect(read.slice(0, 3)).toEqual(['water', 'vessel', 'bean_type']);
      expect(read.slice(14, 18)).toEqual([
        'brew_temperature_time',
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_time',
      ]);
    });

    it('orders equal numbers like the brew form did, not like the class', () => {
      const order = stored();
      // An old method without the bean weight in, whose grind size 8.x
      // moved to the top: both read as 0.
      delete order.before.bean_weight_in;
      order.before = movedIn8x(
        order.before,
        Object.keys(order.before).indexOf('grind_size'),
        0,
      );
      expect(order.before.grind_size).toBe(0);

      const read = readBrewFieldOrder(order);

      expect(read.slice(0, 3)).toEqual([
        'grind_size',
        'bean_weight_in',
        'bean_type',
      ]);
    });

    it('reads parts that are missing or no objects as all 0', () => {
      expect(
        readBrewFieldOrder({ before: null, while: 'x', after: undefined }),
      ).toEqual(FORM_ORDER);
      expect(readBrewFieldOrder({})).toEqual(FORM_ORDER);
    });

    it('takes a valid flat list, across the parts', () => {
      const order = { ...stored(), ...writtenBrewOrder(NEW_INSTALL_ORDER) };

      expect(readBrewFieldOrder(order)).toEqual(NEW_INSTALL_ORDER);
    });

    it('lets the parts win over a flat list that no longer matches them', () => {
      const order = { ...stored(), ...writtenBrewOrder(NEW_INSTALL_ORDER) };
      // 8.x or an older backup moved the brew time to the top of its part.
      order.while = movedIn8x(order.while, 0, 2);

      const read = readBrewFieldOrder(order);

      expect(read).not.toEqual(NEW_INSTALL_ORDER);
      expect(read.slice(14, 18)).toEqual([
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_time',
        'brew_temperature_time',
      ]);
    });

    it('takes the parts when the flat list is no list', () => {
      for (const fields of [null, 'bean_type', { 0: 'note' }, 42]) {
        expect(readBrewFieldOrder({ ...stored(), fields })).toEqual(
          CLASS_ORDER,
        );
      }
    });

    it('drops unknown entries and repeats of the flat list', () => {
      const expected: BrewOrderField[] = [
        'note',
        ...CLASS_ORDER.filter((key) => key !== 'note'),
      ];
      const fields = [
        'note',
        'removed_field',
        7,
        null,
        ...expected.slice(1),
        'note',
      ];

      expect(
        readBrewFieldOrder({ ...writtenBrewOrder(expected), fields }),
      ).toEqual(expected);
    });

    it('adds a field the flat list does not know yet at the end', () => {
      const fields = NEW_INSTALL_ORDER.filter((key) => key !== 'vessel');
      const order = { ...writtenBrewOrder(NEW_INSTALL_ORDER), fields };

      expect(readBrewFieldOrder(order)).toEqual([...fields, 'vessel']);
    });

    describe('an order stored before the bean feed was a field', () => {
      const withFeed = (order: readonly string[]) =>
        order.flatMap((key) =>
          key === 'mill_speed' ? ['mill_speed', 'mill_feed'] : [key],
        );
      const withoutFeed = <T extends string>(order: readonly T[]) =>
        order.filter((key) => key !== 'mill_feed');
      /** As stored: the class of today knows the field. */
      const storedBefore = () => {
        const order = stored();
        order.before = Object.fromEntries(
          withoutFeed(
            Object.keys(order.before).sort(
              (one, other) => order.before[one] - order.before[other],
            ),
          ).map((key, index) => [key, index + 1]),
        );
        return order;
      };
      const read = (order: ReturnType<typeof stored>): string[] =>
        readBrewFieldOrder(order);

      it('puts it behind the speed when only the parts are stored', () => {
        expect(read(storedBefore())).toEqual(
          withFeed(withoutFeed(CLASS_ORDER)),
        );
      });

      it('puts it behind the speed of a flat list', () => {
        const list = movedBrewFields(
          withoutFeed(NEW_INSTALL_ORDER),
          withoutFeed(NEW_INSTALL_ORDER).indexOf('mill_speed'),
          20,
        );
        const written = writtenBrewOrder(list);
        delete written.before['mill_feed'];

        expect(read({ ...written, fields: list })).toEqual(withFeed(list));
      });

      it('puts it behind the speed in parts that 8.x has moved', () => {
        const flat = withoutFeed(NEW_INSTALL_ORDER);
        for (const fields of [undefined, flat]) {
          const order = { ...storedBefore(), fields };
          for (const to of [0, 4, 12]) {
            const before = movedIn8x(order.before, 6, to);
            const keys = Object.keys(before).sort(
              (one, other) => before[one] - before[other],
            );

            expect(read({ ...order, before }).slice(0, 14))
              .withContext(`${to}, ${fields ? 'with' : 'without'} a flat list`)
              .toEqual(withFeed(keys));
          }
        }
      });

      it('leaves what is stored as it is until the fields are sorted', () => {
        const order = storedBefore();
        const before = structuredClone(order);

        read(order);

        expect(order).toEqual(before);
        expect(brewFieldsSorted(order)).toBeFalse();
      });
    });

    describe('an order stored before the target was a field', () => {
      const without = (order: readonly BrewOrderField[]) =>
        order.filter((key) => key !== 'target_weight');
      const withTarget = (order: readonly string[]) =>
        order.flatMap((key) =>
          key === 'brew_quantity' ? ['brew_quantity', 'target_weight'] : [key],
        );

      it('puts it behind the water, in parts and in a flat list, wherever that was moved', () => {
        for (const to of [0, 9, 20]) {
          const fields = without(NEW_INSTALL_ORDER);
          const list = movedBrewFields(
            fields,
            fields.indexOf('brew_quantity'),
            to,
          );
          const order = { ...writtenBrewOrder(list), fields: list };
          delete order.after['target_weight'];

          expect<string[]>(readBrewFieldOrder(order)).toEqual(withTarget(list));
          const parts = readBrewFieldOrder({ ...order, fields: undefined });
          expect(parts.indexOf('target_weight')).toBe(
            parts.indexOf('brew_quantity') + 1,
          );
        }
      });
    });

    it('keeps the order of a backup that went through 8.x after sorting', () => {
      const settings = new Settings();
      Object.assign(settings.brew_order, writtenBrewOrder(NEW_INSTALL_ORDER));
      // Export as JSON.
      const exported = JSON.parse(JSON.stringify({ SETTINGS: [settings] }));
      // 8.x reads it (Object.assign keeps the flat list), moves a field of
      // the part "after" and exports again.
      const in8x = new Settings();
      in8x.brew_order = new OrderBrewParameter();
      Object.assign(in8x.brew_order, exported.SETTINGS[0].brew_order);
      in8x.brew_order.after = movedIn8x(
        in8x.brew_order.after,
        9,
        0,
      ) as OrderBrewParameter['after'];
      const reexported = JSON.parse(JSON.stringify({ SETTINGS: [in8x] }));

      const imported = backupToImport(reexported, ['SETTINGS'], settings)
        .SETTINGS as Settings[];
      const read = readBrewFieldOrder(imported[0].brew_order);

      // The parts win: the moved field leads its part, all others keep the
      // relative order they had.
      expect(read[0]).toBe('bean_type');
      expect(read.indexOf('attachments')).toBeLessThan(
        read.indexOf('coffee_type'),
      );
      expect([...read].sort()).toEqual([...CLASS_ORDER].sort());
      expect(read).toEqual([
        'bean_type',
        'bean_weight_in',
        'method_of_preparation',
        'mill',
        'grind_size',
        'mill_timer',
        'mill_speed',
        'mill_feed',
        'method_of_preparation_tool',
        'pressure_profile',
        'grind_weight',
        'brew_temperature',
        'water',
        'vessel',
        'brew_time',
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_temperature_time',
        'attachments',
        'brew_quantity',
        'target_weight',
        'coffee_type',
        'coffee_concentration',
        'brew_beverage_quantity',
        'tds',
        'rating',
        'note',
        'set_custom_brew_time',
      ]);
    });

    it('keeps the order of a backup sorted here and read back unchanged', () => {
      const moved = movedBrewFields(NEW_INSTALL_ORDER, 20, 0);
      const exported = JSON.parse(
        JSON.stringify({ SETTINGS: [{ brew_order: writtenBrewOrder(moved) }] }),
      );

      const imported = backupToImport(exported, ['SETTINGS'], new Settings())
        .SETTINGS as Settings[];

      expect(readBrewFieldOrder(imported[0].brew_order)).toEqual(moved);
    });
  });

  describe('telling whether somebody has sorted the fields', () => {
    /** What an installation from before June 2021 has, with all that updates have added. */
    const FORMER = {
      before: {
        grind_size: 1,
        grind_weight: 2,
        brew_temperature: 3,
        method_of_preparation: 4,
        bean_type: 5,
        mill: 6,
        mill_speed: 7,
        mill_timer: 8,
        pressure_profile: 9,
        method_of_preparation_tool: 10,
        water: 11,
        bean_weight_in: 12,
        vessel: 13,
      },
      while: stored().while,
      after: {
        brew_quantity: 1,
        coffee_type: 2,
        coffee_concentration: 3,
        rating: 4,
        note: 5,
        set_custom_brew_time: 6,
        attachments: 7,
        tds: 8,
        brew_beverage_quantity: 9,
      },
    };

    it('says no for all that the app has stored by itself', () => {
      const listed = NEW_INSTALL_ORDER.filter((key) => key !== 'vessel');

      for (const order of [
        stored(),
        FORMER,
        newInstallBrewOrder(),
        // Of an installation from before a field was added.
        { ...writtenBrewOrder(NEW_INSTALL_ORDER), fields: listed },
        { before: null, while: 'x', after: undefined, fields: 'y' },
        {},
      ]) {
        expect(brewFieldsSorted(order))
          .withContext(JSON.stringify(order))
          .toBeFalse();
      }
    });

    it('says yes once a field was moved, here or in 8.x', () => {
      const here = writtenBrewOrder(movedBrewFields(NEW_INSTALL_ORDER, 20, 0));
      const { while: whileBrewing } = newInstallBrewOrder();

      expect(brewFieldsSorted(here)).toBeTrue();
      for (const order of [stored(), FORMER, newInstallBrewOrder()]) {
        const moved = { ...order, while: movedIn8x(whileBrewing, 1, 3) };

        expect(brewFieldsSorted(moved)).toBeTrue();
      }
    });
  });

  describe('writing', () => {
    it('keeps a field that is not listed at its place when the listed ones move', () => {
      const listed = NEW_INSTALL_ORDER.filter(
        (key) => key !== 'brew_temperature_time',
      );
      const moved = movedBrewFields(listed, 0, listed.length - 1);

      const order = withUnlistedInPlace(NEW_INSTALL_ORDER, moved);

      expect(order.length).toBe(NEW_INSTALL_ORDER.length);
      expect(order.indexOf('brew_temperature_time')).toBe(
        NEW_INSTALL_ORDER.indexOf('brew_temperature_time'),
      );
      expect(order.filter((key) => key !== 'brew_temperature_time')).toEqual(
        moved,
      );
    });

    it('keeps bean feed and target behind speed and water while they are not listed, whatever moves', () => {
      const listed: readonly BrewOrderField[] = NEW_INSTALL_ORDER.filter(
        (key) => key !== 'mill_feed' && key !== 'target_weight',
      );
      const moves: [BrewOrderField, number][] = [
        ['note', 0],
        ['bean_type', listed.length - 1],
        ['mill_speed', 0],
        ['mill_speed', listed.length - 1],
        ['brew_quantity', 0],
      ];

      for (const [key, to] of moves) {
        const moved = movedBrewFields(listed, listed.indexOf(key), to);

        const written = writtenBrewOrder(
          withUnlistedInPlace(NEW_INSTALL_ORDER, moved),
        );

        const fields = [...moved];
        fields.splice(fields.indexOf('mill_speed') + 1, 0, 'mill_feed');
        fields.splice(fields.indexOf('brew_quantity') + 1, 0, 'target_weight');
        expect(written.fields).withContext(`${key} to ${to}`).toEqual(fields);
        expect(readBrewFieldOrder(written)).toEqual(fields);
      }
    });

    it('leaves the bean feed where a list that shows it has put it', () => {
      const moved = movedBrewFields(
        NEW_INSTALL_ORDER,
        NEW_INSTALL_ORDER.indexOf('mill_feed'),
        0,
      );

      expect(withUnlistedInPlace(NEW_INSTALL_ORDER, moved)).toEqual(moved);
    });

    it('writes the flat list and mirrors it into the three parts, numbered from 1', () => {
      const written = writtenBrewOrder(NEW_INSTALL_ORDER);

      expect(written.fields).toEqual(NEW_INSTALL_ORDER);
      expect(written.before).toEqual({
        bean_type: 1,
        bean_weight_in: 2,
        method_of_preparation: 3,
        mill: 4,
        grind_size: 5,
        mill_timer: 6,
        mill_speed: 7,
        mill_feed: 8,
        method_of_preparation_tool: 9,
        pressure_profile: 10,
        grind_weight: 11,
        brew_temperature: 12,
        water: 13,
        vessel: 14,
      });
      expect(written.while).toEqual({
        brew_time: 1,
        coffee_blooming_time: 2,
        coffee_first_drip_time: 3,
        brew_temperature_time: 4,
      });
      expect(written.after).toEqual({
        brew_quantity: 1,
        target_weight: 2,
        coffee_type: 3,
        coffee_concentration: 4,
        brew_beverage_quantity: 5,
        tds: 6,
        rating: 7,
        note: 8,
        set_custom_brew_time: 9,
        attachments: 10,
      });
    });

    it('writes parts that read back to the same order without the flat list', () => {
      const moved = movedBrewFields(NEW_INSTALL_ORDER, 3, 22);
      const { before, while: during, after } = writtenBrewOrder(moved);

      const parts = readBrewFieldOrder({ before, while: during, after });

      for (const part of [before, during, after]) {
        const keys = Object.keys(part);
        expect(parts.filter((key) => keys.includes(key))).toEqual(
          moved.filter((key) => keys.includes(key)),
        );
      }
    });

    it('writes only known fields, each once, and adds missing ones at the end', () => {
      const written = writtenBrewOrder(['note', 'unknown', 'note', 3]);

      expect(written.fields).toEqual([
        'note',
        ...FORM_ORDER.filter((key) => key !== 'note'),
      ]);
      expect(written.after.note).toBe(1);
    });

    it('tells whether any of the stored orders holds a flat list', () => {
      expect(flatBrewOrderStored([stored(), {}])).toBeFalse();
      expect(flatBrewOrderStored([{ fields: 'note' }])).toBeFalse();
      expect(flatBrewOrderStored([])).toBeFalse();
      expect(
        flatBrewOrderStored([stored(), writtenBrewOrder(CLASS_ORDER)]),
      ).toBeTrue();
    });

    it('moves a field to another place of the list', () => {
      expect(movedBrewFields(['a', 'b', 'c', 'd'], 0, 2)).toEqual([
        'b',
        'c',
        'a',
        'd',
      ]);
      expect(movedBrewFields(['a', 'b', 'c', 'd'], 3, 1)).toEqual([
        'a',
        'd',
        'b',
        'c',
      ]);
    });
  });

  describe('new installation and topics', () => {
    it('knows every field of the stored order', () => {
      expect([...BREW_ORDER_FIELDS]).toEqual(FORM_ORDER);
      expect(Object.keys(BREW_FIELD_TOPIC).sort()).toEqual(
        [...CLASS_ORDER].sort(),
      );
    });

    it('sorts a new installation by topic', () => {
      expect([...DEFAULT_BREW_FIELD_ORDER]).toEqual(NEW_INSTALL_ORDER);
      expect(newInstallBrewOrder()).toEqual(
        writtenBrewOrder(NEW_INSTALL_ORDER),
      );
      const topics: string[] = NEW_INSTALL_ORDER.map(
        (key) => BREW_FIELD_TOPIC[key],
      );
      expect(topics).toEqual([
        ...Array(3).fill('bean'),
        ...Array(5).fill('grind'),
        ...Array(10).fill('recipe'),
        ...Array(6).fill('measured'),
        ...Array(4).fill('rating'),
      ]);
    });

    it('places the blocks right before the first measured field', () => {
      // After "Coffee concentration", before "Time".
      expect(brewBlocksPlace(NEW_INSTALL_ORDER)).toBe(18);
      // The old default: where "While brewing" began, before the
      // temperature time; type, concentration and water follow later.
      expect(brewBlocksPlace(CLASS_ORDER)).toBe(14);
      expect(
        brewBlocksPlace(['rating', 'brew_time', 'bean_type', 'note']),
      ).toBe(1);
      expect(brewBlocksPlace(['tds', 'rating'])).toBe(0);
    });

    it('places the blocks after the last field when none is measured', () => {
      expect(brewBlocksPlace(['rating', 'bean_type', 'note'])).toBe(3);
      expect(brewBlocksPlace(['graph', 'blocks'])).toBe(2);
      expect(brewBlocksPlace([])).toBe(0);
    });
  });
});
