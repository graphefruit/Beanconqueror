import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import {
  BREW_FORM_FIELDS,
  brewFieldLayout,
  BrewFieldTable,
} from '../../../brew-session/rules/brewFieldLayout';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { DRAFT_FIELDS, DRAFT_KEYS, EMPTY_VALUES } from '../brew-draft';
import { emptiedOnSave } from '../brew-draft-rules';
import {
  BREW_FIELD_TOPIC,
  BREW_ORDER_FIELDS,
  BrewOrderField,
  DEFAULT_BREW_FIELD_ORDER,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { brewFieldRows } from '../brew-field-rows-rules';
import { fieldLabel, FieldMethod, shownFields } from '../brew-field-rules';
import { BREW_FIELDS, BrewField, BrewFieldKey } from '../brew-fields';
import { takeOver } from '../brew-takeover-rules';
import { MEASURED_BREW_FIELDS } from '../brew-visibility-rules';

const KEYS = Object.keys(BREW_FIELDS) as BrewFieldKey[];
/** Values the tables of today do not have: form and details place them in their markup. */
const NEW: readonly string[] = ['brew_ratio', 'grams_per_liter'];

const byName = (keys: readonly string[]) => [...keys].sort();
const keysOf = (table: BrewFieldTable) =>
  table.map(({ key }) => key).filter((key) => key !== 'blocks');

/**
 * As long as the form of today is there, it goes by a table of its own. This list has to say
 * the same, but for what is decided otherwise.
 */
describe('the one list of the fields', () => {
  it('has those of the form, and two values that are worked out besides', () => {
    const known = KEYS.filter((key) => !NEW.includes(key));

    expect(byName(known)).toEqual(byName(keysOf(BREW_FORM_FIELDS)));
  });

  describe('shows the same as it does', () => {
    /** What decides about other fields as well; each of the rest only about itself. */
    const TOGETHER: readonly BrewOrderField[] = [
      'grind_weight',
      'brew_quantity',
      'brew_beverage_quantity',
      'tds',
      'brew_time',
      'coffee_first_drip_time',
    ];
    /** But for bean and method, which nobody can switch off any more. */
    const ALONE = BREW_ORDER_FIELDS.filter(
      (key) =>
        !TOGETHER.includes(key) &&
        key !== 'bean_type' &&
        key !== 'method_of_preparation',
    );

    /** Which are switched off: any of those together, and of the rest one or all but one. */
    function* offs(): Generator<readonly BrewOrderField[]> {
      for (let bits = 0; bits < 2 ** TOGETHER.length; bits++) {
        yield TOGETHER.filter((_key, at) => bits & (1 << at));
      }
      for (const key of ALONE) {
        yield [key];
        yield ALONE.filter((each) => each !== key);
      }
    }

    /** A grinder with everything, as the list for the settings asks for none. */
    const ABLE = {
      has_timer: true,
      has_adjustable_speed: true,
      has_adjustable_feed: true,
    };
    const fields = (
      off: readonly BrewOrderField[],
      order: BrewOrderField[],
    ) => ({
      manage_parameters: Object.fromEntries(
        BREW_ORDER_FIELDS.map((key) => [key, !off.includes(key)]),
      ),
      brew_order: writtenBrewOrder(order),
    });

    for (const style of [
      PREPARATION_STYLE_TYPE.ESPRESSO,
      PREPARATION_STYLE_TYPE.FULL_IMMERSION,
    ]) {
      for (const own of [false, true]) {
        it(`in the same order, with the style ${style} and ${own ? 'own' : 'no own'} fields`, () => {
          for (const order of [
            // Two that somebody has sorted; until then this list has an order of its own.
            [...BREW_ORDER_FIELDS],
            [...DEFAULT_BREW_FIELD_ORDER].reverse(),
          ]) {
            for (const off of offs()) {
              const chosen = fields(off, order);
              const other = fields([], [...BREW_ORDER_FIELDS]);
              const settings = own ? other : chosen;
              const method: FieldMethod = {
                ...(own ? chosen : other),
                use_custom_parameters: own,
                style_type: style,
              };

              const shown = shownFields(settings, method, ABLE);

              expect(shown.filter((key) => !NEW.includes(key)))
                .withContext(`without ${off.join(', ')}`)
                .toEqual(
                  brewFieldLayout(BREW_FORM_FIELDS, settings, method).filter(
                    (key) => key !== 'blocks',
                  ) as BrewFieldKey[],
                );
            }
          }
        });
      }
    }
  });

  it('has speed, feed and timer when saving keeps them, which goes by the grinder', () => {
    const everything = Object.fromEntries(
      DRAFT_FIELDS.map((field) => [field, true]),
    );
    for (const has_timer of [true, false]) {
      for (const has of [true, false]) {
        const mill = {
          has_timer,
          has_adjustable_speed: has,
          has_adjustable_feed: !has,
        };
        const emptied = Object.keys(
          emptiedOnSave(EMPTY_VALUES, {
            parameters: everything,
            mill,
            measured: new Set(),
          }),
        );
        const shown = shownFields(
          { manage_parameters: everything, brew_order: {} },
          undefined,
          mill,
        );

        for (const key of ['mill_timer', 'mill_speed', 'mill_feed'] as const) {
          expect(shown.includes(key)).toBe(!emptied.includes(key));
        }
      }
    }
  });

  it('has always what the choice of the fields does not let go', () => {
    const sets = {
      manage_parameters: Object.fromEntries(
        BREW_ORDER_FIELDS.map((key) => [key, true]),
      ),
      default_last_coffee_parameters: {},
      visible_list_view_parameters: {},
      repeat_coffee_parameters: {},
      brew_order: {},
    };

    expect(BREW_ORDER_FIELDS.filter((key) => BREW_FIELDS[key].always)).toEqual(
      brewFieldRows(sets, false, takeOver(undefined, new Settings()))
        .filter((row) => row.always)
        .map(({ key }) => key),
    );
  });

  it('puts into the result what the order counts as measured', () => {
    for (const key of BREW_ORDER_FIELDS) {
      expect(BREW_FIELDS[key].before === 'result')
        .withContext(key)
        .toBe(BREW_FIELD_TOPIC[key] === 'measured');
    }
  });

  it('knows for each time and amount who measures it', () => {
    const measured = DRAFT_FIELDS.filter(
      (field) =>
        BREW_FIELDS[field].measuredAs || BREW_FIELDS[field].kind === 'clock',
    );
    // Told by a machine as the shot begins, and taken before the brew.
    const besides = ['brew_temperature', 'pressure_profile', 'mill_timer'];

    expect(byName(measured)).toEqual(
      byName([...MEASURED_BREW_FIELDS, ...besides]),
    );
  });

  it('enters each field as a brew stores it', () => {
    const TYPE_OF: Partial<Record<BrewField['kind'], string>> = {
      choice: 'string',
      choices: 'object',
      grind: 'string',
      text: 'string',
      note: 'string',
      number: 'number',
      amount: 'number',
      time: 'number',
      clock: 'number',
      stars: 'number',
    };
    for (const field of DRAFT_FIELDS) {
      const { kind, unit } = BREW_FIELDS[field];
      const keys = DRAFT_KEYS[field];
      const has = (ending: string) => keys.some((key) => key.endsWith(ending));

      expect(typeof EMPTY_VALUES[keys[0]])
        .withContext(field)
        .toBe(TYPE_OF[kind]);
      expect(has('quantity_type'))
        .withContext(`${field}, unit`)
        .toBe(kind === 'amount');
      expect(has('_milliseconds'))
        .withContext(`${field}, milliseconds`)
        .toBe(kind === 'time' || kind === 'clock');
      expect(unit !== undefined)
        .withContext(`${field}, unit beside it`)
        // No grinder says what it counts its feed in.
        .toBe(kind === 'number' && field !== 'mill_feed');
    }
  });

  it('names each field in both languages', () => {
    for (const texts of [de, en] as Record<string, unknown>[]) {
      for (const key of KEYS) {
        expect(texts[fieldLabel(key)] ?? '')
          .withContext(key)
          .toMatch(/\S/);
      }
      expect(texts.MILL_SPEED_UNIT ?? '').toMatch(/\S/);
    }
  });
});
