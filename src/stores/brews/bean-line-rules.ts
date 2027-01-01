import type { IBean } from '../../interfaces/bean/iBean';
import type { AppText } from '../../interfaces/i18n/appText';
import { beanRemaining } from '../beans/bean-card-rules';
import { shownAgeInDays } from '../beans/bean-rules';
import type { BeanUsage } from '../beans/bean-usage.store';
import { countKey } from '../core/count-key';
import type { DeepReadonly } from '../core/read-only';
import { amountText } from '../core/value-text';
import type { PartTitle } from './brew-bean-names';
import {
  beanPartsOfBrew,
  doseOfPart,
  type BrewBeanFields,
  type BrewBeanPart,
} from './brew-bean-rules';

/**
 * The beans of a brew as its form shows them: each with what is left of its bag, how old
 * its roast is, and a word where the brew takes more than there is.
 */

/** The fields of a bean that its stock follows from. */
export type StockBean = Pick<
  DeepReadonly<IBean>,
  'weight' | 'roastingDate' | 'finished' | 'frozenDate' | 'unfrozenDate'
>;

export interface StockWords {
  /** Milliseconds: now, or when a stored brew was made. */
  readonly at: number;
  readonly t: AppText;
  readonly language: string;
}

/** What is left of the bag of a bean and how old its roast is. */
export interface BeanStock {
  /** "620 g left", in a narrow place "620 g"; none for a bag without a weight. */
  readonly rest?: { readonly text: string; readonly short: string };
  /** A quarter of the bag or less is left, as the lists of beans say it. */
  readonly isLow: boolean;
  /** "12 days old"; none without a roasting date. */
  readonly age?: string;
  /** The same beside a rest, "12 days". */
  readonly ageShort?: string;
  /** Below a dose that is larger: "only 9.4 g left in the bag". */
  readonly tooMuch?: string;
}

/** A bean of a brew. */
export interface BeanLine extends PartTitle, BeanStock {
  /** Its uuid; '' for one that is gone or not chosen. */
  readonly bean: string;
  readonly photo?: string;
  /** The roast degree from 1 to 5, 0 where nobody has set it. */
  readonly roast: number;
}

export interface BeanLineSources extends StockWords {
  readonly beanOf: (
    uuid: string,
  ) =>
    | (StockBean &
        Pick<DeepReadonly<IBean>, 'name' | 'attachments' | 'roast_range'>)
    | undefined;
  readonly usageOf: (uuid: string) => BeanUsage | undefined;
  /** As BrewBeanNames gives them. */
  readonly titlesOf: (parts: readonly BrewBeanPart[]) => readonly PartTitle[];
  /** Its beans are still in their bags. */
  readonly isToCome: boolean;
}

/** One line per bean, in the order of beanPartsOfBrew(). */
export function brewBeanLines(
  brew: BrewBeanFields,
  sources: BeanLineSources,
): BeanLine[] {
  const { beanOf, usageOf, titlesOf, isToCome } = sources;
  // Each that is gone has a line of its own, in whose place its grams stand.
  const parts = beanPartsOfBrew(brew);
  const titles = titlesOf(parts);
  return parts.map((part, index) => {
    const bean = beanOf(part.bean);
    if (!bean) {
      return { ...titles[index], bean: '', roast: 0, isLow: false };
    }
    const photo = bean.attachments?.[0];
    const takes = isToCome ? doseOfPart(part) : 0;
    return {
      ...titles[index],
      ...beanStock(bean, usageOf(part.bean), sources, takes),
      bean: part.bean,
      ...(photo && { photo }),
      roast: bean.roast_range ?? 0,
    };
  });
}

/** `takes` are the grams that a brew is to take; a row that offers the bean has none. */
export function beanStock(
  bean: StockBean,
  usage: BeanUsage | undefined,
  words: StockWords,
  takes = 0,
): BeanStock {
  const left = beanRemaining(bean, { grams: usage?.grams ?? 0 });
  const age = ageText(bean, usage?.lastBrewAt, words);
  if (left.level === undefined) {
    return { isLow: false, ...age };
  }
  const isTooMuch = takes > left.grams;
  return {
    rest: restText(left.grams, isTooMuch, words),
    isLow: left.low,
    ...age,
    ...(isTooMuch && { tooMuch: tooMuchText(left.grams, words) }),
  };
}

/** Beside a dose that is larger, a rest in whole grams could look as large as the dose. */
function restText(
  left: number,
  isTooMuch: boolean,
  { t, language }: StockWords,
): BeanStock['rest'] {
  if (left === 0) {
    const text = t('VALUE_REST_EMPTY');
    return { text, short: text };
  }
  const short = amountText(left, 'g', language, isTooMuch || left < 1 ? 1 : 0);
  if (!isTooMuch) {
    return { text: t('BREW_BEAN_LINE.LEFT', { grams: short }), short };
  }
  const text = t('BREW_BEAN_LINE.ONLY_LEFT', { grams: short });
  return { text, short: text };
}

function tooMuchText(left: number, { t, language }: StockWords): string {
  return left === 0
    ? t('BREW_BEAN_LINE.BAG_EMPTY')
    : t('BREW_BEAN_LINE.ONLY_LEFT_IN_BAG', {
        grams: amountText(left, 'g', language, 1),
      });
}

function ageText(
  bean: StockBean,
  lastBrewAt: number | undefined,
  { at, t, language }: StockWords,
): Pick<BeanStock, 'age' | 'ageShort'> {
  // An archived bean is as old as at its last brew, but no older than at this one.
  const until = Math.min(lastBrewAt ?? Infinity, at / 1000);
  const days = shownAgeInDays(bean, at, until);
  if (days === undefined) {
    return {};
  }
  const textOf = (age: 'DAYS_OLD' | 'DAYS') => {
    const { key, params } = countKey(`BEAN_AGE.${age}`, days, language);
    return t(key, params);
  };
  return { age: textOf('DAYS_OLD'), ageShort: textOf('DAYS') };
}
