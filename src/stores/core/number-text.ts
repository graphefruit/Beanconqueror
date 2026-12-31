/**
 * Numbers as the app shows them, in the language of the app: its decimal
 * sign and grouping. What a screen reader says follows the language of the
 * device instead (`rangeValueText`), as TalkBack reads with that voice.
 */

/** Shown where there is no value: none was recorded, or nobody sends one. */
export const NO_VALUE = '–';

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
 * Persian would get the Solar Hijri calendar and Persian digits from Intl, but
 * the dates of moment are Gregorian and typed fields only read Latin digits:
 * "36٫5" written into a field would be read back as 36.
 */
const FORMAT_TAGS: Readonly<Record<string, string>> = {
  fa: 'fa-u-ca-gregory-nu-latn',
};

/**
 * The language tag Intl and toLocale* take for an app language: 'zh_TW'
 * becomes 'zh-TW', as Intl throws on the underscore.
 */
export function languageTag(language: string): string {
  const tag = language.replace('_', '-');
  return FORMAT_TAGS[tag] ?? tag;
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
 * 1.5) and the grouping of `language` (`typedDecimal`); 0 for an empty field
 * and anything else than a positive number.
 */
export function positiveDecimal(value: unknown, language?: string): number {
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? typedDecimal(value, language)
        : NaN;
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * The number a text starts with, "1.234,5 g" in German is 1234.5; NaN when
 * there is none or its signs fit no number of `language`. A single comma or
 * point is the decimal sign, as people type either, unless it is the
 * grouping sign of the language before exactly three digits: German "1.234"
 * is 1234, "1,234" is 1.234. With both signs the decimal sign of the
 * language comes last. Without a language nothing groups, as stored text and
 * text a field has read already hold no grouping.
 */
export function typedDecimal(text: string, language?: string): number {
  const [, sign, digits] = /^\s*([+-]?)([\d.,]*)/.exec(text) as string[];
  const point = language && decimalSign(language) === ',' ? ',' : '.';
  const group = point === ',' ? '\\.' : ',';
  if (
    language &&
    new RegExp(`^[1-9]\\d{0,2}(?:${group}\\d{3})+(?:\\${point}\\d*)?$`).test(
      digits,
    )
  ) {
    const plain = digits.replace(new RegExp(group, 'g'), '').replace(',', '.');
    return Number(sign + plain);
  }
  return /^\d*[.,]?\d*$/.test(digits) && /\d/.test(digits)
    ? Number(sign + digits.replace(',', '.'))
    : NaN;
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
