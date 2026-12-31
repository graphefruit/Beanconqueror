import { BARISTA_SERIES, BREW_FORM, STORED_BREW } from '../brew-modes';

describe('The modes of a brew', () => {
  it('differ between a new and a stored one only in that no device hears of the stored one', () => {
    expect(STORED_BREW).toEqual({ ...BREW_FORM, stored: true });
  });

  it('protect the weight of a cup by the values that were found at machines', () => {
    expect(BREW_FORM.cup).toEqual({
      maxRise: 10,
      settleSeconds: null,
      taresNewOne: false,
    });
    expect(BARISTA_SERIES.cup).toEqual({
      maxRise: 5,
      settleSeconds: 6,
      taresNewOne: true,
    });
  });
});
