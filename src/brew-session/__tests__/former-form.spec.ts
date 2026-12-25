import { BARISTA_SERIES, BREW_FORM, STORED_BREW } from '../brew-modes';
import { modeOfFormerForm } from '../former-form';

describe('The mode of the old form', () => {
  const NEW = { barista: false, edits: false };

  it('is that of the page that it serves, but for the weight at which a shot ends: that is the one of its start', () => {
    const stopWeight = 'heldAtStart';

    expect(modeOfFormerForm(NEW)).toEqual({ ...BREW_FORM, stopWeight });
    expect(modeOfFormerForm({ ...NEW, edits: true })).toEqual({
      ...STORED_BREW,
      stopWeight,
    });
    expect(modeOfFormerForm({ ...NEW, barista: true })).toBe(BARISTA_SERIES);
  });
});
