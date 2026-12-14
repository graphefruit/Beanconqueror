import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { ICardView } from '../../interfaces/parameter/iCardView';
import { cardFieldCount, cardSwitch } from '../core/card-field-rules';
import { CardLevelChange, CardLevelSource } from '../core/card-level-rules';
import { nameMatches } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';
import { SettingsPatch } from '../settings/settings-rules';

export type BeanFieldKey = keyof IBeanParameter;

/** The settings that choose the fields of a bean: of the form, of the card. */
export type BeanFieldSetting =
  'bean_manage_parameters' | 'bean_visible_list_view_parameters';

/** A page of Fields › Beans: its path, its words, what it counts. */
export interface BeanFieldPage {
  readonly path: string;
  /** The title and the head of the fields on. */
  readonly title: string;
  /** The head of the fields off. */
  readonly off: string;
  /** The plural key of "9 fields", "6 values". */
  readonly count: string;
  /** The card, of at most six values, not the form. */
  readonly card: boolean;
}

export const BEAN_FIELD_PAGES: Readonly<
  Record<BeanFieldSetting, BeanFieldPage>
> = {
  bean_manage_parameters: {
    path: 'beans/form',
    title: 'FIELDS_BEANS_FORM',
    off: 'FIELDS_NOT_IN_FORM',
    count: 'FIELDS_BEANS_FORM_COUNT',
    card: false,
  },
  bean_visible_list_view_parameters: {
    path: 'beans/card',
    title: 'FIELDS_BEANS_CARD',
    off: 'FIELDS_NEVER_ON_CARD',
    count: 'FIELDS_BEANS_CARD_COUNT',
    card: true,
  },
};

/** A field on Fields › Beans, with its switch. */
export interface BeanFieldRow {
  readonly key: BeanFieldKey;
  readonly label: string;
  /** What the field records, below its name; empty on the card. */
  readonly hint: string;
  readonly on: boolean;
  /** Always in the form: said as "always", no switch. */
  readonly always: boolean;
  /** Off on a full card: shown, not changed. */
  readonly locked: boolean;
}

export interface BeanFieldRows {
  /** The fields on, in the order of the form or the card. */
  readonly on: readonly BeanFieldRow[];
  /** The fields off, collapsed below them. */
  readonly off: readonly BeanFieldRow[];
  readonly count: number;
  /** The card holds six or more: the fields off are locked. */
  readonly full: boolean;
}

/** Each field of the form with its label; its hint is the label's key plus `_TOOLTIP`. */
const FORM: readonly (readonly [BeanFieldKey, string])[] = [
  ['name', 'BEAN_DATA_NAME'],
  ['roaster', 'BEAN_DATA_ROASTER'],
  ['buyDate', 'BEAN_DATA_BUY_DATE'],
  ['bestDate', 'BEAN_DATA_BEST_DATE'],
  ['openDate', 'BEAN_DATA_OPEN_DATE'],
  ['roastingDate', 'BEAN_DATA_ROASTING_DATE'],
  ['bean_roasting_type', 'BEAN_DATA_ROASTING_TYPE'],
  ['roast_range', 'BEAN_DATA_ROAST_NAME'],
  ['roast', 'BEAN_DATA_ROAST_NAME_TYPE'],
  ['rating', 'BREW_DATA_RATING'],
  ['beanMix', 'BEAN_SORT_MIX'],
  ['weight', 'BEAN_DATA_WEIGHT'],
  ['cost', 'BEAN_DATA_COST'],
  ['aromatics', 'BEAN_DATA_AROMATICS'],
  ['cupping_points', 'BEAN_DATA_CUPPING_POINTS'],
  ['decaffeinated', 'BEAN_DATA_DECAFFEINATED'],
  ['url', 'BEAN_DATA_URL'],
  ['ean_article_number', 'BEAN_DATA_EAN'],
  ['co2e_kg', 'BEAN_DATA_CO2E_KG'],
  ['note', 'NOTES'],
  ['attachments', 'BREW_DATA_ATTACHMENTS'],
  ['bean_information', 'ENABLE_BEAN_SORT_INFORMATION'],
];

