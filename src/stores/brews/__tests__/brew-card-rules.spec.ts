import moment from 'moment';

import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardFields,
  brewCardLabel,
  brewCardNoteShown,
  brewCardParams,
  brewWhen,
} from '../brew-card-rules';
import { BREW_ORDER_FIELDS } from '../brew-field-order-rules';

const all = () => true;
/** Every field in the form. */
const form = {
  manage_parameters: Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, true]),
  ),
};
/** The form without `off`. */
const formWithout = (...off: string[]) => ({
  manage_parameters: Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, !off.includes(key)]),
  ),
});

describe('brew-card-rules', () => {
  it('shows the first six chosen values closed and four more open, in the order of the card', () => {
    expect(brewCardFields(all, all, form, false)).toEqual({
      // The ratio stands with dose and quantity, the yield with the TDS; neither is chosen itself.
      short: [
        'rating',
        'grind_weight',
        'quantity',
        'ratio',
        'brew_time',
        'grind_size',
        'brew_temperature',
      ],
      more: [
        'tds',
        'ey',
        'mill',
        'coffee_first_drip_time',
        'coffee_blooming_time',
      ],
    });
  });

  it('leaves out a field switched off and moves the next one up', () => {
    const off = new Set(['rating', 'brew_time', 'tds']);
    const { short, more } = brewCardFields(
      (param) => !off.has(param),
      all,
      form,
      false,
    );
    expect(short).toEqual([
      'grind_weight',
      'quantity',
      'ratio',
      'grind_size',
      'brew_temperature',
      'mill',
      'coffee_first_drip_time',
    ]);
    // The extraction yield is switched with the TDS.
    expect(more).toEqual([
      'coffee_blooming_time',
      'other_quantity',
      'bean_weight_in',
      'mill_timer',
    ]);
  });

  it('leaves out a field without a value', () => {
    const empty = new Set<BrewCardField>(['rating', 'ratio', 'grind_size']);
    const { short } = brewCardFields(
      all,
      (field) => !empty.has(field),
      form,
      false,
    );
    expect(short).toEqual([
      'grind_weight',
      'quantity',
      'brew_time',
      'brew_temperature',
      'tds',
      'ey',
      'mill',
    ]);
  });

  it('shows dose and quantity only when they are chosen, as every other value', () => {
    const { short, more } = brewCardFields(() => false, all, form, false);
    expect(short).toEqual([]);
    expect(more).toEqual([]);
  });

  it('shows the ratio only with both dose and quantity on the card', () => {
    const chosen = new Set(['grind_weight', 'brew_time']);
    const { short } = brewCardFields(
      (param) => chosen.has(param),
      all,
      form,
      false,
    );
    expect(short).toEqual(['grind_weight', 'brew_time']);
  });

  it('shows the six values a user chose, whatever their place in the card', () => {
    const chosen = new Set([
      'water',
      'vessel',
      'mill_timer',
      'coffee_type',
      'brew_temperature_time',
      'bean_age_by_brew_date',
    ]);
    const { short, more } = brewCardFields(
      (param) => chosen.has(param),
      all,
      form,
      false,
    );
    expect(short).toEqual([
      'mill_timer',
      'water',
      'vessel',
      'coffee_type',
      'bean_age_by_brew_date',
      'brew_temperature_time',
    ]);
    expect(more).toEqual([]);
  });

  it('takes the quantity of an espresso from its beverage and the other from the water', () => {
    const chosen = new Set(['brew_beverage_quantity']);
    expect(
      brewCardFields((param) => chosen.has(param), all, form, true).short,
    ).toEqual(['quantity']);
    expect(
      brewCardFields((param) => chosen.has(param), all, form, false).short,
    ).toEqual(['other_quantity']);
  });

  it('offers a switch for every chosen value, without the water of an espresso', () => {
    expect(brewCardParams(false)).toContain('brew_quantity');
    expect(brewCardParams(false)).toContain('grind_weight');
    expect(brewCardParams(true)).not.toContain('brew_quantity');
    expect(brewCardParams(true)).toContain('brew_beverage_quantity');
    expect(new Set(brewCardParams(false)).size).toBe(
      brewCardParams(false).length,
    );
  });

  it('shows no value of a field that is not in the form, and moves the next one up', () => {
    const { short, more } = brewCardFields(
      all,
      all,
      formWithout('grind_weight', 'rating'),
      false,
    );
    // Without the dose there is no ratio and no yield either.
    expect(short).toEqual([
      'quantity',
      'brew_time',
      'grind_size',
      'brew_temperature',
      'tds',
      'mill',
    ]);
    expect(more).toEqual([
      'coffee_first_drip_time',
      'coffee_blooming_time',
      'other_quantity',
      'bean_weight_in',
    ]);
  });

  it('shows the value again once its field is back in the form', () => {
    expect(
      brewCardFields(all, all, formWithout('rating'), false).short,
    ).not.toContain('rating');
    expect(brewCardFields(all, all, form, false).short).toContain('rating');
  });

  it('takes the beverage of an espresso from its field and shows no water amount', () => {
    const espresso = brewCardFields(all, all, form, true);
    expect(espresso.short).toContain('quantity');
    expect([...espresso.short, ...espresso.more]).not.toContain(
      'other_quantity',
    );
    const noBeverage = brewCardFields(
      all,
      all,
      formWithout('brew_beverage_quantity'),
      true,
    );
    expect(noBeverage.short).not.toContain('quantity');
    expect(noBeverage.short).not.toContain('ratio');
    expect(noBeverage.short).not.toContain('ey');
  });

  it('shows the bean age only with the bean in the form', () => {
    const shown = (sets: { manage_parameters: object }) => {
      const { short, more } = brewCardFields(
        (param) => param === 'bean_age_by_brew_date',
        (field) => field === 'bean_age_by_brew_date',
        sets,
        false,
      );
      return [...short, ...more];
    };
    expect(shown(form)).toEqual(['bean_age_by_brew_date']);
    expect(shown(formWithout('bean_type'))).toEqual([]);
  });

  it('reads the fields of an older method that lacks newer switches as not in the form', () => {
    // A method stored before water, vessel and dose in were fields.
    const older = { manage_parameters: { ...formWithout().manage_parameters } };
    for (const key of ['water', 'vessel', 'bean_weight_in']) {
      delete (older.manage_parameters as Record<string, boolean>)[key];
    }
    const { short, more } = brewCardFields(
      (param) => ['water', 'vessel', 'bean_weight_in'].includes(param),
      all,
      older,
      false,
    );
    expect([...short, ...more]).toEqual([]);
  });

  it('shows the note only while it is switched on and in the form', () => {
    expect(brewCardNoteShown(true, form)).toBeTrue();
    expect(brewCardNoteShown(false, form)).toBeFalse();
    expect(brewCardNoteShown(true, formWithout('note'))).toBeFalse();
  });

  it('names every value', () => {
    expect(
      Object.values(BREW_CARD_LABELS).every((key) => key !== ''),
    ).toBeTrue();
  });

  it('names the quantity of an espresso as its beverage and the other as water', () => {
    expect(brewCardLabel('quantity', false)).toBe('BREW_DATA_BREW_QUANTITY');
    expect(brewCardLabel('quantity', true)).toBe(
      'BREW_DATA_BREW_BEVERAGE_QUANTITY',
    );
    expect(brewCardLabel('other_quantity', true)).toBe(
      'BREW_DATA_BREW_QUANTITY',
    );
    expect(brewCardLabel('rating', true)).toBe('BREW_DATA_RATING');
  });

  describe('brewWhen', () => {
    const now = moment('2026-12-06T20:00:00');
    const words = { today: 'Heute', yesterday: 'Gestern' };
    const at = (text: string) => moment(text).unix();

    it('says today and yesterday by the day, not by 24 hours', () => {
      expect(
        brewWhen(at('2026-12-06T08:14:00'), 'DD.MM.YYYY', words, now),
      ).toEqual({
        date: 'Heute',
        time: '08:14',
      });
      expect(
        brewWhen(at('2026-12-05T23:59:00'), 'DD.MM.YYYY', words, now).date,
      ).toBe('Gestern');
    });

    it('writes an older day in the format of the settings', () => {
      expect(
        brewWhen(at('2026-12-04T17:05:00'), 'DD.MM.YYYY', words, now),
      ).toEqual({ date: '04.12.2026', time: '17:05' });
    });
  });
});
