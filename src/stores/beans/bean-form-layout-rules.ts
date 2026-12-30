import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { currencySymbol } from '../core/currency';
import {
  numberText,
  positiveDecimal,
  typedNumberText,
} from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { BEAN_VARIETY_FIELDS, beanFormFields } from './bean-field-rows-rules';
import { hasSortInformation, isBlendMix } from './bean-form-rules';

/**
 * Where the bean form puts each field: in its section while the bean
 * fields switch it on, else in a group of "More fields", also with a
 * value, so that a field stays in one place between adding and editing.
 * "More fields" names the folded fields that hold a value.
 */

/** The sections of the form, below the title, in this order. */
export type BeanFormSection = 'bean' | 'roast' | 'origin' | 'tasting';

/** The groups of "More fields", in this order. */
export type BeanMoreGroup = 'purchase' | 'roast' | 'origin' | 'other';

/** The fields of a frozen bean, which have no switch of their own. */
export const FROZEN_KEYS = [
  'frozenDate',
  'unfrozenDate',
  'frozenStorageType',
  'frozenNote',
] as const;

/**
 * A field of the form: a switch of the bean fields, a field of a frozen
 * bean, or the buy date of a green bean.
 */
export type BeanFormKey =
  keyof IBeanParameter | 'date' | (typeof FROZEN_KEYS)[number];

export interface BeanFormField {
  readonly key: BeanFormKey;
  readonly label: string;
}

export interface BeanMoreFields {
  readonly group: BeanMoreGroup;
  readonly label: string;
  readonly fields: readonly BeanFormField[];
}

export interface BeanFormLayout {
  /** The fields of each section, in the order of the form. */
  readonly sections: Readonly<Record<BeanFormSection, readonly BeanFormKey[]>>;
  /** The groups of "More fields" that hold a field, in their order. */
  readonly more: readonly BeanMoreFields[];
  /** The n of "More fields · n". */
  readonly moreCount: number;
  /** The fields of freezing, all or none. */
  readonly frozen: readonly BeanFormKey[];
}

type FormBean = DeepReadonly<Partial<IBean>>;

interface Place {
  readonly key: BeanFormKey;
  readonly label: string;
  readonly section: BeanFormSection;
  /** Where it goes while it is off. */
  readonly group: BeanMoreGroup;
  readonly filled: (bean: FormBean) => boolean;
}

/**
 * Whether a stored field holds a value. Older versions stored numbers as
 * text ("250", "12,5") and text as numbers; 0, "0", '' and null are what
 * an empty field left behind.
 */
function filled(value: unknown): boolean {
  if (typeof value === 'number') {
    return positiveDecimal(value) > 0;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return false;
  }
  return positiveDecimal(value) > 0 || !NUMBER.test(value.trim());
}

const NUMBER = /^[-+]?[\d.,]+$/;

/** Stored as the key of the choice ('UNKNOWN') or as its name ('Unknown'). */
const NO_CHOICE: readonly string[] = ['UNKNOWN', 'Unknown'];

function chosen(value: unknown): boolean {
  return filled(value) && !NO_CHOICE.includes(value as string);
}

/** Whether a stored field holds a value: a number, a text, a choice or a ticked box. */
export function holdsValue(value: unknown): boolean {
  return value === true || chosen(value);
}

/**
 * Every field of the bean form, in its order. The roast fields count as a
 * value only where they differ from what a new bean has.
 */
