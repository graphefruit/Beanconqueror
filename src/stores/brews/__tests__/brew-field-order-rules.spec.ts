import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Settings } from '../../../classes/settings/settings';
import { backupToImport } from '../../settings/backup-rules';
import {
  BREW_FIELD_TOPIC,
  BREW_ORDER_FIELDS,
  brewBlocksPlace,
  BrewOrderField,
  DEFAULT_BREW_FIELD_ORDER,
  hasFlatBrewOrder,
  movedBrewFields,
  newInstallBrewOrder,
  readBrewFieldOrder,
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
  'brew_beverage_quantity',
  'tds',
  'rating',
  'note',
  'set_custom_brew_time',
  'attachments',
];

/** The order of a new installation by topic (bean, grind, recipe, measured, rating). */
const NEW_INSTALL_ORDER: BrewOrderField[] = [
  'bean_type',
  'bean_weight_in',
  'mill',
  'grind_size',
  'mill_timer',
  'mill_speed',
  'method_of_preparation',
  'method_of_preparation_tool',
  'pressure_profile',
  'grind_weight',
  'brew_quantity',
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

      expect(read.slice(13, 17)).toEqual([
        'coffee_blooming_time',
        'brew_time',
        'coffee_first_drip_time',
        'brew_temperature_time',
      ]);
      expect(read[17]).toBe('attachments');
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

      expect(readBrewFieldOrder(order).slice(0, 13)).toEqual([
        'bean_type',
        'grind_weight',
        'mill',
        'grind_size',
        'mill_timer',
        'mill_speed',
        'method_of_preparation',
        'method_of_preparation_tool',
        'brew_temperature',
        'pressure_profile',
        'water',
        'bean_weight_in',
        'vessel',
      ]);
    });

    it('reads numbers from 0 after a move, and a missing number as 0 in the order of the class', () => {
      const order = stored();
      order.while = movedIn8x(order.while, 1, 3);
      delete order.before.vessel;
      order.before.water = Number.NaN;

      const read = readBrewFieldOrder(order);

      expect(read.slice(0, 3)).toEqual(['water', 'vessel', 'bean_type']);
      expect(read.slice(13, 17)).toEqual([
        'brew_temperature_time',
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_time',
      ]);
    });

    it('reads parts that are missing or no objects as all 0', () => {
      expect(
        readBrewFieldOrder({ before: null, while: 'x', after: undefined }),
      ).toEqual(CLASS_ORDER);
      expect(readBrewFieldOrder({})).toEqual(CLASS_ORDER);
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
      expect(read.slice(13, 17)).toEqual([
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
        8,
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
        'mill',
        'grind_size',
        'mill_timer',
        'mill_speed',
        'method_of_preparation',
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

  describe('writing', () => {
    it('writes the flat list and mirrors it into the three parts, numbered from 1', () => {
      const written = writtenBrewOrder(NEW_INSTALL_ORDER);

      expect(written.fields).toEqual(NEW_INSTALL_ORDER);
      expect(written.before).toEqual({
        bean_type: 1,
        bean_weight_in: 2,
        mill: 3,
        grind_size: 4,
        mill_timer: 5,
        mill_speed: 6,
        method_of_preparation: 7,
        method_of_preparation_tool: 8,
        pressure_profile: 9,
        grind_weight: 10,
        brew_temperature: 11,
        water: 12,
        vessel: 13,
      });
      expect(written.while).toEqual({
        brew_time: 1,
        coffee_blooming_time: 2,
        coffee_first_drip_time: 3,
        brew_temperature_time: 4,
      });
      expect(written.after).toEqual({
        brew_quantity: 1,
        coffee_type: 2,
        coffee_concentration: 3,
        brew_beverage_quantity: 4,
        tds: 5,
        rating: 6,
        note: 7,
        set_custom_brew_time: 8,
        attachments: 9,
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
        ...CLASS_ORDER.filter((key) => key !== 'note'),
      ]);
      expect(written.after.note).toBe(1);
    });

    it('tells a stored flat list from none', () => {
      expect(hasFlatBrewOrder(stored())).toBeFalse();
      expect(hasFlatBrewOrder({ fields: 'note' })).toBeFalse();
      expect(hasFlatBrewOrder(writtenBrewOrder(CLASS_ORDER))).toBeTrue();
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
      expect([...BREW_ORDER_FIELDS]).toEqual(CLASS_ORDER);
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
        ...Array(2).fill('bean'),
        ...Array(4).fill('grind'),
        ...Array(10).fill('recipe'),
        ...Array(6).fill('measured'),
        ...Array(4).fill('rating'),
      ]);
    });

    it('places the blocks right after the last field of bean, grind and recipe', () => {
      // After "Coffee concentration", before "Time".
      expect(brewBlocksPlace(NEW_INSTALL_ORDER)).toBe(16);
      // The old default ends the recipe with the amount of water.
      expect(brewBlocksPlace(CLASS_ORDER)).toBe(20);
      expect(
        brewBlocksPlace(['rating', 'brew_time', 'bean_type', 'note']),
      ).toBe(3);
      expect(brewBlocksPlace(['rating', 'note'])).toBe(0);
    });
  });
});