/** The fields of the variety, in the form only while the variety is. */
export const BEAN_VARIETY_FIELDS: readonly (readonly [
  keyof IBeanInformation & BeanFieldKey,
  string,
])[] = [
  ['country', 'BEAN_DATA_COUNTRY'],
  ['region', 'BEAN_DATA_REGION'],
  ['farm', 'BEAN_DATA_FARM'],
  ['farmer', 'BEAN_DATA_FARMER'],
  ['elevation', 'BEAN_DATA_ELEVATION'],
  ['variety', 'BEAN_DATA_VARIETY'],
  ['processing', 'BEAN_DATA_PROCESSING'],
  ['harvest_time', 'BEAN_DATA_HARVEST_TIME'],
  ['percentage', 'BEAN_DATA_PERCENTAGE'],
  ['certification', 'BEAN_DATA_CERTIFICATION'],
  ['purchasing_price', 'BEAN_DATA_PURCHASING_PRICE'],
  ['fob_price', 'BEAN_DATA_FOB_PRICE'],
];

/** A bean needs its name, roaster, roast date and weight in the form. */
const ALWAYS: readonly BeanFieldKey[] = [
  'name',
  'roaster',
  'roastingDate',
  'weight',
];

/**
 * The fields the bean form shows: those switched on in `set`, and always
 * those it needs, also where an older version stored them off.
 */
export function beanFormFields(set: Readonly<IBeanParameter>): IBeanParameter {
  const fields = { ...set };
  for (const key of ALWAYS) {
    fields[key] = true;
  }
  return fields;
}

const VARIETY_KEYS: readonly BeanFieldKey[] = BEAN_VARIETY_FIELDS.map(
  ([key]) => key,
);

/**
 * Whether the bean form of `set` shows `key`: always the fields it needs, a
 * value of the variety only with the variety.
 */
export function beanFieldInForm(
  set: Readonly<IBeanParameter>,
  key: BeanFieldKey,
): boolean {
  if (VARIETY_KEYS.includes(key) && set.bean_information !== true) {
    return false;
  }
  return ALWAYS.includes(key) || set[key] === true;
}

/**
 * The values a bean card can show, in the order of the card: roaster and
 * country below the name, the bar of the rest, rating and age, then the
 * others. Name, photo and traits are always on it; notes, photos and
 * emissions never.
 */
export const BEAN_CARD_KEYS = [
  'roaster',
  'country',
  'weight',
  'rating',
  'roastingDate',
  'roast',
  'roast_range',
  'bean_roasting_type',
  'beanMix',
  'buyDate',
  'bestDate',
  'openDate',
  'cost',
  'aromatics',
  'cupping_points',
  'url',
  'ean_article_number',
  'region',
  'farm',
  'farmer',
  'elevation',
  'variety',
  'processing',
  'harvest_time',
  'percentage',
  'certification',
  'purchasing_price',
  'fob_price',
] as const satisfies readonly BeanFieldKey[];

export type BeanCardKey = (typeof BEAN_CARD_KEYS)[number];

/** The values with a place of their own on the card: the first five. */
export const BEAN_CARD_PLACED: readonly BeanCardKey[] = BEAN_CARD_KEYS.slice(
  0,
  5,
);

const LABELS = new Map([...FORM, ...BEAN_VARIETY_FIELDS]);
/** The bar and the age carry the names the card gives them. */
const CARD_LABELS = new Map<BeanFieldKey, string>([
  ['weight', 'BEAN_SORT_WEIGHT_REMAINING'],
  ['roastingDate', 'BEAN_SORT_BEAN_AGE'],
]);

/** The label of the value `key` on the bean card. */
export function beanCardLabel(key: BeanCardKey): string {
  return CARD_LABELS.get(key) ?? LABELS.get(key) ?? key;
}

function formRows(set: IBeanParameter): BeanFieldRow[] {
  const fields = set.bean_information
    ? [...FORM, ...BEAN_VARIETY_FIELDS]
    : FORM;
  return fields.map(([key, label]) => {
    const always = ALWAYS.includes(key);
    return {
      key,
      label,
      hint: `${label}_TOOLTIP`,
      on: beanFieldInForm(set, key),
      always,
      locked: false,
    };
  });
}

