import { DefaultBrewParameter } from '../../../classes/parameter/defaultBrewParameter';
import { ManageBrewParameter } from '../../../classes/parameter/manageBrewParameter';
import { RepeatBrewParameter } from '../../../classes/parameter/repeatBrewParameter';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { BREW_ORDER_FIELDS, writtenBrewOrder } from '../brew-field-order-rules';
import { brewFieldListed, brewFieldSummary } from '../brew-field-summary-rules';
import { StoredTemplateFields } from '../brew-takeover-rules';

/** Only bean and method in the form, nothing preset. */
function sets(
  inForm: readonly string[],
  preset: readonly string[] = [],
  presetOn = preset.length > 0,
): StoredTemplateFields {
  const manage = Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, inForm.includes(key)]),
  );
  const defaults = Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, preset.includes(key)]),
  );
  return {
    manage_parameters: { ...manage, set_last_coffee_brew: presetOn },
    default_last_coffee_parameters: defaults,
    repeat_coffee_parameters: {},
    brew_order: writtenBrewOrder(['brew_time', 'grind_size', 'mill']),
  } as unknown as StoredTemplateFields;
}

describe('brewFieldSummary', () => {
  it('counts the fields in the form of all fields, bean and method included', () => {
    const summary = brewFieldSummary(
      undefined,
      sets(['bean_type', 'method_of_preparation', 'grind_size', 'brew_time']),
    );

    expect(summary.inForm).toBe(4);
    // Neither bean feed and target nor, while it is off, the temperature time is one to choose.
    expect(summary.total).toBe(BREW_ORDER_FIELDS.length - 3);
    expect(summary.total).toBe(25);
  });

  it('counts the temperature time among all fields only while it is in the form', () => {
    const summary = brewFieldSummary(
      undefined,
      sets(['bean_type', 'brew_temperature_time']),
    );

    expect(summary).toEqual(
      jasmine.objectContaining({
        inForm: 3,
        total: BREW_ORDER_FIELDS.length - 2,
      }),
    );
  });

  it('has bean feed and target in no list of the fields, on or off', () => {
    for (const key of ['mill_feed', 'target_weight'] as const) {
      expect(brewFieldListed(sets([key]), key)).toBeFalse();
      expect(brewFieldListed(sets([]), key)).toBeFalse();
    }
    expect(brewFieldListed(sets([]), 'mill_speed')).toBeTrue();
  });

  it('does not count the water amount of an espresso, which has none', () => {
    const settings = sets([
      'bean_type',
      'brew_quantity',
      'brew_beverage_quantity',
    ]);
    const inForm = (style_type: PREPARATION_STYLE_TYPE) =>
      brewFieldSummary(
        { ...settings, use_custom_parameters: true, style_type },
        settings,
      ).inForm;

    // Bean and method are always there.
    expect(inForm(PREPARATION_STYLE_TYPE.ESPRESSO)).toBe(3);
    expect(inForm(PREPARATION_STYLE_TYPE.POUR_OVER)).toBe(4);
  });

  it('names no preset field while presetting from the last brew is off', () => {
    const summary = brewFieldSummary(
      undefined,
      sets(['grind_size', 'mill'], ['grind_size', 'mill'], false),
    );

    expect(summary.prefilled).toEqual([]);
  });

  it('names the preset fields of the form in the order of the form', () => {
    const summary = brewFieldSummary(
      undefined,
      sets(
        ['bean_type', 'method_of_preparation', 'mill', 'grind_size', 'tds'],
        ['bean_type', 'method_of_preparation', 'mill', 'grind_size', 'note'],
      ),
    );

    // The order starts with the time, the grind size and the grinder; the
    // method is the one the form is of, the note is not in the form.
    expect(summary.prefilled).toEqual(['grind_size', 'mill', 'bean_type']);
  });

  it('counts a switch an old method does not have as off', () => {
    const summary = brewFieldSummary(undefined, {
      manage_parameters: { bean_type: true, set_last_coffee_brew: true },
      default_last_coffee_parameters: {},
      repeat_coffee_parameters: {},
      brew_order: {},
    } as unknown as StoredTemplateFields);

    expect(summary).toEqual({
      // The method is always there.
      inForm: 2,
      total: BREW_ORDER_FIELDS.length - 3,
      prefilled: [],
    });
  });

  it('counts the defaults of a new installation', () => {
    const summary = brewFieldSummary(undefined, {
      manage_parameters: new ManageBrewParameter(),
      default_last_coffee_parameters: new DefaultBrewParameter(),
      repeat_coffee_parameters: new RepeatBrewParameter(),
      brew_order: {},
    });

    expect(summary.inForm).toBe(
      Object.entries(new ManageBrewParameter()).filter(
        ([key, on]) => on && key !== 'set_last_coffee_brew',
      ).length,
    );
    expect(summary.prefilled).toEqual([]);
  });
});
