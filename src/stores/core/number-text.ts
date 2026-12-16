/**
 * Numbers as the app shows them, in the language of the app: its decimal
 * sign and grouping. What a screen reader says follows the language of the
 * device instead (`rangeValueText`), as TalkBack reads with that voice.
 */

export interface Digits {
  /** Decimals at most. */
  readonly max: number;
  /** Decimals at least; 0 by default. */
  readonly min?: number;
  /** Thousands grouping, true by default; off for values typed as they are. */
  readonly grouping?: boolean;
  /** 'exceptZero' writes "+0,1" and "-0,1", zero without a sign; 'auto' by default. */
  readonly sign?: 'auto' | 'exceptZero';
}

/**
 * The language tag Intl and toLocale* take for an app language: 'zh_TW'
 * becomes 'zh-TW', as Intl throws on the underscore.
 */
export function languageTag(language: string): string {
  return language.replace('_', '-');
}

const formats = new Map<string, Intl.NumberFormat>();

/** `value` in the format of `language` ('de', 'pt_BR'). */
export function numberText(
  value: number,
  language: string,
  { max, min = 0, grouping = true, sign = 'auto' }: Digits,
): string {
  const key = `${language}|${min}|${max}|${grouping}|${sign}`;
  let format = formats.get(key);
  if (!format) {
    try {
      format = new Intl.NumberFormat(languageTag(language), {
        minimumFractionDigits: min,
        maximumFractionDigits: max,
        useGrouping: grouping,
        signDisplay: sign,
      });
    } catch {
      // A language the browser does not know: a point and no grouping.
      const shown = String(+value.toFixed(max));
      const decimals = shown.split('.')[1]?.length ?? 0;
      const text = decimals < min ? (+shown).toFixed(min) : shown;
      return sign === 'exceptZero' && +shown > 0 ? `+${text}` : text;
    }
    formats.set(key, format);
  }
  return format.format(value);
}

/**
 * A typed decimal as a number, with a decimal comma or point ("1,5 g" is
 * 1.5); 0 for an empty field and anything else than a positive number.
 */
export function positiveDecimal(value: unknown): number {
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? parseFloat(value.replace(/,/g, '.'))
        : NaN;
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** The value on the knob of a slider, with at most two decimals. */
export function rangePin(value: unknown): string {
  const parsed = parseFloat(value as string);
  return isNaN(parsed) ? '0' : `${+parsed.toFixed(2)}`;
}

/** The decimals of a step, so 0.05 gives 2 and 1 gives 0. */
export function stepDecimals(step: number): number {
  return String(step).split('.')[1]?.length ?? 0;
}

/**
 * A number as a field holds it to be typed on, "36,5" in German: every
 * decimal it has, no grouping, only the decimal sign of `language`.
 */
export function typedNumberText(value: number, language: string): string {
  return String(value).replace('.', decimalSign(language));
}

/** The sign between whole and decimals in `language`: "," in German. */
export function decimalSign(language: string): string {
  return numberText(1.5, language, { max: 1 }).charAt(1);
}
