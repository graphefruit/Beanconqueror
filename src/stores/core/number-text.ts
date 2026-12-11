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
}

const formats = new Map<string, Intl.NumberFormat>();

/** `value` in the format of `language` ('de', 'pt_BR'). */
export function numberText(
  value: number,
  language: string,
  { max, min = 0, grouping = true }: Digits,
): string {
  const key = `${language}|${min}|${max}|${grouping}`;
  let format = formats.get(key);
  if (!format) {
    try {
      format = new Intl.NumberFormat(language.replace('_', '-'), {
        minimumFractionDigits: min,
        maximumFractionDigits: max,
        useGrouping: grouping,
      });
    } catch {
      // A language the browser does not know: a point and no grouping.
      const shown = String(+value.toFixed(max));
      const decimals = shown.split('.')[1]?.length ?? 0;
      return decimals < min ? (+shown).toFixed(min) : shown;
    }
    formats.set(key, format);
  }
  return format.format(value);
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
  const sign = numberText(1.5, language, { max: 1 }).charAt(1);
  return String(value).replace('.', sign);
}
