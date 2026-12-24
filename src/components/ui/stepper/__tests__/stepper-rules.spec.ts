import { parseStepperValue, steppedValue } from '../stepper-rules';

describe('parseStepperValue', () => {
  const bounds = { min: 0.5, max: 10, step: 0.5 };

  it('reads a decimal comma or point', () => {
    expect(parseStepperValue('2,5', bounds, 'de')).toBe(2.5);
    expect(parseStepperValue(' 2.5 ', bounds, 'de')).toBe(2.5);
  });

  it('keeps the value within the bounds and the decimals of the step', () => {
    expect(parseStepperValue('-3', bounds, 'de')).toBe(0.5);
    expect(parseStepperValue('0', bounds, 'de')).toBe(0.5);
    expect(parseStepperValue('12', bounds, 'de')).toBe(10);
    expect(parseStepperValue('2,345', bounds, 'de')).toBe(2.3);
  });

  it('gives undefined for an empty or wrong text', () => {
    expect(parseStepperValue('', bounds, 'de')).toBeUndefined();
    expect(parseStepperValue('aus', bounds, 'de')).toBeUndefined();
    expect(parseStepperValue('', bounds, 'de', 'Aus')).toBeUndefined();
  });

  it('reads 0 and the word for off as off where it can be switched off', () => {
    expect(parseStepperValue('0', bounds, 'de', 'Aus')).toBeNull();
    expect(parseStepperValue('0,0', bounds, 'de', 'Aus')).toBeNull();
    expect(parseStepperValue('AUS', bounds, 'de', 'Aus')).toBeNull();
    expect(parseStepperValue('3', bounds, 'de', 'Aus')).toBe(3);
  });

  it('reads the grouping of the app language', () => {
    const wide = { min: 0, max: 5000, step: 0.5 };
    expect(parseStepperValue('1.234,5', wide, 'de')).toBe(1234.5);
    expect(parseStepperValue('1,234.5', wide, 'en')).toBe(1234.5);
    expect(parseStepperValue('1.234', wide, 'de')).toBe(1234);
    expect(parseStepperValue('1,234.5', wide, 'de')).toBeUndefined();
  });
});

describe('steppedValue', () => {
  const bounds = { min: 1, max: 10, step: 1 };

  it('steps within the bounds', () => {
    expect(steppedValue(3, false, 1, bounds, true)).toBe(4);
    expect(steppedValue(10, false, 1, bounds, true)).toBe(10);
    expect(steppedValue(1, false, -1, bounds, false)).toBe(1);
  });

  it('switches off below the smallest value and on with the stored one', () => {
    expect(steppedValue(1, false, -1, bounds, true)).toBeNull();
    expect(steppedValue(6, true, 1, bounds, true)).toBe(6);
    expect(steppedValue(6, true, -1, bounds, true)).toBeNull();
  });
});