const PLACES: readonly Place[] = [
  place('name', 'BEAN_DATA_NAME', 'bean', 'other', (b) => filled(b.name)),
  place('roaster', 'BEAN_DATA_ROASTER', 'bean', 'other', (b) =>
    filled(b.roaster),
  ),
  place('roastingDate', 'BEAN_DATA_ROASTING_DATE', 'bean', 'purchase', (b) =>
    filled(b.roastingDate),
  ),
  place('buyDate', 'BEAN_DATA_BUY_DATE', 'bean', 'purchase', (b) =>
    filled(b.buyDate),
  ),
  place('openDate', 'BEAN_DATA_OPEN_DATE', 'bean', 'purchase', (b) =>
    filled(b.openDate),
  ),
  place('bestDate', 'BEAN_DATA_BEST_DATE', 'bean', 'purchase', (b) =>
    filled(b.bestDate),
  ),
  place('weight', 'BEAN_DATA_WEIGHT', 'bean', 'purchase', (b) =>
    filled(b.weight),
  ),
  place('cost', 'BEAN_DATA_COST', 'bean', 'purchase', (b) => filled(b.cost)),
  place('url', 'BEAN_DATA_URL', 'bean', 'purchase', (b) => filled(b.url)),
  place('ean_article_number', 'BEAN_DATA_EAN', 'bean', 'purchase', (b) =>
    filled(b.ean_article_number),
  ),
  place('co2e_kg', 'BEAN_DATA_CO2E_KG', 'bean', 'purchase', (b) =>
    filled(b.co2e_kg),
  ),
  place(
    'bean_roasting_type',
    'BEAN_DATA_ROASTING_TYPE',
    'roast',
    'roast',
    (b) => chosen(b.bean_roasting_type),
  ),
  place('roast_range', 'BEAN_DATA_ROAST_NAME', 'roast', 'roast', (b) =>
    filled(b.roast_range),
  ),
  place(
    'roast',
    'BEAN_DATA_ROAST_NAME_TYPE',
    'roast',
    'roast',
    (b) => chosen(b.roast) || filled(b.roast_custom),
  ),
  place(
    'decaffeinated',
    'BEAN_DATA_DECAFFEINATED',
    'roast',
    'roast',
    (b) => b.decaffeinated === true,
  ),
  place(
    'beanMix',
    'BEAN_SORT_MIX',
    'origin',
    'origin',
    (b) => isBlendMix(b.beanMix) || (b.bean_information?.length ?? 0) > 1,
  ),
  place('bean_information', 'BEAN_SORT_INFORMATION', 'origin', 'origin', (b) =>
    (b.bean_information ?? []).some(
      (origin) => !!origin && hasSortInformation(origin),
    ),
  ),
  place('aromatics', 'BEAN_DATA_AROMATICS', 'tasting', 'other', (b) =>
    filled(b.aromatics),
  ),
  place('cupping_points', 'BEAN_DATA_CUPPING_POINTS', 'tasting', 'other', (b) =>
    filled(b.cupping_points),
  ),
  place('rating', 'BREW_DATA_RATING', 'tasting', 'other', (b) =>
    filled(b.rating),
  ),
  place('note', 'NOTES', 'tasting', 'other', (b) => filled(b.note)),
  // Photos sit with the bag once there are some (they are mostly of it);
  // without any they wait in "More fields", as rarely added in the form.
  place(
    'attachments',
    'BREW_DATA_ATTACHMENTS',
    'bean',
    'other',
    (b) => (b.attachments?.length ?? 0) > 0,
  ),
];

const GROUP_LABELS: Readonly<Record<BeanMoreGroup, string>> = {
  purchase: 'BEAN_FORM_GROUP_PURCHASE',
  roast: 'BEAN_PAGE_ROAST',
  origin: 'BEAN_FORM_GROUP_ORIGIN',
  other: 'BEAN_FORM_GROUP_MISC',
};

function place(
  key: BeanFormKey,
  label: string,
  section: BeanFormSection,
  group: BeanMoreGroup,
  filled: (bean: FormBean) => boolean,
): Place {
  return { key, label, section, group, filled };
}

/**
 * The places of the fields of `bean` with the switches `set`: a field
 * switched on in its section, any other in its group of "More fields".
 * Photos, whose switch the form leaves aside, sit in the section once
 * there are some.
 */
export function beanFormLayout(
  set: Readonly<IBeanParameter>,
  bean: FormBean,
  freezing = false,
): BeanFormLayout {
  const fields = beanFormFields(set);
  const sections: Record<BeanFormSection, BeanFormKey[]> = {
    bean: [],
    roast: [],
    origin: [],
    tasting: [],
  };
  const more = new Map<BeanMoreGroup, BeanFormField[]>();
  const toMore = (group: BeanMoreGroup, field: BeanFormField) =>
    more.set(group, [...(more.get(group) ?? []), field]);

  for (const { key, label, section, group, filled } of PLACES) {
    const on =
      key === 'attachments'
        ? filled(bean)
        : fields[key as keyof IBeanParameter];
    if (on) {
      sections[section].push(key);
    } else {
      toMore(group, { key, label });
    }
  }
  if (sections.origin.includes('bean_information')) {
    const origins = bean.bean_information ?? [];
    const blend = isBlendMix(bean.beanMix);
    for (const [key, label] of BEAN_VARIETY_FIELDS) {
      const empty = !origins.some((origin) => filled(origin?.[key]));
      if (!fields[key] && empty && (key !== 'percentage' || blend)) {
        toMore('origin', { key, label });
      }
    }
  }
  return withGroups(sections, more, frozenKeys(freezing, bean));
}

