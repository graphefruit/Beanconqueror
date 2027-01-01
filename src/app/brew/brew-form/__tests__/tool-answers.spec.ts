import type { FieldView } from '../../../../stores/brews/field-view';
import { withAnswers, type ToolAnswers } from '../tool-answers';

const BEVERAGE: FieldView = {
  key: 'brew_beverage_quantity',
  label: 'BREW_DATA_BREW_BEVERAGE_QUANTITY',
  text: '221,5',
  number: 221.5,
  from: 'device',
  state: 'open',
  fresh: false,
  tools: ['scale'],
};
const TDS: FieldView = {
  ...BEVERAGE,
  key: 'tds',
  label: 'BREW_CARD_TDS',
  text: '',
  number: undefined,
  from: 'empty',
  tools: ['refractometer', 'brixCalculator'],
};

const NONE: ToolAnswers = { remarks: {}, isReading: false };

describe('what the tools of a field have to say there', () => {
  it('is nothing before one was used', () => {
    expect(withAnswers(BEVERAGE, NONE)).toEqual(BEVERAGE);
  });

  it('is at the field where somebody has tapped, and at no other', () => {
    const last = { field: 'brew_beverage_quantity', taken: 3 } as const;

    expect(withAnswers(BEVERAGE, { ...NONE, last })).toEqual({
      ...BEVERAGE,
      taken: 3,
    });
    expect(withAnswers(TDS, { ...NONE, last })).toEqual(TDS);
  });

  it('is what the scale shows where there was nothing to take', () => {
    const last = { field: 'brew_beverage_quantity', shows: '0 g' } as const;

    expect(withAnswers(BEVERAGE, { ...NONE, last }).scaleShows).toBe('0 g');
  });

  it('is a remark for as long as the field has the number it was made of', () => {
    const remarks = {
      brew_beverage_quantity: { number: 221.5, note: 'Vessel subtracted' },
    };

    expect(withAnswers(BEVERAGE, { ...NONE, remarks }).note).toBe(
      'Vessel subtracted',
    );
    const typed = { ...BEVERAGE, text: '220', number: 220 };
    expect(withAnswers(typed, { ...NONE, remarks })).toEqual(typed);
  });

  it('is a remark on an empty field as well, until something stands there', () => {
    const remarks = { tds: { number: undefined, hint: 'No answer' } };

    expect(withAnswers(TDS, { ...NONE, remarks }).hint).toBe('No answer');
    const typed = { ...TDS, text: '1,4', number: 1.4 };
    expect(withAnswers(typed, { ...NONE, remarks })).toEqual(typed);
  });

  it('is that the refractometer reads, where it can be asked', () => {
    const answers = { ...NONE, isReading: true };

    expect(withAnswers(TDS, answers).isReading).toBeTrue();
    expect(withAnswers(BEVERAGE, answers)).toEqual(BEVERAGE);
  });
});
