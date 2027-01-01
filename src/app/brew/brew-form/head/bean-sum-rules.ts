import {
  grindLoss,
  type BrewBeanPart,
} from '../../../../stores/brews/brew-bean-rules';
import { boxLabel } from '../../../../stores/brews/brew-field-rules';
import type { FieldWords } from '../../../../stores/brews/field-view';
import { NO_VALUE, numberText } from '../../../../stores/core/number-text';
import { amountText } from '../../../../stores/core/value-text';
import type { BeanSums } from './bean-amounts';

type Weight = 'bean_weight_in' | 'grind_weight';

/** `shown` are the weights that the brew has a field for. */
export function beanSums(
  parts: readonly BrewBeanPart[],
  shown: readonly Weight[],
  { t, language }: Pick<FieldWords, 't' | 'language'>,
): BeanSums {
  const hasBoth = shown.length > 1;
  const loss = hasBoth ? grindLoss(parts) : undefined;
  const sumOf = (key: Weight) =>
    parts.reduce((sum, part) => sum + (part[key] ?? 0), 0);
  return {
    ...(parts.length > 1 &&
      shown.length > 0 && {
        together: shown.map((key) => ({
          name: t(boxLabel(key)),
          text:
            sumOf(key) > 0
              ? amountText(sumOf(key), 'g', language, 2)
              : NO_VALUE,
        })),
      }),
    ...(hasBoth && {
      grinding: loss
        ? t('BREW_HEAD.GRIND_LOSS', {
            grams: `${numberText(loss, language, { min: 1, max: 1 })}\u00a0g`,
          })
        : t('BREW_HEAD.WHEN_WEIGHED'),
    }),
  };
}
