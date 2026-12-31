import { BARISTA_SERIES, BREW_FORM, STORED_BREW } from '../brew-modes';
import { modeOfFormerForm } from '../former-form';

describe('The mode of the old form', () => {
  const NEW = { barista: false, edits: false };

  it('is that of the page that it serves, but for the weight at which a shot ends, which is the one of its start, and for what is told of the devices', () => {
    const stopWeight = 'heldAtStart';
    const tellsOfDevices = false;

    expect(modeOfFormerForm(NEW)).toEqual({
      ...BREW_FORM,
      stopWeight,
      tellsOfDevices,
    });
    expect(modeOfFormerForm({ ...NEW, edits: true })).toEqual({
      ...STORED_BREW,
      stopWeight,
      tellsOfDevices,
    });
    expect(modeOfFormerForm({ ...NEW, barista: true })).toEqual({
      ...BARISTA_SERIES,
      tellsOfDevices,
    });
  });
});
