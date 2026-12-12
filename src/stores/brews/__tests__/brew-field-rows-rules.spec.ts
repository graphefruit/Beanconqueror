import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import {
  brewFieldCardCount,
  brewFieldRows,
  brewFieldSheetChange,
  brewOrderEntries,
  brewParameterRows,
  DEFAULT_ROWS,
  LIST_VIEW_ROWS,
  MANAGE_ROWS,
} from '../brew-field-rows-rules';

describe('brew order', () => {
  it('lists all fields in the order of the form, with their labels', () => {
    const order = new OrderBrewParameter();
    order.while = {
      brew_temperature_time: 3,
      brew_time: 1,
      coffee_blooming_time: 2,
      coffee_first_drip_time: 2,
    };

    const entries = brewOrderEntries(order);

    expect(entries.length).toBe(26);
    expect(entries.slice(13, 17)).toEqual([
      { key: 'brew_time', label: 'BREW_DATA_TIME' },
      { key: 'coffee_blooming_time', label: 'BREW_DATA_COFFEE_BLOOMING_TIME' },
      {
        key: 'coffee_first_drip_time',
        label: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      },
      { key: 'brew_temperature_time', label: 'BREW_DATA_TEMPERATURE_TIME' },
    ]);
  });

  it('offers the fields of a tab in the order of the form', () => {
    const order = writtenBrewOrder(['attachments', 'set_custom_brew_time']);

    const manage = brewParameterRows(order, MANAGE_ROWS, false);
    const preset = brewParameterRows(order, DEFAULT_ROWS, false);

    expect(manage.length).toBe(26);
    expect(manage.slice(0, 2).map((row) => row.key)).toEqual([
      'attachments',
      'set_custom_brew_time',
    ]);
    // Time of the brew and photos are not preset; the others follow in the
    // order of the parts.
    expect(preset.length).toBe(24);
    expect(preset[0].key).toBe('grind_size');
  });

  it('fixes the fields that are always there, the brew quantity of an espresso as well', () => {
    const order = new OrderBrewParameter();
    const fixed = (espresso: boolean) =>
      brewParameterRows(order, MANAGE_ROWS, espresso)
        .filter((row) => row.disabled)
        .map((row) => row.key);

    expect(fixed(false)).toEqual([
      'bean_type',
      'mill',
      'method_of_preparation',
    ]);
    expect(fixed(true)).toContain('brew_quantity');
    expect(
      brewParameterRows(order, LIST_VIEW_ROWS, false)
        .filter((row) => row.disabled)
        .map((row) => row.key),
    ).toEqual([
      'bean_type',
      'grind_weight',
      'brew_quantity',
      'brew_beverage_quantity',
      'tds',
    ]);
  });

  it('names the temperature time also as the surf time, with the hints of the field', () => {
    const rows = brewParameterRows(
      new OrderBrewParameter(),
      MANAGE_ROWS,
      false,
    );
    const row = (key: string) => rows.find((each) => each.key === key);

    expect(row('brew_temperature_time').alias).toBe('BREW_DATA_SURF_TIME');
    expect(row('brew_time').alias).toBeUndefined();
    expect(row('bean_weight_in').hints).toEqual([
      'BEAN_WEIGHT_IN_PLACEHOLDER',
      'BEAN_WEIGHT_IN_PLACEHOLDER_NO_BR',
    ]);
    expect(row('grind_size').hints).toEqual([]);
  });

  describe('the one list of the fields of a method', () => {
    function method(): Preparation {
      const preparation = new Preparation();
      Object.assign(
        preparation.brew_order,
        writtenBrewOrder(['grind_size', 'bean_type', 'brew_quantity']),
      );
      return preparation;
    }

    it('has one row per field in the order of the form, the fixed ones always in it', () => {
      const rows = brewFieldRows(method(), false);

      expect(rows.length).toBe(25);
      expect(rows.slice(0, 3).map((row) => row.key)).toEqual([
        'grind_size',
        'bean_type',
        'brew_quantity',
      ]);
      const bean = rows[1];
      expect(bean.always).toBeTrue();
      expect(bean.inForm).toBeTrue();
      expect(rows[0].always).toBeFalse();
      expect(rows.find((row) => row.key === 'mill').always).toBeFalse();
    });

    it('switches the grinder like any field, also on again once it is off', () => {
      const preparation = method();
      preparation.manage_parameters.mill = false;

      expect(
        brewFieldRows(preparation, false).find((row) => row.key === 'mill'),
      ).toEqual(
        jasmine.objectContaining({
          inForm: false,
          always: false,
          formLocked: false,
        }),
      );
    });

    it('lists the temperature time only while it is in the form, at its place', () => {
      const preparation = method();
      const keys = () =>
        brewFieldRows(preparation, false).map((row) => row.key);

      expect(keys()).not.toContain('brew_temperature_time');

      preparation.manage_parameters.brew_temperature_time = true;
      expect(keys().length).toBe(26);
      expect(keys().indexOf('brew_temperature_time')).toBe(
        readBrewFieldOrder(preparation.brew_order).indexOf(
          'brew_temperature_time',
        ),
      );
    });

    it('locks the water amount of an espresso off', () => {
      const water = (espresso: boolean) =>
        brewFieldRows(method(), espresso).find(
          (row) => row.key === 'brew_quantity',
        );

      expect(water(true)).toEqual(
        jasmine.objectContaining({
          inForm: false,
          always: false,
          formLocked: true,
        }),
      );
      expect(water(false)).toEqual(
        jasmine.objectContaining({ inForm: true, formLocked: false }),
      );
    });

    it('tells a field preset only while presetting is on and the field is in the form', () => {
      const preparation = method();
      const grind = () =>
        brewFieldRows(preparation, false).find(
          (row) => row.key === 'grind_size',
        );

      expect(grind().prefilled).toBeFalse();
      expect(grind().preset).toBeUndefined();

      preparation.manage_parameters.set_last_coffee_brew = true;
      expect(grind().prefilled).toBeTrue();
      expect(grind().preset).toEqual({ on: true, locked: false });

      preparation.manage_parameters.grind_size = false;
      expect(grind().prefilled).toBeFalse();
      expect(grind().preset).toEqual({ on: true, locked: false });
    });

    it('offers the switches of the sheet the old tabs had, locked where they were', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      const row = (key: string) =>
        brewFieldRows(preparation, false).find((entry) => entry.key === key);

      // Photos are neither preset nor repeated, nor shown on the card.
      expect(row('attachments').preset).toBeUndefined();
      expect(row('attachments').repeat).toBeUndefined();
      expect(row('attachments').card).toBeUndefined();
      // The method is always taken over.
      expect(row('method_of_preparation').preset?.locked).toBeTrue();
      expect(row('grind_size').repeat).toEqual({ on: true, locked: false });
      expect(row('note').onCard).toBeFalse();

      preparation.repeat_coffee_parameters.repeat_coffee_active = false;
      expect(row('grind_size').repeat).toBeUndefined();
    });

    describe('the card', () => {
      /** A method with exactly `on` on the card. */
      function withCard(...on: string[]): Preparation {
        const preparation = method();
        const card =
          preparation.visible_list_view_parameters as unknown as Record<
            string,
            boolean
          >;
        for (const key of Object.keys(card)) {
          card[key] = on.includes(key);
        }
        return preparation;
      }
      const row = (preparation: Preparation, key: string, espresso = false) =>
        brewFieldRows(preparation, espresso).find((entry) => entry.key === key);

      it('offers every value of the card, dose and quantities too, none fixed', () => {
        const preparation = withCard();
        for (const key of [
          'grind_weight',
          'brew_quantity',
          'brew_beverage_quantity',
          'tds',
          'rating',
          'water',
        ]) {
          expect(row(preparation, key).card).toEqual({
            on: false,
            locked: false,
          });
        }
      });

      it('offers no switch for what the card always or never shows', () => {
        const preparation = withCard();
        // The bean heads the card, the method stands under it.
        expect(row(preparation, 'bean_type').card).toBeUndefined();
        expect(row(preparation, 'method_of_preparation').card).toBeUndefined();
        expect(row(preparation, 'mill_speed').card).toBeUndefined();
        // An espresso has no water amount to show.
        expect(row(preparation, 'brew_quantity', true).card).toBeUndefined();
      });

      it('locks the fields that are off once six are on the card', () => {
        const preparation = withCard(
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'tds',
        );
        expect(brewFieldCardCount(preparation, false)).toBe(6);
        expect(row(preparation, 'water').card).toEqual({
          on: false,
          locked: true,
        });
        expect(row(preparation, 'tds').card).toEqual({
          on: true,
          locked: false,
        });
      });

      it('leaves room on the card with five on', () => {
        const preparation = withCard(
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
        );
        expect(row(preparation, 'water').card?.locked).toBeFalse();
      });

      it('counts the bean age, but not the note, which has its own line', () => {
        const preparation = withCard(
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'bean_age_by_brew_date',
          'note',
        );
        expect(brewFieldCardCount(preparation, false)).toBe(6);
        expect(row(preparation, 'note').card).toEqual({
          on: true,
          locked: false,
        });
        expect(row(preparation, 'water').card?.locked).toBeTrue();
      });

      it('keeps more than six stored before the limit, all of them on', () => {
        // The defaults of a method have more than six on the card.
        const preparation = method();
        expect(brewFieldCardCount(preparation, false)).toBeGreaterThan(6);
        expect(row(preparation, 'grind_size').card).toEqual({
          on: true,
          locked: false,
        });
        expect(row(preparation, 'water').card?.locked).toBeTrue();
      });
    });

    it('offers repeating every field of the template, which has no switch for all to repeat', () => {
      const settings = method();
      settings.repeat_coffee_parameters.repeat_coffee_active = false;
      const grind = brewFieldRows(settings, false, true).find(
        (entry) => entry.key === 'grind_size',
      );
      expect(grind.repeat).toEqual({ on: true, locked: false });
    });

    describe('a change in the sheet', () => {
      it('switches a field that is off on with its preset', () => {
        const preparation = method();
        preparation.manage_parameters.mill_timer = false;
        const row = brewFieldRows(preparation, false).find(
          (entry) => entry.key === 'mill_timer',
        );
        expect(
          brewFieldSheetChange(row, 'default_last_coffee_parameters', true),
        ).toEqual({
          default_last_coffee_parameters: { mill_timer: true },
          manage_parameters: { mill_timer: true },
        });
      });

      it('changes only the switch otherwise', () => {
        const preparation = method();
        preparation.manage_parameters.mill_timer = false;
        const row = (key: string) =>
          brewFieldRows(preparation, false).find((entry) => entry.key === key);
        expect(
          brewFieldSheetChange(
            row('mill_timer'),
            'default_last_coffee_parameters',
            false,
          ),
        ).toEqual({ default_last_coffee_parameters: { mill_timer: false } });
        expect(
          brewFieldSheetChange(
            row('mill_timer'),
            'visible_list_view_parameters',
            true,
          ),
        ).toEqual({ visible_list_view_parameters: { mill_timer: true } });
        expect(
          brewFieldSheetChange(
            row('grind_size'),
            'default_last_coffee_parameters',
            true,
          ),
        ).toEqual({ default_last_coffee_parameters: { grind_size: true } });
      });
    });

    it('gathers the hints of a field once, for its sheet', () => {
      const brewQuantity = brewFieldRows(method(), false).find(
        (row) => row.key === 'brew_quantity',
      );

      expect(brewQuantity.hints).toEqual([
        'BREW_DATA_BREW_QUANTITY_TOOLTIP',
        'BREW_DATA_BREW_QUANTITY_TOOLTIP_BREW_RATIO',
      ]);
    });
  });
});
