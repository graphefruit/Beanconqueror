import { IBean } from '../../interfaces/bean/iBean';
import { numberText } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly } from '../core/read-only';
import { TranslatedText } from '../delete-rules';
import { isFrozen, isSelfRoasted } from './bean-rules';

/** Shown instead of the roaster of a bean roasted from own green beans. */
export const SELF_ROASTED_KEY = 'A11Y.SELF_ROASTED';
export const THAWED_KEY = 'BEAN_CARD_THAWED';

/** A part of a line of the card: a translation key or a stored text. */
export type Part = { readonly key: string } | { readonly text: string };

/** The bar of the rest of a bag: 0–4 of four segments, undefined unknown. */
export type RemainingLevel = 0 | 1 | 2 | 3 | 4;

export interface BeanRemaining {
  readonly level: RemainingLevel | undefined;
  /** Grams left, never below 0. */
  readonly grams: number;
  /** Brews the rest is enough for at the mean dose so far; undefined unknown. */
  readonly brews: number | undefined;
}

/**
 * What is left of the bag of `bean` after the grams of its brews (V5,
 * Jan/Lars 11.12.: one scale of four segments). Any rest shows at least
 * one segment, so only an empty bag shows none; a bean without a weight
 * has no bar.
 */
export function beanRemaining(
  bean: { readonly weight: number },
  usage: { readonly brews: number; readonly grams: number },
): BeanRemaining {
  const weight = bean.weight;
  if (!(weight > 0) || !Number.isFinite(weight)) {
    return { level: undefined, grams: 0, brews: undefined };
  }
  const grams = Math.max(0, weight - usage.grams);
  const level =
    grams === 0
      ? 0
      : (Math.min(4, Math.ceil((grams / weight) * 4)) as RemainingLevel);
  const dose = usage.brews > 0 ? usage.grams / usage.brews : 0;
  return {
    level,
    grams,
    brews: dose > 0 ? Math.floor(grams / dose) : undefined,
  };
}

type SublineFields = Pick<
  DeepReadonly<IBean>,
  'roaster' | 'frozenDate' | 'unfrozenDate' | 'frozenId'
> & {
  readonly bean_roast_information?: { readonly bean_uuid?: string };
  readonly bean_information?: readonly { readonly country?: string }[];
};

/**
 * The line below the name (V5 3.3): roaster, or "Self-roasted", and the
 * countries once each; a frozen bag says it is frozen, with its frozen id.
 */
export function beanSubline(bean: SublineFields): Part[] {
  if (isFrozen(bean)) {
    return [
      { key: 'FROZEN_BEANS' },
      ...(bean.frozenId ? [{ text: bean.frozenId }] : []),
    ];
  }
  const countries = [
    ...new Set(
      (bean.bean_information ?? [])
        .map((information) => information.country?.trim() ?? '')
        .filter((country) => country !== ''),
    ),
  ];
  const parts: Part[] = [];
  if (isSelfRoasted(bean)) {
    parts.push({ key: SELF_ROASTED_KEY });
  } else if (bean.roaster) {
    parts.push({ text: bean.roaster });
  }
  if (countries.length > 0) {
    parts.push({ text: countries.join(', ') });
  }
  return parts;
}

/**
 * The traits of a bean shown in their own line (V5 3.3), in this order:
 * decaffeinated, thawed. Keys to translate.
 */
export function beanTraits(
  bean: Pick<
    DeepReadonly<IBean>,
    'decaffeinated' | 'frozenDate' | 'unfrozenDate'
  >,
): string[] {
  return [
    ...(bean.decaffeinated ? ['BEAN_DATA_DECAFFEINATED'] : []),
    ...(bean.frozenDate && bean.unfrozenDate ? [THAWED_KEY] : []),
  ];
}

/**
 * The words of the bar (Jan/Lars 11.12.), said with the card and shown in
 * the detail: the brews the rest is enough for, else its grams, or empty.
 * Nothing for a bean without a weight.
 */
export function remainingText(
  remaining: BeanRemaining,
  language: string,
): TranslatedText | undefined {
  const { level, brews, grams } = remaining;
  if (level === undefined) {
    return undefined;
  }
  if (level === 0) {
    return { key: 'BEAN_CARD_REMAINING_EMPTY', params: {} };
  }
  if (brews === undefined) {
    return {
      key: 'BEAN_CARD_REMAINING_GRAMS',
      params: { grams: numberText(grams, language, { max: 1 }) },
    };
  }
  return {
    key: pluralKey('BEAN_CARD_REMAINING_BREWS', brews, language),
    params: { count: brews },
  };
}
