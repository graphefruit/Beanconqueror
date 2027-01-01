import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import {
  brewFieldCardCount,
  brewFieldRows,
  brewOrderEntries,
} from '../brew-field-rows-rules';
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
    template,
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

    it('tells a field preset only while presetting is on and the field is in the form', () => {
      const preparation = method();
      const grind = () =>
        rowsOf(preparation, false).find((row) => row.key === 'grind_size');

      expect(grind().prefilled).toBeFalse();
      expect(grind().preset).toBeUndefined();

      preparation.manage_parameters.set_last_coffee_brew = true;
      expect(grind().prefilled).toBeTrue();
      expect(grind().preset).toEqual({ on: true });

      preparation.manage_parameters.grind_size = false;
      expect(grind().prefilled).toBeFalse();
      expect(grind().preset).toBeUndefined();
    });

    it('tells a field preset where only the template starts a brew, without a switch for it', () => {
      const template = new Settings();
      template.manage_parameters.set_last_coffee_brew = true;
      template.default_last_coffee_parameters.mill = false;
      const row = (key: string) =>
        rowsOf(method(), false, false, template).find(
          (each) => each.key === key,
        );

      expect(row('grind_size').prefilled).toBeTrue();
      expect(row('mill').prefilled).toBeFalse();
      expect(row('grind_size').preset).toBeUndefined();
    });

    it('tells a field repeated by the choice that counts, and only while it is in the form', () => {
      const template = new Settings();
      const preparation = method();
      preparation.repeat_coffee_parameters.grind_size = true;
      const grind = () =>
        rowsOf(preparation, false, false, template).find(
          (row) => row.key === 'grind_size',
        );

      // Without a choice of its own, a method repeats by that of the template.
      preparation.repeat_coffee_parameters.repeat_coffee_active = false;
      expect(grind().repeat).toBeUndefined();
      expect(grind().repeated).toBeTrue();
      template.repeat_coffee_parameters.grind_size = false;
      expect(grind().repeated).toBeFalse();

      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      expect(grind().repeated).toBeTrue();

      preparation.repeat_coffee_parameters.grind_size = false;
      expect(grind().repeated).toBeFalse();

      preparation.repeat_coffee_parameters.grind_size = true;
      preparation.manage_parameters.grind_size = false;
      expect(grind().repeated).toBeFalse();
    });

    it('offers the switches of the sheet the old tabs had', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      const row = (key: string) =>
        rowsOf(preparation, false).find((entry) => entry.key === key);

      // Photos are neither preset nor repeated, nor shown on the card.
      expect(row('attachments').preset).toBeUndefined();
      expect(row('attachments').repeat).toBeUndefined();
      expect(row('attachments').card).toBeUndefined();
      expect(row('grind_size').repeat).toEqual({ on: true });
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
        // Only a field in the form is on the card.
        Object.assign(preparation.manage_parameters, {
          tds: true,
          water: true,
          bean_weight_in: true,
        });
        return preparation;
      }
      const row = (preparation: Preparation, key: string, espresso = false) =>
        rowsOf(preparation, espresso).find((entry) => entry.key === key);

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

      it('locks the fields that are off once standard holds six of its own, beside compact', () => {
        // Dose and quantity are compact as delivered, with their own room.
        const preparation = withCard(
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'tds',
          'mill',
          'brew_temperature',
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

      it('leaves room on the card with five of its own in standard', () => {
        const preparation = withCard(
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'tds',
          'mill',
        );
        expect(brewFieldCardCount(preparation, false)).toBe(5);
        expect(row(preparation, 'water').card?.locked).toBeFalse();
      });

      it('counts the bean age, but not the note, which has its own line', () => {
        const preparation = withCard(
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'tds',
          'mill',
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
        preparation.manage_parameters.water = true;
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
      const grind = rowsOf(settings, false, true).find(
        (entry) => entry.key === 'grind_size',
      );
      expect(grind.repeat).toEqual({ on: true });
    });

    describe('a field out of the form', () => {
      it('is neither on the card nor preset nor repeated, and keeps what is stored', () => {
        const preparation = method();
        preparation.manage_parameters.set_last_coffee_brew = true;
        preparation.repeat_coffee_parameters.repeat_coffee_active = true;
        preparation.visible_list_view_parameters.grind_size = true;
        preparation.default_last_coffee_parameters.grind_size = true;
        preparation.repeat_coffee_parameters.grind_size = true;
        preparation.manage_parameters.grind_size = false;
        const grind = () =>
          rowsOf(preparation, false).find((row) => row.key === 'grind_size');

        expect(grind()).toEqual(
          jasmine.objectContaining({
            inForm: false,
            prefilled: false,
            onCard: false,
            repeated: false,
            preset: undefined,
            card: undefined,
            repeat: undefined,
          }),
        );

        // On again, it has its settings back.
        preparation.manage_parameters.grind_size = true;
        expect(grind()).toEqual(
          jasmine.objectContaining({
            onCard: true,
            repeated: true,
            preset: { on: true },
            card: jasmine.objectContaining({ on: true }),
            repeat: { on: true },
          }),
        );
      });

      it('keeps its place on the card, so on again it fits', () => {
        const preparation = method();
        const card =
          preparation.visible_list_view_parameters as unknown as Record<
            string,
            boolean
          >;
        for (const key of Object.keys(card)) {
          card[key] = [
            'rating',
            'grind_weight',
            'brew_quantity',
            'brew_time',
            'grind_size',
            'coffee_blooming_time',
            'tds',
            'mill',
          ].includes(key);
        }
        expect(brewFieldCardCount(preparation, false)).toBe(6);

        preparation.manage_parameters.grind_size = false;

        // As in the editor of the views: it counts out of the form too.
        expect(brewFieldCardCount(preparation, false)).toBe(6);
        expect(
          rowsOf(preparation, false).find(
            (row) => row.key === 'brew_temperature',
          ).card,
        ).toEqual({ on: false, locked: true });
      });

      it('of an old method without the newer switches is off, with nothing to set', () => {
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
          expect(
            rowsOf(preparation, false).find((row) => row.key === key),
          ).toEqual(
            jasmine.objectContaining({
              inForm: false,
              onCard: false,
              preset: undefined,
              card: undefined,
            }),
          );
        }
      });
    });

    it('offers no preset or repeat for the method, which they would not change, but for the bean', () => {
      const preparation = method();
      preparation.manage_parameters.set_last_coffee_brew = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      const row = (key: string) =>
        rowsOf(preparation, false).find((entry) => entry.key === key);

      expect(row('method_of_preparation').preset).toBeUndefined();
      expect(row('method_of_preparation').repeat).toBeUndefined();
      expect(row('bean_type').always).toBeTrue();
      expect(row('bean_type').preset).toEqual({ on: true });
      expect(row('bean_type').repeat).toEqual({ on: true });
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
