import moment from 'moment';

import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardFields,
  brewCardLabel,
  brewWhen,
} from '../brew-card-rules';

const all = () => true;

describe('brew-card-rules', () => {
  it('shows six values closed and four more open, in the order of the card', () => {
    expect(brewCardFields(all, all)).toEqual({
      short: [
        'rating',
        'grind_weight',
        'quantity',
        'ratio',
        'brew_time',
        'grind_size',
      ],
      more: ['brew_temperature', 'tds', 'ey', 'mill'],
    });
  });

  it('leaves out a field switched off and moves the next one up', () => {
    const off = new Set(['rating', 'brew_time', 'tds']);
    const { short, more } = brewCardFields((param) => !off.has(param), all);
    expect(short).toEqual([
      'grind_weight',
      'quantity',
      'ratio',
      'grind_size',
      'brew_temperature',
      'mill',
    ]);
    // The extraction yield is switched with the TDS.
    expect(more).toEqual([
      'coffee_first_drip_time',
      'coffee_blooming_time',
      'other_quantity',
      'bean_weight_in',
    ]);
  });

  it('leaves out a field without a value', () => {
    const empty = new Set<BrewCardField>(['rating', 'ratio', 'grind_size']);
    const { short } = brewCardFields(all, (field) => !empty.has(field));
    expect(short).toEqual([
      'grind_weight',
      'quantity',
      'brew_time',
      'brew_temperature',
      'tds',
      'ey',
    ]);
  });

  it('shows dose, quantity and ratio of every brew, as the card always did', () => {
    const { short, more } = brewCardFields(() => false, all);
    expect(short).toEqual(['grind_weight', 'quantity', 'ratio']);
    expect(more).toEqual([]);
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