/**
 * The labels of the fields in "More fields" that hold a value in `bean`,
 * in their order, so that the folded row says what it hides. A value of
 * an origin counts where any origin holds it.
 */
export function moreFilled(
  more: readonly BeanMoreFields[],
  bean: FormBean,
): string[] {
  const origins = bean.bean_information ?? [];
  return more
    .flatMap((group) => group.fields)
    .filter(({ key }) => {
      const place = PLACES.find((each) => each.key === key);
      return place
        ? place.filled(bean)
        : origins.some((origin) =>
            filled(origin?.[key as keyof IBeanInformation]),
          );
    })
    .map(({ label }) => label);
}

/** The fields of freezing: shown while freezing is on, or the bean holds any. */
function frozenKeys(freezing: boolean, bean: FormBean): readonly BeanFormKey[] {
  return freezing || hasFrozenData(bean) ? FROZEN_KEYS : [];
}

/**
 * A bean that was frozen keeps showing it, also once freezing is off, and
 * its freezing starts open: only an empty section starts folded.
 */
export function hasFrozenData(bean: FormBean): boolean {
  return (
    filled(bean.frozenDate) ||
    filled(bean.unfrozenDate) ||
    filled(bean.frozenNote) ||
    chosen(bean.frozenStorageType)
  );
}

function withGroups(
  sections: Record<BeanFormSection, BeanFormKey[]>,
  more: ReadonlyMap<BeanMoreGroup, BeanFormField[]>,
  frozen: readonly BeanFormKey[],
): BeanFormLayout {
  const groups = (Object.keys(GROUP_LABELS) as BeanMoreGroup[])
    .filter((group) => more.has(group))
    .map((group) => ({
      group,
      label: GROUP_LABELS[group],
      fields: more.get(group),
    }));
  return {
    sections,
    more: groups,
    moreCount: groups.reduce((sum, group) => sum + group.fields.length, 0),
    frozen,
  };
}

type FormGreenBean = DeepReadonly<Partial<IGreenBean>>;

/** The fields of a green bean in their order, and which wait in "More fields" while empty. */
const GREEN_PLACES: readonly Readonly<{
  key: BeanFormKey;
  label: string;
  section: BeanFormSection;
  rare?: (green: FormGreenBean) => boolean;
}>[] = [
  { key: 'name', label: 'BEAN_DATA_NAME', section: 'bean' },
  { key: 'date', label: 'BEAN_DATA_BUY_DATE', section: 'bean' },
  { key: 'weight', label: 'BEAN_DATA_WEIGHT', section: 'bean' },
  { key: 'cost', label: 'BEAN_DATA_COST', section: 'bean' },
  {
    key: 'url',
    label: 'BEAN_DATA_URL',
    section: 'bean',
    rare: (g) => filled(g.url),
  },
  {
    key: 'ean_article_number',
    label: 'BEAN_DATA_EAN',
    section: 'bean',
    rare: (g) => filled(g.ean_article_number),
  },
  {
    key: 'attachments',
    label: 'BREW_DATA_ATTACHMENTS',
    section: 'bean',
    rare: (g) => (g.attachments?.length ?? 0) > 0,
  },
  {
    key: 'bean_information',
    label: 'BEAN_SORT_INFORMATION',
    section: 'origin',
  },
  { key: 'aromatics', label: 'BEAN_DATA_AROMATICS', section: 'tasting' },
  {
    key: 'cupping_points',
    label: 'BEAN_DATA_CUPPING_POINTS',
    section: 'tasting',
    rare: (g) => filled(g.cupping_points),
  },
  {
    key: 'decaffeinated',
    label: 'BEAN_DATA_DECAFFEINATED',
    section: 'tasting',
    rare: (g) => g.decaffeinated === true,
  },
  { key: 'rating', label: 'BREW_DATA_RATING', section: 'tasting' },
  { key: 'note', label: 'NOTES', section: 'tasting' },
];

