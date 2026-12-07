import { DefaultBrewParameter } from '../../../classes/parameter/defaultBrewParameter';
import { ManageBrewParameter } from '../../../classes/parameter/manageBrewParameter';
import { BREW_ORDER_FIELDS, writtenBrewOrder } from '../brew-field-order-rules';
import { BrewFieldSets, brewFieldSummary } from '../brew-field-summary-rules';

/** Only bean and method in the form, nothing preset. */
function sets(
  inForm: readonly string[],
  preset: readonly string[] = [],
  presetOn = preset.length > 0,
): BrewFieldSets {
  const manage = Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, inForm.includes(key)]),
  );
  const defaults = Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, preset.includes(key)]),
  );
  return {
    manage_parameters: { ...manage, set_last_coffee_brew: presetOn },
    default_last_coffee_parameters: defaults,
    brew_order: writtenBrewOrder(['brew_time', 'grind_size', 'mill']),
  };
}

describe('brewFieldSummary', () => {
  it('counts the fields in the form of all fields, bean and method included', () => {
    const summary = brewFieldSummary(
      sets(['bean_type', 'method_of_preparation', 'grind_size', 'brew_time']),
      false,
    );

    expect(summary.inForm).toBe(4);
    // The temperature time is no field to choose while it is off.
    expect(summary.total).toBe(BREW_ORDER_FIELDS.length - 1);
  });

  it('counts the temperature time among all fields only while it is in the form', () => {
    const summary = brewFieldSummary(
      sets(['bean_type', 'brew_temperature_time']),
      false,
    );

    expect(summary).toEqual(
      jasmine.objectContaining({ inForm: 2, total: BREW_ORDER_FIELDS.length }),
    );
  });

  it('does not count the water amount of an espresso, which has none', () => {
    const on = ['bean_type', 'brew_quantity', 'brew_beverage_quantity'];

    expect(brewFieldSummary(sets(on), true).inForm).toBe(2);
    expect(brewFieldSummary(sets(on), false).inForm).toBe(3);
  });

  it('names no preset field while presetting from the last brew is off', () => {
    const summary = brewFieldSummary(
      sets(['grind_size', 'mill'], ['grind_size', 'mill'], false),
      false,
    );

    expect(summary.prefilled).toEqual([]);
  });

  it('names the preset fields of the form in the order of the form', () => {
    const summary = brewFieldSummary(
      sets(
        ['bean_type', 'method_of_preparation', 'mill', 'grind_size', 'tds'],
        ['bean_type', 'method_of_preparation', 'mill', 'grind_size', 'note'],
      ),
      false,
    );

    // The order starts with the time, the grind size and the grinder; the
    // method is the one the form is of, the note is not in the form.
    expect(summary.prefilled).toEqual(['grind_size', 'mill', 'bean_type']);
  });

  it('counts a switch an old method does not have as off', () => {
    const summary = brewFieldSummary(
      {
        manage_parameters: { bean_type: true, set_last_coffee_brew: true },
        default_last_coffee_parameters: {},
        brew_order: {},
      },
      false,
    );

    expect(summary).toEqual({
      inForm: 1,
      total: BREW_ORDER_FIELDS.length - 1,
      prefilled: [],
    });
  });

  it('counts the defaults of a new installation', () => {
    const summary = brewFieldSummary(
      {
        manage_parameters: new ManageBrewParameter(),
        default_last_coffee_parameters: new DefaultBrewParameter(),
        brew_order: {},
      },
      false,
    );

    expect(summary.inForm).toBe(
      Object.entries(new ManageBrewParameter()).filter(
        ([key, on]) => on && key !== 'set_last_coffee_brew',
      ).length,
    );
    expect(summary.prefilled).toEqual([]);
  });
});
