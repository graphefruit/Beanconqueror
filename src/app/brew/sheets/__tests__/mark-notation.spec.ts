import en from '../../../../assets/i18n/en.json';
import { fileTranslator } from '../../../../test-utils/translator';
import { clockTimeOf, markNotation } from '../mark-notation';

describe('the time of a mark in its stepper', () => {
  const notation = (msDigits: number, language = 'en') =>
    markNotation(
      'coffee_first_drip_time',
      { language, msDigits, grindScale: undefined, grindAsNumber: false },
      fileTranslator(en),
    );

  it('is written as in the field of the brew, with as many digits as the settings ask for', () => {
    expect(notation(0).show(6437)).toBe('0:06');
    expect(notation(1).show(6437)).toBe('0:06.4');
    expect(notation(1, 'de').show(6437)).toBe('0:06,4');
    expect(notation(0).show(83000)).toBe('1:23');
    expect(notation(0).show(0)).toBe('0:00');
  });

  it('is read as that field reads it', () => {
    expect(notation(0).read('0:06')).toBe(6000);
    expect(notation(0).read('123')).toBe(83000);
    expect(notation(1, 'de').read('6,4')).toBe(6400);
    expect(notation(0).read('soon')).toBeUndefined();
    expect(notation(0).read('')).toBeUndefined();
  });

  it('is said in seconds', () => {
    expect(notation(0).say(6000)).toBe('6 seconds');
    expect(notation(1).say(6400)).toBe('6.4 seconds');
  });

  it('is a time of the clock again', () => {
    expect(clockTimeOf(83437)).toEqual({ seconds: 83, milliseconds: 437 });
  });
});
