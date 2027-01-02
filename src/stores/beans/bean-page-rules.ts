import moment from 'moment';

import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { AppText } from '../../interfaces/i18n/appText';
import { clockText } from '../core/clock-text';
import { numberText, positiveDecimal } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import { Translate } from '../core/translate';
import {
  RoastUse,
  greenBeanStock as stockLeft,
} from '../green-beans/green-bean-rules';
import { isSelfRoasted, weightLoss } from './bean-rules';

/**
 * The rules of the one page that adds and edits beans and green beans: what
 * a new entry starts from, which fields an import recognised, the stock of
 * a green bean and the roast values of a self-roasted bean.
 */

type Template = DeepReadonly<Partial<IBean>>;

/** The fields a bean to repeat, or one read from a code, a share or photos, hands on. */
const TEMPLATE_FIELDS = [
  'name',
  'roastingDate',
  'note',
  'roaster',
  'roast',
  'beanMix',
  'roast_custom',
  'aromatics',
  'weight',
  'cost',
  'bean_roasting_type',
  'decaffeinated',
  'url',
  'ean_article_number',
  'co2e_kg',
  'cupping_points',
  'roast_range',
  'qr_code',
  'shared',
] as const satisfies readonly (keyof IBean)[];

/**
 * What a new bean starts from: the fields `template` hands on, not its
 * rating, dates of purchase, opening and freezing, nor its roast. Always one
 * origin, empty when nothing gives one. The photos are the page's, as they
 * may have to be copied.
 */
export function newBeanStart(template: Template | undefined): Partial<IBean> {
  const start: Partial<IBean> = {};
  if (template) {
    for (const field of TEMPLATE_FIELDS) {
      if (template[field] !== undefined) {
        Object.assign(start, { [field]: jsonCopy(template[field]) });
      }
    }
    start.finished = false;
    start.bean_information = jsonCopy(
      template.bean_information ?? [],
    ) as IBeanInformation[];
    if (template.cupped_flavor) {
      start.cupped_flavor = jsonCopy(
        template.cupped_flavor,
      ) as IBean['cupped_flavor'];
    }
    if (template.cupping) {
      start.cupping = jsonCopy(template.cupping);
    }
  }
  if (!start.bean_information?.length) {
    // Stored as an empty object, as new beans always were; not
    // emptyOrigin(), which would store every field of an untouched origin.
    start.bean_information = [{} as IBeanInformation];
  }
  return start;
}

/**
 * What buying `bean` again starts from: the bean without what belongs to the
 * old bag alone, its roast date, note, code and that someone shared it. A frozen portion and the bag
 * it came from also leave out weight and cost, which are a share of the bag.
 */
export function rebuyTemplate(bean: Template): Template {
  return {
    ...bean,
    roastingDate: undefined,
    note: undefined,
    qr_code: undefined,
    shared: undefined,
    ...(bean.frozenGroupId ? { weight: undefined, cost: undefined } : {}),
  };
}

/** A new green bean has one origin, all of it. */
export function newGreenBeanOrigins(
  origins: readonly IBeanInformation[] | undefined,
): IBeanInformation[] {
  return origins?.length
    ? [...origins]
    : [{ percentage: 100 } as IBeanInformation];
}

/** The fields an import from photos of a pack fills in, as the page names them. */
const RECOGNISABLE = [
  'name',
  'roaster',
  'roastingDate',
  'weight',
  'bean_roasting_type',
  'beanMix',
  'aromatics',
  'cupping_points',
  'decaffeinated',
  'note',
] as const;

const RECOGNISABLE_ORIGIN = [
  'country',
  'region',
  'variety',
  'processing',
  'elevation',
  'harvest_time',
  'farm',
  'farmer',
] as const;

function given(value: unknown): boolean {
  return typeof value === 'number'
    ? value > 0
    : typeof value === 'boolean'
      ? value
      : typeof value === 'string' && value.trim() !== '' && value !== 'UNKNOWN';
}

/**
 * The fields the import filled in, which the page marks as recognised: of
 * the bean by its field name, of the first origin as `origin.<field>`.
 */
export function recognisedFields(template: Template): ReadonlySet<string> {
  const found = new Set<string>(
    RECOGNISABLE.filter((field) => given(template[field])),
  );
  const origin = template.bean_information?.[0];
  for (const field of RECOGNISABLE_ORIGIN) {
    if (origin && given(origin[field])) {
      found.add(`origin.${field}`);
    }
  }
  return found;
}

/** Grams as the page shows them, one decimal at most. */
export function gramsText(grams: number, language: string): string {
  return `${numberText(grams, language, { max: 1 })}\u00a0g`;
}

