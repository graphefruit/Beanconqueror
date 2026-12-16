import currencyToSymbolMap from 'currency-symbol-map/map';

import { ROASTS_ENUM } from '../../enums/beans/roasts';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { CardLevel, cardLevelKeys } from '../core/card-level-rules';
import { numberText } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly } from '../core/read-only';
import { TranslatedText } from '../delete-rules';
import {
  BeanCardKey,
  BeanCardSettings,
  beanCardSource,
} from './bean-field-rows-rules';
import { isFrozen, isSelfRoasted, roastShownAs } from './bean-rules';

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
  readonly bean_information?: readonly Partial<IBeanInformation>[];
};

type Origin = keyof IBeanInformation;

/** Each stored value `key` of the origins once, in their order. */
function originValues(
  bean: { readonly bean_information?: readonly Partial<IBeanInformation>[] },
  key: Origin,
): string {
  const values = (bean.bean_information ?? []).map((origin) =>
    String(origin[key] ?? '').trim(),
  );
  return [
    ...new Set(values.filter((value) => value !== '' && value !== '0')),
  ].join(', ');
}

function roasterPart(bean: SublineFields): Part | undefined {
  if (isSelfRoasted(bean)) {
    return { key: SELF_ROASTED_KEY };
  }
  return bean.roaster ? { text: bean.roaster } : undefined;
}

/**
 * The line below the name (V5 3.3): roaster, or "Self-roasted", and the
 * countries once each, as far as the card `shown`s them; a frozen bag says
 * it is frozen, with its frozen id.
 */
export function beanSubline(
  bean: SublineFields,
  shown: ReadonlySet<BeanCardKey>,
): Part[] {
  if (isFrozen(bean)) {
    return [
      { key: 'FROZEN_BEANS' },
      ...(bean.frozenId ? [{ text: bean.frozenId }] : []),
    ];
  }
  const roaster = shown.has('roaster') ? roasterPart(bean) : undefined;
  const countries = shown.has('country') ? originValues(bean, 'country') : '';
  return [
    ...(roaster ? [roaster] : []),
    ...(countries ? [{ text: countries }] : []),
  ];
}

/** A value of the card: a key to translate, a stored text, a date or a cost. */
export type CardValue =
  Part | { readonly date: string } | { readonly cost: number };

/**
 * A cost as the statistics show money: the number in the language of the
 * app and the symbol of the `currency` chosen in the settings ('EUR').
 */
export function costText(
  cost: number,
  language: string,
  currency: string,
): string {
  return `${numberText(cost, language, { max: 2 })}\u00a0${currencySymbol(currency)}`;
}

/** The symbol of the `currency` chosen in the settings ('EUR'); its code if it has none. */
export function currencySymbol(currency: string): string {
  return (
    (currencyToSymbolMap as Record<string, string | undefined>)[currency] ??
    currency
  );
}

type CardBean = DeepReadonly<IBean>;

function text(value: string | number): CardValue | undefined {
  const shown = String(value).trim();
  return shown === '' ? undefined : { text: shown };
}

function known(value: string, prefix: string): CardValue | undefined {
  return value && value !== 'UNKNOWN' ? { key: prefix + value } : undefined;
}

function roastValue(bean: CardBean): CardValue | undefined {
  const roast = bean.roast as string;
  if (!roast) {
    return undefined;
  }
  switch (roastShownAs(bean)) {
    case 'custom':
      return text(bean.roast_custom);
    case 'named':
      return text(ROASTS_ENUM[roast as keyof typeof ROASTS_ENUM]);
    default:
      return undefined;
  }
}

const date =
  (key: 'roastingDate' | 'buyDate' | 'bestDate' | 'openDate') =>
  (bean: CardBean): CardValue | undefined =>
    bean[key] ? { date: bean[key] } : undefined;
const positive =
  (key: 'weight' | 'rating' | 'roast_range') =>
  (bean: CardBean): CardValue | undefined =>
    bean[key] > 0 ? text(bean[key]) : undefined;
const stored =
  (key: 'aromatics' | 'cupping_points' | 'url' | 'ean_article_number') =>
  (bean: CardBean): CardValue | undefined =>
    text(bean[key] ?? '');
