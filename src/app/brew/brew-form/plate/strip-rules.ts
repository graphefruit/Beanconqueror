import type { AppText } from '../../../../interfaces/i18n/appText';
import type { BeanLine } from '../../../../stores/brews/bean-line-rules';
import { titleText } from '../../../../stores/brews/brew-bean-names';
import type { FieldView } from '../../../../stores/brews/field-view';
import { NO_VALUE } from '../../../../stores/core/number-text';

/** A bean on the plate; one of several brings its dose along. */
export interface StripBean extends BeanLine {
  readonly dose?: Pick<FieldView, 'text' | 'unit'>;
}

/** A part of the line below the names of the beans. */
export interface StockPart {
  readonly text: string;
  /** Where there is no room for all of it, which is read out all the same. */
  readonly short?: string;
  readonly tone?: 'low' | 'warn';
}

export interface StripBeans {
  /** "A + B", or "A + 2 more" from three on. */
  readonly names: string;
  /** Each of them, for a screen reader. */
  readonly said: string;
  readonly stock: readonly StockPart[];
}

/** With more letters than this the names need some of the room of the pictures. */
const LONG_BEANS = 32;
const LONG_METHOD = 26;

export function areLong(beans: string, method: string): boolean {
  return beans.length > LONG_BEANS || method.length > LONG_METHOD;
}

/** The beans of a brew in words, as they stand beside their pictures. */
export function stripBeans(
  beans: readonly StripBean[],
  t: AppText,
): StripBeans {
  const titles = beans.map(titleText);
  const said = titles.join(' + ');
  const [bean, ...others] = titles;
  return {
    names:
      others.length > 1
        ? t('BREW_BEANS_AND_MORE', { bean, count: others.length })
        : said,
    said,
    stock: others.length > 0 ? dosesOf(beans) : stockOf(beans[0], t),
  };
}

/** What is left of each stands on their card. */
function dosesOf(beans: readonly StripBean[]): StockPart[] {
  const text = beans
    .flatMap(({ dose }) => dose ?? [])
    .map(({ text, unit }) => `${text || NO_VALUE}\u00a0${unit}`)
    .join(' + ');
  return text ? [{ text }] : [];
}

/** The age gives way to what matters more, or the line would break and the plate grow. */
function stockOf(
  { rest, tooMuch, isLow, age }: StripBean,
  t: AppText,
): StockPart[] {
  if (rest && tooMuch) {
    return [{ text: rest.text, tone: 'warn' }];
  }
  if (rest && isLow) {
    // "empty" is as short as it can be and says it all.
    return rest.text === rest.short
      ? [{ text: rest.text, tone: 'low' }]
      : [rest, { text: t('BREW_BEAN_LINE.ALMOST_EMPTY'), tone: 'low' }];
  }
  return [...(rest ? [rest] : []), ...(age ? [{ text: age }] : [])];
}
