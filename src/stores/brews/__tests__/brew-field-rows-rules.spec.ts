import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import {
  brewFieldRows,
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
      // The method is always taken over; the card always names the bean.
      expect(row('method_of_preparation').preset?.locked).toBeTrue();
      expect(row('bean_type').card).toEqual({ on: true, locked: true });
      expect(row('grind_size').repeat).toEqual({ on: true, locked: false });
      expect(row('grind_size').onCard).toBeTrue();
      expect(row('note').onCard).toBeFalse();

      preparation.repeat_coffee_parameters.repeat_coffee_active = false;
      expect(row('grind_size').repeat).toBeUndefined();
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