const origin =
  (key: Origin) =>
  (bean: CardBean): CardValue | undefined =>
    text(originValues(bean, key));

/**
 * The value of each key on the card. Roaster and country say nothing for a
 * frozen bag, whose line names its freezing.
 */
const VALUES: Readonly<
  Record<BeanCardKey, (bean: CardBean) => CardValue | undefined>
> = {
  roaster: (bean) => (isFrozen(bean) ? undefined : roasterPart(bean)),
  country: (bean) => (isFrozen(bean) ? undefined : origin('country')(bean)),
  weight: positive('weight'),
  rating: positive('rating'),
  roastingDate: date('roastingDate'),
  roast: roastValue,
  roast_range: positive('roast_range'),
  bean_roasting_type: (bean) =>
    known(bean.bean_roasting_type, 'BEAN_ROASTING_TYPE_'),
  beanMix: (bean) => known(bean.beanMix, 'BEAN_MIX_'),
  buyDate: date('buyDate'),
  bestDate: date('bestDate'),
  openDate: date('openDate'),
  cost: (bean) => (bean.cost > 0 ? { cost: bean.cost } : undefined),
  aromatics: stored('aromatics'),
  cupping_points: stored('cupping_points'),
  url: stored('url'),
  ean_article_number: stored('ean_article_number'),
  region: origin('region'),
  farm: origin('farm'),
  farmer: origin('farmer'),
  elevation: origin('elevation'),
  variety: origin('variety'),
  processing: origin('processing'),
  harvest_time: origin('harvest_time'),
  percentage: origin('percentage'),
  certification: origin('certification'),
  purchasing_price: origin('purchasing_price'),
  fob_price: origin('fob_price'),
};

/** The value `key` of `bean` on its card, undefined without one. */
export function beanCardValue(
  bean: CardBean,
  key: BeanCardKey,
): CardValue | undefined {
  return VALUES[key](bean);
}

/**
 * The values of `bean` in `level`: closed on the card, and open below it,
 * in the order of the card; only those it has.
 */
export function beanLevelKeys(
  settings: BeanCardSettings,
  bean: CardBean,
  level: CardLevel,
): { short: BeanCardKey[]; more: BeanCardKey[] } {
  return cardLevelKeys(
    beanCardSource(settings),
    level,
    (key) => beanCardValue(bean, key) !== undefined,
  );
}

/**
 * The values the card of `bean` shows until the views can be chosen: of
 * those chosen in `visible`, the ones it has, in the order of the card, at
 * most six. A stored choice of more stays as it is.
 */
export function beanCardKeys(
  visible: Readonly<IBeanParameter>,
  bean: CardBean,
): BeanCardKey[] {
  return cardLevelKeys(
    beanCardSource({ bean_visible_list_view_parameters: visible }),
    'standard',
    (key) => beanCardValue(bean, key) !== undefined,
  ).short;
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

/** A portion of a frozen bag as its row shows it. */
export interface PortionLine<T> {
  readonly portion: T;
  /** 1 for the portion frozen first. */
  readonly number: number;
  /** 0 when the portion has no weight. */
  readonly grams: number;
}

type Portion = Pick<
  DeepReadonly<IBean>,
  'frozenId' | 'weight' | 'frozenDate'
> & {
  readonly config: { readonly uuid: string; readonly unix_timestamp: number };
};

/**
 * The portions of a frozen bag numbered in the order they were made, so a
 * portion keeps its number whatever the list is sorted by.
 */
export function portionLines<T extends Portion>(
  portions: readonly T[],
): PortionLine<T>[] {
  return [...portions]
    .sort((a, b) => a.config.unix_timestamp - b.config.unix_timestamp)
    .map((portion, index) => ({
      portion,
      number: index + 1,
      grams: portion.weight > 0 ? portion.weight : 0,
    }));
}

/** The day the portions of a bag were frozen, named once above them; none when they differ. */
export function bagFrozenDate(
  portions: readonly Portion[],
): string | undefined {
  const days = new Set(portions.map((portion) => portion.frozenDate));
  const [day] = days;
  return days.size === 1 && day ? day : undefined;
}
