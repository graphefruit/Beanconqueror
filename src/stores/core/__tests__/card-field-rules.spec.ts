import { CARD_FIELD_MAX, cardFieldCount } from '../card-field-rules';

describe('card field rules', () => {
  it('allows six fields on a card', () => {
    expect(CARD_FIELD_MAX).toBe(6);
  });

  it('counts the fields of the card that are switched on', () => {
    const set = { rating: true, brew_time: true, tds: false, note: true };
    expect(cardFieldCount(set, ['rating', 'brew_time', 'tds'])).toBe(2);
    expect(cardFieldCount(set, [])).toBe(0);
  });

  it('counts a field missing in an older set as off', () => {
    expect(cardFieldCount({ rating: true }, ['rating', 'water'])).toBe(1);
  });
});
