import {
  decimalSign,
  languageTag,
  NO_VALUE,
  numberText,
  positiveDecimal,
  rangePin,
  stepDecimals,
  typedDecimal,
  typedNumberText,
} from '../number-text';

describe('numberText', () => {
  it('shows the decimal sign and grouping of the app language', () => {
    expect(numberText(1072.5, 'de', { max: 1 })).toBe('1.072,5');
    expect(numberText(1072.5, 'en', { max: 1 })).toBe('1,072.5');
    expect(numberText(0.5, 'pt_BR', { max: 2 })).toBe('0,5');
  });

  it('keeps at most and at least the given decimals', () => {
    expect(numberText(12.345, 'en', { max: 2 })).toBe('12.35');
    expect(numberText(12, 'de', { min: 1, max: 1 })).toBe('12,0');
    expect(numberText(12.5, 'en', { max: 0 })).toBe('13');
  });

  it('leaves out the grouping when asked to', () => {
    expect(numberText(1200, 'de', { max: 0, grouping: false })).toBe('1200');
  });

  it('signs a value other than zero when asked to', () => {
    expect(numberText(0.1, 'de', { max: 1, sign: 'exceptZero' })).toBe('+0,1');
    expect(numberText(-0.6, 'en', { max: 1, sign: 'exceptZero' })).toBe('-0.6');
    expect(numberText(0, 'de', { max: 1, sign: 'exceptZero' })).toBe('0');
    // The same digits without a sign keep their own format.
    expect(numberText(0.1, 'de', { max: 1 })).toBe('0,1');
  });

  it('falls back to a point for a language the browser does not know', () => {
    expect(numberText(1.25, 'not a language', { min: 1, max: 1 })).toBe('1.3');
    expect(numberText(2, 'not a language', { min: 2, max: 2 })).toBe('2.00');
    const signed = { max: 1, sign: 'exceptZero' } as const;
    expect(numberText(0.1, 'not a language', signed)).toBe('+0.1');
    expect(numberText(-0.1, 'not a language', signed)).toBe('-0.1');
    expect(numberText(0, 'not a language', signed)).toBe('0');
  });
});

describe('NO_VALUE', () => {
  it('is a dash for a value not recorded', () => {
    expect(NO_VALUE).toBe('–');
  });
});

describe('languageTag', () => {
  it('turns an app language into a tag Intl takes', () => {
    expect(languageTag('zh_TW')).toBe('zh-TW');
    expect(languageTag('pt_BR')).toBe('pt-BR');
    expect(languageTag('de')).toBe('de');
    expect(() => new Intl.DateTimeFormat(languageTag('zh_TW'))).not.toThrow();
  });

  it('gives Persian the Gregorian calendar and Latin digits', () => {
    const day = new Date(2026, 11, 18);
    const year = new Intl.DateTimeFormat(languageTag('fa'), {
      year: 'numeric',
    });
    expect(year.format(day)).toBe('2026');
    expect(numberText(1234.5, 'fa', { max: 1 })).toBe('1,234.5');
  });

  it('reads a Persian number back as it was written into a field', () => {
    expect(typedDecimal(typedNumberText(36.5, 'fa'), 'fa')).toBe(36.5);
  });
});

describe('stepDecimals', () => {
  it('counts the decimals of a step', () => {
    expect(stepDecimals(1)).toBe(0);
    expect(stepDecimals(0.5)).toBe(1);
    expect(stepDecimals(0.05)).toBe(2);
    expect(stepDecimals(0.25)).toBe(2);
  });
});

describe('typedNumberText', () => {
  it('shows a typed number with the decimal sign of the app language', () => {
    expect(typedNumberText(36.5, 'de')).toBe('36,5');
    expect(typedNumberText(36.5, 'en')).toBe('36.5');
    expect(typedNumberText(0.125, 'pt_BR')).toBe('0,125');
  });

  it('keeps every decimal and leaves out the grouping', () => {
    expect(typedNumberText(1234.5678, 'de')).toBe('1234,5678');
    expect(typedNumberText(18, 'de')).toBe('18');
  });

  it('keeps a point for a language the browser does not know', () => {
    expect(typedNumberText(1.5, 'not a language')).toBe('1.5');
  });
});

