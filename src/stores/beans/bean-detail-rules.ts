import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { DetailGroup, detailGroups } from '../core/detail-groups';
import { Part, SELF_ROASTED_KEY, THAWED_KEY } from './bean-card-rules';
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
  | 'aromatics'
  | 'cupping_points'
  | 'note'
  | 'attachments';

/** What the bean details know of the bean and the settings. */
export interface BeanDetailFacts {
  /** Freezing is switched on in the settings. */
  readonly freezing: boolean;
  /** Roasted by the user: the bean has a roast log. */
  readonly selfRoasted: boolean;
  /** No variety, one, or several (a blend) in lines of their own. */
  readonly varieties: 'none' | 'one' | 'several';
  /** Whether the bean has a value for `key`. */
  readonly has: (key: BeanDetailKey) => boolean;
}

const VARIETY: readonly VarietyKey[] = [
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
    ['cost', 'buyDate', 'weight', 'url', 'ean_article_number', 'co2e_kg'],
  ],
  ['tasting', ['aromatics', 'cupping_points']],
  ['note', ['note']],
  ['photos', ['attachments']],
];

function oneOf<K extends string>(list: readonly K[], key: string): key is K {
  return (list as readonly string[]).includes(key);
}

/**
 * The groups of the bean details: freshness, roast, the roast log of a bean
 * the user roasted, origin, purchase, tasting, note and photos, each value
 * at a fixed place. A value shows when its parameter of the bean form is
 * switched on and the bean has it; the age goes with the roast date, the
 * frozen values with freezing switched on. One variety shows value by
 * value, a blend one line per variety.
 */
export function beanDetailGroups(
  parameters: Readonly<IBeanParameter>,
  bean: BeanDetailFacts,
): DetailGroup<BeanDetailGroupId, BeanDetailKey>[] {
  const switchedOn = (key: BeanDetailKey): boolean => {
    if (oneOf(VARIETY, key)) {
      return (
        bean.varieties === 'one' &&
        parameters.bean_information === true &&
        parameters[key] === true
      );
    }
    if (oneOf(ROAST_LOG, key)) {
      return bean.selfRoasted;
    }
    if (oneOf(FROZEN, key)) {
      return bean.freezing;
    }
    switch (key) {
      case 'age':
        return parameters.roastingDate === true;
      case 'varieties':
        return (
          bean.varieties === 'several' && parameters.bean_information === true
        );
      default:
        return parameters[key] === true;
    }
  };
  return detailGroups(GROUPS, (key) => switchedOn(key) && bean.has(key));
}

/** What the head of the bean details reads of a bean. */
interface HeadBean {
  readonly roaster?: string;
  readonly finished?: boolean;
  readonly frozenDate?: string;
  readonly unfrozenDate?: string;
  readonly attachments?: readonly string[];
  readonly bean_roast_information?: { readonly bean_uuid?: string };
}

/**
 * The line below the name in the head of the bean details, and whether its
 * photo shows: archived, frozen or thawed (with freezing switched on), then
 * the roaster or "Self-roasted" – also of a frozen bean, which its card
 * names by its freezing. The frozen id and decaf have values of their own
 * in the groups, so the head does not repeat them.
 */
export function beanDetailHead(
  bean: HeadBean,
  parameters: Readonly<Pick<IBeanParameter, 'roaster' | 'attachments'>>,
  freezing: boolean,
): { readonly parts: readonly Part[]; readonly photo: boolean } {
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
  return {
    parts: [
      ...(bean.finished ? [{ key: 'ARCHIVED' }] : []),
      ...(freezing && frozen ? [{ key: 'FROZEN_BEANS' }] : []),
      ...(freezing && thawed ? [{ key: THAWED_KEY }] : []),
      ...(parameters.roaster === true ? roaster : []),
    ],
    photo:
      parameters.attachments === true && (bean.attachments?.length ?? 0) > 0,
  };
}
