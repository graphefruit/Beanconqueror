import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { writtenBrewOrder } from '../../../stores/brews/brew-field-order-rules';
import {
  brewOrderEntries,
  brewParameterRows,
  DEFAULT_ROWS,
  LIST_VIEW_ROWS,
  MANAGE_ROWS,
} from '../brew-order';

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
});