/** The stock line of a green bean being edited. */
export interface GreenBeanStock {
  /** "2 400 g", or '' without a weight. */
  readonly value: string;
  /**
   * "600 g consumed" or, beyond the weight recorded, "200 g more used", and
   * "5 roasts"; without a weight the roasts and why nothing is counted.
   */
  readonly note: readonly string[];
}

/**
 * What is left of a green bean after its roasts, which the app works out
 * from the green bean weights of the roasted beans. Without a weight of the
 * green bean only the number of roasts: nothing is consumed from nothing.
 */
export function greenBeanStock(
  weight: unknown,
  use: RoastUse,
  language: string,
  t: Translate,
): GreenBeanStock {
  const total = positiveDecimal(weight);
  const roasts = t(pluralKey('BEAN_PAGE_ROASTS', use.count, language), {
    count: use.count,
  });
  if (total === 0) {
    return { value: '', note: [roasts, t('BEAN_PAGE_STOCK_NO_WEIGHT')] };
  }
  const { grams, over } = stockLeft(total, use.used);
  const used =
    over > 0
      ? t('GREEN_BEAN_OVER_USED', { weight: gramsText(over, language) })
      : t('BEAN_PAGE_CONSUMED', { weight: gramsText(use.used, language) });
  return { value: gramsText(grams, language), note: [used, roasts] };
}

/** The date a quick button sets: today, or `daysBack` days before. */
export function quickDate(now: number, daysBack: number): string {
  return moment(now).subtract(daysBack, 'days').toISOString();
}

/**
 * A stored text field as text: older versions stored some as numbers or
 * null; '' for none.
 */
export function storedText(value: unknown): string {
  return typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';
}

/** A stored date in the format of the settings; '' for none. */
export function dateShown(value: unknown, format: string): string {
  return typeof value === 'string' && value !== ''
    ? moment(value).format(format)
    : '';
}

/** A part of the line below the name in the head of the form. */
interface BeanLinePart {
  readonly text: string;
  readonly sign?: 'selfRoasted';
}

/**
 * The line below the name in the head of the form: that the bean was roasted here, its
 * roaster, and what it is roasted for.
 */
export function beanFormLine(
  bean: Partial<
    Pick<
      DeepReadonly<IBean>,
      'bean_roast_information' | 'roaster' | 'bean_roasting_type'
    >
  >,
  t: AppText,
): BeanLinePart[] {
  const roaster = storedText(bean.roaster).trim();
  const type = storedText(bean.bean_roasting_type);
  return [
    ...(isSelfRoasted(bean)
      ? [{ text: t('A11Y.SELF_ROASTED'), sign: 'selfRoasted' as const }]
      : []),
    ...(roaster ? [{ text: roaster }] : []),
    ...(type in BEAN_ROASTING_TYPE_ENUM && type !== 'UNKNOWN'
      ? [{ text: t(`BEAN_ROASTING_TYPE_${type}`) }]
      : []),
  ];
}

/** A roast length of seconds as "9:40", with hours "1:02:05"; '' for none. */
export function roastLengthText(seconds: unknown): string {
  const whole = positiveDecimal(seconds);
  return whole > 0 ? clockText(whole, { hours: true }) : '';
}

/** A value the roast of a self-roasted bean shows to be read. */
export interface RoastValue {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  /** A name, shown as words, not as a number. */
  readonly words?: boolean;
}

/**
 * What the roast of a self-roasted bean shows to be read: the green bean
 * weight, the weight loss, the roasting machine and the roast length.
 */
export function roastValues(
  bean: DeepReadonly<Partial<Pick<IBean, 'bean_roast_information' | 'weight'>>>,
  machineName: string,
  language: string,
): RoastValue[] {
  const roast = bean.bean_roast_information;
  const green = positiveDecimal(roast?.green_bean_weight);
  const loss = weightLoss(green, positiveDecimal(bean.weight));
  return [
    {
      label: 'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
      value: green > 0 ? numberText(green, language, { max: 1 }) : '',
      unit: 'g',
    },
    {
      label: 'ROASTING_SECTION.BEAN.WEIGHT_LOSS',
      value: loss === null ? '' : numberText(loss, language, { max: 1 }),
      unit: '%',
    },
    {
      label: 'ROASTING_SECTION.BEAN.ROASTER_MACHINE',
      value: machineName,
      unit: '',
      words: true,
    },
    {
      label: 'ROASTING_SECTION.BEAN.ROAST_LENGTH',
      value: roastLengthText(roast?.roast_length),
      unit: '',
    },
  ];
}
