import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { brewFieldRows, brewOrderEntries } from '../brew-field-rows-rules';
import { takeOver } from '../brew-takeover-rules';

/** The rows of a method with its own fields, or of the template. */
function rowsOf(
  data: Preparation,
  espresso: boolean,
  template = false,
  settings = new Settings(),
) {
  const method = {
    ...data,
    use_custom_parameters: true,
    style_type: espresso
      ? PREPARATION_STYLE_TYPE.ESPRESSO
      : PREPARATION_STYLE_TYPE.POUR_OVER,
  };
  return brewFieldRows(
    data,
    espresso,
    template ? takeOver(undefined, data) : takeOver(method, settings),
    !template,
  );
}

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

    expect(entries.length).toBe(28);
    expect(entries.slice(14, 18)).toEqual([
      { key: 'brew_time', label: 'BREW_DATA_TIME' },
      { key: 'coffee_blooming_time', label: 'BREW_DATA_COFFEE_BLOOMING_TIME' },
      {
        key: 'coffee_first_drip_time',
        label: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      },
      { key: 'brew_temperature_time', label: 'BREW_DATA_TEMPERATURE_TIME' },
    ]);
  });

  it('fixes the fields that are always there, the brew quantity of an espresso as well', () => {
    const always = (espresso: boolean) =>
      rowsOf(new Preparation(), espresso)
        .filter((row) => row.always || row.formLocked)
        .map((row) => row.key);

    expect(always(false)).toEqual(['bean_type', 'method_of_preparation']);
    expect(always(true)).toContain('brew_quantity');
  });

  it('names the temperature time also as the surf time, with the hints of the field', () => {
    const method = new Preparation();
    // Listed only while it is in the form.
    method.manage_parameters.brew_temperature_time = true;
    const rows = rowsOf(method, false);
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
      const rows = rowsOf(method(), false);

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
        rowsOf(preparation, false).find((row) => row.key === 'mill'),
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
      const keys = () => rowsOf(preparation, false).map((row) => row.key);

      expect(keys()).not.toContain('brew_temperature_time');

      preparation.manage_parameters.brew_temperature_time = true;
      expect(keys().length).toBe(26);
      expect(keys().indexOf('brew_temperature_time')).toBe(
        readBrewFieldOrder(preparation.brew_order)
          // The one field that the list does not have.
          .filter((key) => key !== 'mill_feed')
          .indexOf('brew_temperature_time'),
      );
    });

    it('has bean and method always in the form, also where nothing is stored of them', () => {
      const old = method();
      delete old.manage_parameters.bean_type;
      delete old.manage_parameters.method_of_preparation;
      const rows = rowsOf(old, false).filter(({ key }) =>
        ['bean_type', 'method_of_preparation'].includes(key),
      );

      expect(
        rows.map(({ always, formLocked, inForm }) => [
          always,
          formLocked,
          inForm,
        ]),
      ).toEqual([
        [true, false, true],
        [true, false, true],
      ]);
    });

    it('locks the water amount of an espresso off', () => {
      const water = (espresso: boolean) =>
        rowsOf(method(), espresso).find((row) => row.key === 'brew_quantity');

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

    const rowOf = (rows: ReturnType<typeof rowsOf>, key: string) =>
      rows.find((row) => row.key === key);

    it('has the own choice of a method to change where its own switch is on', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      preparation.repeat_coffee_parameters.grind_size = false;
      const grind = rowOf(rowsOf(preparation, false), 'grind_size');

      expect(grind.fresh).toEqual({ on: true, fixed: false });
      expect(grind.repeated).toEqual({ on: false, fixed: false });
    });

    it('has the choice of the template only to read where the own switch is off', () => {
      const template = new Settings();
      template.manage_parameters.set_last_coffee_brew = true;
      template.default_last_coffee_parameters.mill = false;
      template.repeat_coffee_parameters.grind_size = false;
      const preparation = method();
      preparation.repeat_coffee_parameters.repeat_coffee_active = false;
      const rows = rowsOf(preparation, false, false, template);

      expect(rowOf(rows, 'grind_size').fresh).toEqual({
        on: true,
        fixed: true,
      });
      expect(rowOf(rows, 'mill').fresh).toEqual({ on: false, fixed: true });
      expect(rowOf(rows, 'grind_size').repeated).toEqual({
        on: false,
        fixed: true,
      });
    });

    it('has every choice of the template to change, which has no switch for all to repeat', () => {
      const settings = method();
      settings.repeat_coffee_parameters.repeat_coffee_active = false;
      const grind = rowOf(rowsOf(settings, false, true), 'grind_size');

      expect(grind.repeated).toEqual({ on: true, fixed: false });
    });

    it('never takes the method, the brew time or photos over, but the bean', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      const rows = rowsOf(preparation, false);

      for (const key of [
        'method_of_preparation',
        'set_custom_brew_time',
        'attachments',
      ]) {
        expect(rowOf(rows, key).fresh).withContext(key).toBeUndefined();
        expect(rowOf(rows, key).repeated).withContext(key).toBeUndefined();
      }
      expect(rowOf(rows, 'bean_type').always).toBeTrue();
      expect(rowOf(rows, 'bean_type').fresh.on).toBeTrue();
    });

    it('keeps what is set for a field out of the form', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      const grind = () => rowOf(rowsOf(preparation, false), 'grind_size');
      const { fresh, repeated, cardLevel } = grind();
      expect([fresh.on, repeated.on, cardLevel]).toEqual([
        true,
        true,
        'standard',
      ]);

      preparation.manage_parameters.grind_size = false;

      expect(grind()).toEqual(
        jasmine.objectContaining({ inForm: false, fresh, repeated, cardLevel }),
      );
    });

    it('takes nothing over in the first drip that a filter without own fields does not have', () => {
      const settings = new Settings();
      settings.manage_parameters.set_last_coffee_brew = true;
      settings.manage_parameters.coffee_first_drip_time = true;
      const following = (style: PREPARATION_STYLE_TYPE) =>
        rowOf(
          brewFieldRows(
            settings,
            style === PREPARATION_STYLE_TYPE.ESPRESSO,
            takeOver(
              {
                ...settings,
                use_custom_parameters: false,
                style_type: style,
              },
              settings,
            ),
            false,
          ),
          'coffee_first_drip_time',
        );
      const filter = following(PREPARATION_STYLE_TYPE.POUR_OVER);
      expect(filter.inForm).toBeTrue();
      expect(filter.espressoOnly).toBeTrue();
      expect(filter.fresh).toBeUndefined();

      const espresso = following(PREPARATION_STYLE_TYPE.ESPRESSO);
      expect(espresso.espressoOnly).toBeFalse();
      expect(espresso.fresh).toBeDefined();
      // The template is the form of both, and can choose it.
      const template = rowOf(
        brewFieldRows(settings, false, takeOver(undefined, settings), false),
        'coffee_first_drip_time',
      );
      expect(template.espressoOnly).toBeTrue();
      expect(template.fresh).toBeDefined();
    });

    it('names the view of the card that shows a field first', () => {
      const preparation = method();
      preparation.visible_list_view_parameters.tds = false;
      const level = (key: string, espresso = false) =>
        rowOf(rowsOf(preparation, espresso), key).cardLevel;

      expect(level('grind_weight')).toBe('compact');
      expect(level('grind_size')).toBe('standard');
      expect(level('tds')).toBe('detailed');
      preparation.card_view = { detailed: [] };
      expect(level('tds')).toBe('none');
      // The bean heads the card, the method stands under it, the speed beside the grind.
      for (const key of ['bean_type', 'method_of_preparation', 'mill_speed']) {
        expect(level(key)).withContext(key).toBeUndefined();
      }
      // An espresso has no water amount to show.
      expect(level('brew_quantity', true)).toBeUndefined();
      expect(level('brew_beverage_quantity', true)).toBe('compact');
    });

    it('has the note on the card by a switch of its own, without a view', () => {
      const preparation = method();
      const note = () => rowOf(rowsOf(preparation, false), 'note');
      expect(note().cardLevel).toBeUndefined();
      expect(note().cardNote).toBeFalse();

      preparation.visible_list_view_parameters.note = true;
      expect(note().cardNote).toBeTrue();
      expect(
        rowOf(rowsOf(preparation, false), 'rating').cardNote,
      ).toBeUndefined();
    });

    it('of an old method without the newer switches is off', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      const stored = preparation as unknown as Record<
        string,
        Record<string, unknown>
      >;
      for (const set of [
        'manage_parameters',
        'default_last_coffee_parameters',
        'visible_list_view_parameters',
        'repeat_coffee_parameters',
      ]) {
        delete stored[set].vessel;
        delete stored[set].bean_weight_in;
      }

      for (const key of ['vessel', 'bean_weight_in']) {
        const row = rowOf(rowsOf(preparation, false), key);
        expect(row.inForm).toBeFalse();
        expect(row.fresh.on).toBeFalse();
      }
    });

    it('gathers the hints of a field once, for its sheet', () => {
      const brewQuantity = rowsOf(method(), false).find(
        (row) => row.key === 'brew_quantity',
      );

      expect(brewQuantity.hints).toEqual([
        'BREW_DATA_BREW_QUANTITY_TOOLTIP',
        'BREW_DATA_BREW_QUANTITY_TOOLTIP_BREW_RATIO',
      ]);
    });
  });
});
