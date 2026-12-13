import moment from 'moment';

import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardFields,
  brewCardLabel,
  brewCardParams,
  brewWhen,
} from '../brew-card-rules';

const all = () => true;

describe('brew-card-rules', () => {
  it('shows the first six chosen values closed and four more open, in the order of the card', () => {
    expect(brewCardFields(all, all, false)).toEqual({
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
    const { short } = brewCardFields(all, (field) => !empty.has(field), false);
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
    const { short, more } = brewCardFields(() => false, all, false);
    expect(short).toEqual([]);
    expect(more).toEqual([]);
  });

  it('shows the ratio only with both dose and quantity on the card', () => {
    const chosen = new Set(['grind_weight', 'brew_time']);
    const { short } = brewCardFields((param) => chosen.has(param), all, false);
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
      brewCardFields((param) => chosen.has(param), all, true).short,
    ).toEqual(['quantity']);
    expect(
      brewCardFields((param) => chosen.has(param), all, false).short,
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
