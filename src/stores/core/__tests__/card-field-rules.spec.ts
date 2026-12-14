import {
  CARD_FIELD_MAX,
  cardFieldCount,
  cardSwitch,
} from '../card-field-rules';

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

  it('lets a field go on while the card has room', () => {
    expect(cardSwitch(false, 5)).toEqual({ on: false, locked: false });
  });

  it('locks a field that is off once the card is full', () => {
    expect(cardSwitch(false, 6)).toEqual({ on: false, locked: true });
  });

  it('locks a field that is off on a card that holds more than six from before', () => {
    expect(cardSwitch(false, 9)).toEqual({ on: false, locked: true });
  });

  it('always lets a field on the card be taken off, also on a full card', () => {
    expect(cardSwitch(true, 6)).toEqual({ on: true, locked: false });
    expect(cardSwitch(true, 9)).toEqual({ on: true, locked: false });
  });
});
