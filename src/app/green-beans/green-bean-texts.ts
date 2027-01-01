import { AppText } from '../../interfaces/i18n/appText';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import { amountText } from '../../stores/core/value-text';
import { TranslatedText } from '../../stores/delete-rules';
import { GreenBeanStock } from '../../stores/green-beans/green-bean-rules';
import { BeanRestLine, beanRestLine } from '../beans/bean-card/bean-card-texts';

/** What the stock line of a green bean is worked out from. */
export interface GreenBeanRestInput {
  readonly weight: number;
  readonly stock: GreenBeanStock;
  /** The summed green bean weight of its roasts. */
  readonly used: number;
  /** In the head of the details: what was used, at the end. */
  readonly detail: boolean;
  readonly language: string;
  readonly t: AppText;
}

/**
 * The stock of a green bean in the line of the rest of a bag: "2.400 g von
 * 3.400 g", "0 g von 1.000 g · leer", "Gewicht nicht erfasst". Roasted beyond
 * the weight, "leer · 200 g mehr verbraucht"; never a rest below 0. The
 * details add at the end what was used, or the weight recorded when more
 * was used, but not for a used-up one, whose bag says it.
 */
export function greenBeanRestLine(input: GreenBeanRestInput): BeanRestLine {
  const { stock, language, t } = input;
  const grams = (value: number) => amountText(value, 'g', language, 1);
  const line = beanRestLine({
    weight: input.weight,
    remaining: stock,
    compact: false,
    language,
    t,
  });
  if (stock.over > 0) {
    const over = t('GREEN_BEAN_OVER_USED', { weight: grams(stock.over) });
    return {
      ...line,
      strong: t('VALUE_REST_EMPTY'),
      figure: undefined,
      quiet: '',
      note: over,
      spoken: t('GREEN_BEAN_REST_OVER_USED_SCREEN_READER', {
        bagGrams: numberText(input.weight, language, { max: 1 }),
        overGrams: numberText(stock.over, language, { max: 1 }),
      }),
      ...(input.detail
        ? { side: t('GREEN_BEAN_RECORDED', { weight: grams(input.weight) }) }
        : {}),
    };
  }
  const used =
    input.detail && input.used > 0 && stock.level !== 0
      ? t('BEAN_PAGE_CONSUMED', { weight: grams(input.used) })
      : '';
  return used
    ? { ...line, side: used, spoken: `${line.spoken}, ${used}` }
    : line;
}

/**
 * The line under the name in the sheet "More actions": the stock as its card
 * shows it and the roasts, "2.400 g von 3.400 g · 7 Röstungen".
 */
export function greenBeanSheetLine(
  rest: BeanRestLine,
  roasts: number,
  language: string,
  t: AppText,
): { readonly parts: string[]; readonly said: string } {
  const amount = [rest.strong, rest.quiet].filter((part) => part !== '');
  const stock = amount.join(' ') + (rest.note ? `\u00a0· ${rest.note}` : '');
  const count = countKey('ROAST_COUNT', roasts, language);
  const roasted = t(count.key, {
    count: numberText(roasts, language, { max: 0 }),
  });
  return { parts: [stock, roasted], said: `${rest.spoken}, ${roasted}` };
}

/** A text of the rules with its parameters, translated texts among them. */
export function translated(t: AppText, text: TranslatedText): string {
  const params = Object.fromEntries(
    Object.entries(text.params).map(([name, value]) => [
      name,
      isText(value) ? translated(t, value) : value,
    ]),
  );
  return t(text.key, params);
}

function isText(value: unknown): value is TranslatedText {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    'params' in value
  );
}
