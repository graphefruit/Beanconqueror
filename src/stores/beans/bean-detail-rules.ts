import { IBean } from '../../interfaces/bean/iBean';
import { DetailGroup, detailGroups } from '../core/detail-groups';
import {
  categoryPart,
  Part,
  SELF_ROASTED_KEY,
  THAWED_KEY,
} from './bean-card-rules';
import { isFrozen, isSelfRoasted } from './bean-rules';

/** The groups of the bean details, in the order they are shown. */
export type BeanDetailGroupId =
  | 'freshness'
  | 'roast'
  | 'roastLog'
  | 'origin'
  | 'purchase'
  | 'tasting'
  | 'note'
  | 'photos';

/** The sign of each group of the details of a bean or green bean. */
export const BEAN_DETAIL_ICONS: Readonly<Record<BeanDetailGroupId, string>> = {
  freshness: 'beanconqueror-nodo-stopwatch',
  roast: 'beanconqueror-nodo-flame',
  roastLog: 'beanconqueror-nodo-chart-line-multiple',
  origin: 'beanconqueror-nodo-sack',
  purchase: 'beanconqueror-nodo-paper-bag',
  tasting: 'beanconqueror-nodo-coffee',
  note: 'document-text-outline',
  photos: 'images-outline',
};

type VarietyKey =
  | 'country'
  | 'region'
  | 'farm'
  | 'farmer'
  | 'elevation'
  | 'variety'
  | 'processing'
  | 'harvest_time'
  | 'certification'
  | 'percentage'
  | 'purchasing_price'
  | 'fob_price';

type RoastLogKey =
  | 'roaster_machine'
  | 'green_bean_weight'
  | 'weight_after'
  | 'weight_loss'
  | 'whole_roast'
  | 'roast_length'
  | 'first_crack'
  | 'second_crack'
  | 'drop_temperature'
  | 'outside_temperature'
  | 'humidity';

type FrozenKey =
  | 'frozenDate'
  | 'unfrozenDate'
  | 'frozenId'
  | 'frozenStorageType'
  | 'frozenNote';

/** A value of the bean details; `varieties` lists those of a blend. */
export type BeanDetailKey =
  | VarietyKey
  | RoastLogKey
  | FrozenKey
  | 'roastingDate'
  | 'age'
  | 'bestDate'
  | 'openDate'
  | 'roast_range'
  | 'bean_roasting_type'
  | 'roast'
  | 'beanMix'
  | 'decaffeinated'
  | 'varieties'
  | 'cost'
  | 'buyDate'
  | 'weight'
  | 'url'
  | 'ean_article_number'
  | 'co2e_kg'
  | 'source'
  | 'aromatics'
  | 'cupping_points'
  | 'flavors'
  | 'cupping'
  | 'cupping_note'
  | 'note'
  | 'attachments';

/** What the bean details know of the bean and the settings. */
export interface BeanDetailFacts {
  /** Roasted by the user: the bean has a roast log. */
  readonly selfRoasted: boolean;
  /** No variety, one, or several (a blend) in lines of their own. */
  readonly varieties: 'none' | 'one' | 'several';
  /** Whether the bean has a value for `key`. */
  readonly has: (key: BeanDetailKey) => boolean;
}

/** The values of an origin, in the order of the form. */
export const VARIETY: readonly VarietyKey[] = [
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'variety',
  'processing',
  'harvest_time',
  'certification',
  'percentage',
  'purchasing_price',
  'fob_price',
];

const ROAST_LOG: readonly RoastLogKey[] = [
  'roaster_machine',
  'green_bean_weight',
  'weight_after',
  'weight_loss',
  'whole_roast',
  'roast_length',
  'first_crack',
  'second_crack',
  'drop_temperature',
  'outside_temperature',
  'humidity',
];

const FROZEN: readonly FrozenKey[] = [
  'frozenDate',
  'unfrozenDate',
  'frozenId',
  'frozenStorageType',
  'frozenNote',
];

