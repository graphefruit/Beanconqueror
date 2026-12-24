import { numberText, type Digits } from './number-text';

/** "1 : 2,07" never parts at the end of a line. */
const SPACE = '\u00a0';

/**
 * The grams of `quantity` per gram of `dose`, never grouped: two decimals below
 * 1 : 10 and one from there, or those of `digits`; undefined without both.
 */
export function ratioNumber(
  dose: number,
  quantity: number,
  language: string,
  digits?: Digits,
): string | undefined {
  if (![dose, quantity].every((grams) => Number.isFinite(grams) && grams > 0)) {
    return undefined;
  }
  if (digits) {
    return numberText(quantity / dose, language, {
      ...digits,
      grouping: false,
    });
  }
  // Rounded first, so 9,996 is "10,0" and not "10,00".
  const ratio = Math.round((quantity / dose) * 100) / 100;
  const decimals = ratio < 10 ? 2 : 1;
  return numberText(ratio, language, {
    min: decimals,
    max: decimals,
    grouping: false,
  });
}

/**
 * "1 : 2,07", where nothing is said; undefined without dose or quantity. A view
 * that shows it while it changes asks for the same `digits` all the time.
 */
export function ratioShown(
  dose: number,
  quantity: number,
  language: string,
  digits?: Digits,
): string | undefined {
  const number = ratioNumber(dose, quantity, language, digits);
  return number && `1${SPACE}:${SPACE}${number}`;
}
