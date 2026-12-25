import {
  digitsOf,
  hasBox,
  isMissing,
  stepBetween,
  type StandingNumber,
} from '../plate-number-rules';
import {
  DOSE,
  ESPRESSO,
  FIRST,
  missing,
  STOP,
  TEMPERATURE,
} from './example-recipes';

describe('a number on the plate', () => {
  it('is missing where somebody could enter it, and not where it is only to read', () => {
    expect(isMissing(missing(DOSE))).toBeTrue();
    expect(isMissing({ ...missing(DOSE), state: 'readonly' })).toBeFalse();
    expect(isMissing(DOSE)).toBeFalse();
  });

  it('has its digits counted without what stands between them', () => {
    expect(digitsOf({ text: '1000,5' })).toBe(5);
    expect(digitsOf(missing(DOSE))).toBe(0);
    expect(digitsOf(undefined)).toBe(0);
  });

  it('that is missing makes its recipe a row with a box', () => {
    expect(hasBox(ESPRESSO)).toBeFalse();
    expect(hasBox({ ...ESPRESSO, beside: missing(TEMPERATURE) })).toBeTrue();
    expect(hasBox({ ...FIRST, dose: DOSE, target: STOP })).toBeTrue();
  });
});

describe('stepBetween', () => {
  const at = (
    number: number | undefined,
    changes: Partial<StandingNumber> = {},
  ): StandingNumber => ({
    ...STOP,
    text: number === undefined ? '' : `${number}`,
    number,
    isTyped: false,
    ...changes,
  });

  it('is the way from one number to the next', () => {
    expect(stepBetween(at(36), at(37))).toEqual({
      from: '36',
      to: '37',
      by: 1,
    });
    expect(stepBetween(at(37), at(36.5))?.by).toBe(-1);
  });

  it('is none without two different numbers of one name', () => {
    expect(stepBetween(undefined, at(36))).toBeNull();
    expect(stepBetween(at(36), at(36))).toBeNull();
    expect(stepBetween(at(undefined), at(36))).toBeNull();
    expect(stepBetween(at(36), at(undefined))).toBeNull();
    expect(stepBetween(at(250, { label: 'water' }), at(36))).toBeNull();
  });

  it('is none where somebody types', () => {
    expect(stepBetween(at(36, { isTyped: true }), at(44))).toBeNull();
    expect(stepBetween(at(36), at(44, { isTyped: true }))).toBeNull();
  });

  it('is none for what another choice has brought, nor for what its undo gives back', () => {
    expect(stepBetween(at(36), at(40, { fresh: true }))).toBeNull();
    expect(stepBetween(at(40, { fresh: true }), at(36))).toBeNull();
  });

  it('is none for a weight from the scale, which flashes, but for a step after it', () => {
    expect(stepBetween(at(250), at(251.3, { taken: 1 }))).toBeNull();
    expect(
      stepBetween(at(251.3, { taken: 1 }), at(247, { taken: 2 })),
    ).toBeNull();
    expect(
      stepBetween(at(251.3, { taken: 1 }), at(252, { taken: 1 }))?.by,
    ).toBe(1);
  });
});