const GROUPS: readonly (readonly [
  BeanDetailGroupId,
  readonly BeanDetailKey[],
])[] = [
  ['freshness', ['roastingDate', 'age', 'bestDate', 'openDate', ...FROZEN]],
  [
    'roast',
    ['roast_range', 'roast', 'bean_roasting_type', 'beanMix', 'decaffeinated'],
  ],
  ['roastLog', ROAST_LOG],
  ['origin', [...VARIETY, 'varieties']],
  [
    'purchase',
    [
      'cost',
      'buyDate',
      'weight',
      'url',
      'ean_article_number',
      'co2e_kg',
      'source',
    ],
  ],
  [
    'tasting',
    ['aromatics', 'cupping_points', 'flavors', 'cupping', 'cupping_note'],
  ],
  ['note', ['note']],
  ['photos', ['attachments']],
];

function oneOf<K extends string>(list: readonly K[], key: string): key is K {
  return (list as readonly string[]).includes(key);
}

/**
 * The groups of the bean details: freshness, roast, the roast log of a bean
 * the user roasted, origin, purchase, tasting, note and photos, each value
 * at a fixed place. A value shows whenever the bean has it, also with its
 * field or freezing switched off, so nothing stored stays out of sight. One
 * variety shows value by value, a blend one line per variety.
 */
export function beanDetailGroups(
  bean: BeanDetailFacts,
): DetailGroup<BeanDetailGroupId, BeanDetailKey>[] {
  const fits = (key: BeanDetailKey): boolean => {
    if (oneOf(VARIETY, key)) {
      return bean.varieties === 'one';
    }
    if (oneOf(ROAST_LOG, key)) {
      return bean.selfRoasted;
    }
    return key !== 'varieties' || bean.varieties === 'several';
  };
  return detailGroups(GROUPS, (key) => fits(key) && bean.has(key));
}

/** What the head of the bean details reads of a bean. */
interface HeadBean {
  readonly roaster?: string;
  readonly finished?: boolean;
  readonly frozenDate?: string;
  readonly unfrozenDate?: string;
  readonly attachments?: readonly string[];
  readonly bean_roast_information?: { readonly bean_uuid?: string };
  readonly frozenId?: string;
  readonly bean_roasting_type?: IBean['bean_roasting_type'];
}

/** The id of a portion of a bag, by which it is found in the freezer. */
function portionId(bean: HeadBean, portion?: number): HeadPart[] {
  return portion && bean.frozenId ? [{ text: bean.frozenId }] : [];
}

/** "Frozen", or for a portion of a bag its place and id: "Portion 3 · K1-3". */
function frozenParts(bean: HeadBean, portion?: number): HeadPart[] {
  return portion
    ? [{ portion }, ...portionId(bean, portion)]
    : [{ key: 'FROZEN_BEANS' }];
}

/** A part of the head: "Portion 3", the place of a frozen portion of a bag. */
export type HeadPart = Part | { readonly portion: number };

/**
 * The line below the name in the head of the bean details, and whether its
 * photo shows: archived, frozen or thawed, then the roaster or
 * "Self-roasted", and the roast category. Roaster and photo show whenever the bean has them,
 * as the values in the groups do. The frozen id and decaf have values of
 * their own in the groups, so the head does not repeat them – except for a
 * portion of a bag (`portion`, its place among them), which the others look
 * like: still frozen it is "Portion 3 · K1-3" instead of "Frozen", thawed
 * "Thawed · K1-3".
 */
export function beanDetailHead(
  bean: HeadBean,
  portion?: number,
): { readonly parts: readonly HeadPart[]; readonly photo: boolean } {
  const frozen = isFrozen({
    frozenDate: bean.frozenDate ?? '',
    unfrozenDate: bean.unfrozenDate ?? '',
  });
  const thawed = !!bean.frozenDate && !!bean.unfrozenDate;
  const roaster = isSelfRoasted(bean)
    ? [{ key: SELF_ROASTED_KEY }]
    : bean.roaster
      ? [{ text: bean.roaster }]
      : [];
  const category = categoryPart(bean);
  return {
    parts: [
      ...(bean.finished ? [{ key: 'ARCHIVED' }] : []),
      ...(frozen ? frozenParts(bean, portion) : []),
      ...(thawed ? [{ key: THAWED_KEY }, ...portionId(bean, portion)] : []),
      ...roaster,
      ...(category ? [category] : []),
    ],
    photo: (bean.attachments?.length ?? 0) > 0,
  };
}