function cardRows(set: IBeanParameter, count: number): BeanFieldRow[] {
  return BEAN_CARD_KEYS.map((key) => ({
    key,
    label: beanCardLabel(key),
    hint: '',
    ...cardSwitch(set[key] === true, count),
    always: false,
  }));
}

/** The fields of `setting`: those on, those off, how many are on. */
export function beanFieldRows(
  setting: BeanFieldSetting,
  set: IBeanParameter,
): BeanFieldRows {
  const card = BEAN_FIELD_PAGES[setting].card;
  const count = card ? cardFieldCount(set, BEAN_CARD_KEYS) : 0;
  const rows = card ? cardRows(set, count) : formRows(set);
  const on = rows.filter((row) => row.on);
  return {
    on,
    off: rows.filter((row) => !row.on),
    count: card ? count : on.length,
    full: card && cardSwitch(false, count).locked,
  };
}

/** "9 fields in the form", "6 values on the card". */
export function beanFieldsCount(
  setting: BeanFieldSetting,
  set: IBeanParameter,
): number {
  return beanFieldRows(setting, set).count;
}

/** The rows whose name, as `nameOf` gives it, has a word starting with `query`. */
export function beanFieldsMatching(
  rows: readonly BeanFieldRow[],
  query: string,
  nameOf: (label: string) => string,
): readonly BeanFieldRow[] {
  return rows.filter((row) => nameMatches(nameOf(row.label), query));
}

/**
 * Switches the field `key` of `setting`. A value of the variety goes on the
 * card with the variety, which the details of a bean ask for as well, and
 * the variety goes off with the last of its values.
 */
export function beanFieldPatch(
  setting: BeanFieldSetting,
  key: BeanFieldKey,
  on: boolean,
  set: IBeanParameter,
): SettingsPatch {
  const variety = BEAN_FIELD_PAGES[setting].card && VARIETY_KEYS.includes(key);
  const varietyOn =
    on || VARIETY_KEYS.some((other) => other !== key && set[other] === true);
  return {
    [setting]: {
      [key]: on,
      ...(variety && varietyOn !== set.bean_information
        ? { bean_information: varietyOn }
        : {}),
    },
  };
}

/** The settings the views of the bean card are read from. */
export type BeanCardSettings = DeepReadonly<{
  bean_visible_list_view_parameters: IBeanParameter;
  bean_manage_parameters: IBeanParameter;
  bean_card_view?: ICardView;
}>;

/**
 * What the views of the bean card are worked out from: the card switches
 * are standard; detailed shows as delivered what the form records. The card
 * shows a chosen value also where its field is out of the form.
 */
export function beanCardSource(
  settings: Pick<BeanCardSettings, 'bean_visible_list_view_parameters'> &
    Partial<BeanCardSettings>,
): CardLevelSource<BeanCardKey> {
  const visible = settings.bean_visible_list_view_parameters;
  const form = settings.bean_manage_parameters;
  return {
    keys: BEAN_CARD_KEYS,
    placed: BEAN_CARD_PLACED,
    standard: (key) => visible[key] === true,
    view: settings.bean_card_view,
    compactDefault: 'roastingDate',
    detailedDefault: (key) => form !== undefined && beanFieldInForm(form, key),
    inForm: () => true,
  };
}

/**
 * `change` as settings: a value of the variety goes on the card with the
 * variety, as switching it does (`beanFieldPatch`).
 */
export function beanCardPatch(
  change: CardLevelChange<BeanCardKey>,
  set: IBeanParameter,
): SettingsPatch {
  const next = { ...set };
  const switches: Partial<IBeanParameter> = {};
  for (const [key, on] of Object.entries(change.standard)) {
    const patch = beanFieldPatch(
      'bean_visible_list_view_parameters',
      key as BeanCardKey,
      on === true,
      next,
    ).bean_visible_list_view_parameters;
    Object.assign(switches, patch);
    Object.assign(next, patch);
  }
  return {
    ...(Object.keys(switches).length > 0
      ? { bean_visible_list_view_parameters: switches }
      : {}),
    ...(Object.keys(change.view).length > 0
      ? { bean_card_view: change.view }
      : {}),
  };
}