describe('positiveDecimal', () => {
  it('reads a typed decimal with a comma or a point, 0 for anything else', () => {
    const cases: [unknown, number][] = [
      ['1,5', 1.5],
      ['1.5', 1.5],
      ['1,5g', 1.5],
      [' 2 ', 2],
      ['-1', 0],
      ['0', 0],
      ['', 0],
      ['abc', 0],
      [3, 3],
      [-3, 0],
      [NaN, 0],
      [Infinity, 0],
      [null, 0],
      [undefined, 0],
      [{}, 0],
    ];
    for (const [value, expected] of cases) {
      expect(positiveDecimal(value))
        .withContext(JSON.stringify(value) ?? 'undefined')
        .toBe(expected);
    }
  });

  it('reads a single comma or point as the decimal sign in any language', () => {
    for (const language of ['de', 'en']) {
      expect(positiveDecimal('1,5', language)).withContext(language).toBe(1.5);
      expect(positiveDecimal('1.5', language)).withContext(language).toBe(1.5);
      expect(positiveDecimal('12,25', language))
        .withContext(language)
        .toBe(12.25);
      expect(positiveDecimal('0,125', language))
        .withContext(language)
        .toBe(0.125);
      expect(positiveDecimal('0.125', language))
        .withContext(language)
        .toBe(0.125);
    }
  });

  it('reads the grouping of the app language before its decimal sign', () => {
    expect(positiveDecimal('1.234,50', 'de')).toBe(1234.5);
    expect(positiveDecimal('1.234,50 €', 'de')).toBe(1234.5);
    expect(positiveDecimal('12.345.678', 'de')).toBe(12345678);
    expect(positiveDecimal('1,234.50', 'en')).toBe(1234.5);
    expect(positiveDecimal('1,234,567', 'en')).toBe(1234567);
    expect(positiveDecimal('1.234,5', 'pt_BR')).toBe(1234.5);
  });

  it('reads the grouping sign of the language before exactly three digits as grouping, so German "1.234" is 1234', () => {
    expect(positiveDecimal('1.234', 'de')).toBe(1234);
    expect(positiveDecimal('1,234', 'en')).toBe(1234);
    // Followed by more or fewer digits it is the decimal sign.
    expect(positiveDecimal('1.2345', 'de')).toBe(1.2345);
    expect(positiveDecimal('1.23', 'de')).toBe(1.23);
  });

  it('reads the decimal sign of the language before three digits as the decimal sign, so German "1,234" is 1.234', () => {
    expect(positiveDecimal('1,234', 'de')).toBe(1.234);
    expect(positiveDecimal('1.234', 'en')).toBe(1.234);
  });

  it('reads no grouping after a leading 0, so German "0.125" is 0.125', () => {
    expect(positiveDecimal('0.125', 'de')).toBe(0.125);
    expect(positiveDecimal('0,125', 'en')).toBe(0.125);
  });

  it('reads 0 for separators that fit no reading in the language rather than a wrong number', () => {
    // The decimal sign of the language must be the last sign.
    expect(positiveDecimal('1,234.50', 'de')).toBe(0);
    expect(positiveDecimal('1.234,50', 'en')).toBe(0);
    // Groups have exactly three digits.
    expect(positiveDecimal('1.23.456', 'de')).toBe(0);
    expect(positiveDecimal('1.234.5', 'de')).toBe(0);
    expect(positiveDecimal('1234.567,5', 'de')).toBe(0);
  });

  it('reads no grouping without a language, as stored or already read text has none', () => {
    expect(positiveDecimal('1.234')).toBe(1.234);
    expect(positiveDecimal('1,234')).toBe(1.234);
    expect(positiveDecimal('1.234,50')).toBe(0);
    expect(positiveDecimal('1,234.50')).toBe(0);
  });
});

describe('typedDecimal', () => {
  it('reads a typed number with its sign, NaN for what is no number', () => {
    expect(typedDecimal('-1,5', 'de')).toBe(-1.5);
    expect(typedDecimal('-1.234,5', 'de')).toBe(-1234.5);
    expect(typedDecimal('+2', 'en')).toBe(2);
    expect(typedDecimal('0', 'en')).toBe(0);
    expect(typedDecimal(',5', 'de')).toBe(0.5);
    expect(typedDecimal('5.', 'en')).toBe(5);
    expect(typedDecimal('17g', 'en')).toBe(17);
    expect(typedDecimal('', 'en')).toBeNaN();
    expect(typedDecimal('.', 'en')).toBeNaN();
    expect(typedDecimal('-', 'en')).toBeNaN();
    expect(typedDecimal('abc', 'en')).toBeNaN();
    expect(typedDecimal('1,234.5', 'de')).toBeNaN();
  });

  it('takes the point and no grouping for a language the browser does not know', () => {
    expect(typedDecimal('1.234', 'not a language')).toBe(1.234);
    expect(typedDecimal('1,5', 'not a language')).toBe(1.5);
  });
});

describe('rangePin', () => {
  it('shows a slider value with at most two decimals and 0 for what is no number', () => {
    expect(rangePin(0.1 + 0.2)).toBe('0.3');
    expect(rangePin(0.60000001)).toBe('0.6');
    expect(rangePin('1.256')).toBe('1.26');
    expect(rangePin(4)).toBe('4');
    expect(rangePin('abc')).toBe('0');
    expect(rangePin(undefined)).toBe('0');
  });
});

describe('decimalSign', () => {
  it('is the sign between whole and decimals in the app language', () => {
    expect(decimalSign('de')).toBe(',');
    expect(decimalSign('en')).toBe('.');
  });
});