/**
 * The fields of a green bean: name, buy date, weight, cost, one origin,
 * flavour, rating and notes always; the rarer ones once they hold a value,
 * else in "More fields". The green bean has no switches of its own.
 */
export function greenBeanFormLayout(greenBean: FormGreenBean): BeanFormLayout {
  const sections: Record<BeanFormSection, BeanFormKey[]> = {
    bean: [],
    roast: [],
    origin: [],
    tasting: [],
  };
  const rare: BeanFormField[] = [];
  for (const { key, label, section, rare: has } of GREEN_PLACES) {
    if (!has || has(greenBean)) {
      sections[section].push(key);
    } else {
      rare.push({ key, label });
    }
  }
  const more = new Map<BeanMoreGroup, BeanFormField[]>(
    rare.length > 0 ? [['other', rare]] : [],
  );
  return withGroups(sections, more, []);
}

/** The fields of one origin, by where the form shows them. */
export interface OriginLayout {
  /** In the grid of the origin. */
  readonly grid: readonly (keyof IBeanInformation)[];
  /** Behind "More details · n", while empty. */
  readonly more: readonly (keyof IBeanInformation)[];
  /** The share row of a blend. */
  readonly share: boolean;
}

const ORIGIN_MAIN = ['country', 'region', 'variety', 'processing'] as const;
const ORIGIN_DETAILS = ['elevation', 'harvest_time', 'farm', 'farmer'] as const;
const ORIGIN_EXTRA = [
  'certification',
  'purchasing_price',
  'fob_price',
] as const;

/**
 * The fields of `origin`: country, region, variety and processing in the
 * grid; elevation, harvest, farm and farmer behind "More details" while
 * empty; a field switched off only with a value. The share only in a
 * blend. The fields `typedInto` stay, or one emptied for a new value would
 * vanish under the cursor.
 */
export function originLayout(
  set: Readonly<IBeanParameter>,
  origin: DeepReadonly<Partial<IBeanInformation>>,
  blend: boolean,
  green = false,
  typedInto?: ReadonlySet<keyof IBeanInformation>,
): OriginLayout {
  const has = (key: keyof IBeanInformation) =>
    typedInto?.has(key) || filled(origin[key]);
  const shown = (key: keyof IBeanInformation & keyof IBeanParameter) =>
    set[key] === true || has(key);
  // The harvest is what a green bean is bought by.
  const main: readonly (keyof IBeanInformation & keyof IBeanParameter)[] = green
    ? [...ORIGIN_MAIN, 'harvest_time']
    : ORIGIN_MAIN;
  const details = ORIGIN_DETAILS.filter((key) => !main.includes(key));
  return {
    grid: [
      ...main.filter(shown),
      ...details.filter(has),
      ...ORIGIN_EXTRA.filter(shown),
    ],
    more: details.filter((key) => set[key] === true && !has(key)),
    share: blend && shown('percentage'),
  };
}

/**
 * A number as a cell of the form holds it, to type on: '' for 0, which the
 * cell shows as "–" and which is saved as 0 again, as the stored fields
 * have no empty number. A number stored as text ("12,5") is read as one.
 */
export function cellNumberText(value: unknown, language: string): string {
  const number = positiveDecimal(value);
  return number > 0 ? typedNumberText(number, language) : '';
}

/** A cost as its cell shows it, beside the chosen currency. */
export interface CostCell {
  /** '' for no cost. */
  readonly value: string;
  readonly unit: string;
}

/**
 * The cost of a bag with two decimals in the language of the app, all of
 * them where more are stored, beside the symbol of the currency of the
 * settings; the bean stores no currency.
 */
export function costCell(
  cost: unknown,
  language: string,
  currency: string,
): CostCell {
  const number = positiveDecimal(cost);
  const rounded = Math.round(number * 100) / 100;
  return {
    value:
      number === 0
        ? ''
        : Math.abs(rounded - number) < 1e-9
          ? numberText(number, language, { min: 2, max: 2, grouping: false })
          : typedNumberText(number, language),
    unit: currencySymbol(currency),
  };
}
