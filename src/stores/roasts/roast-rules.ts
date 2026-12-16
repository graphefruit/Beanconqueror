import { IBean } from '../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../interfaces/bean/iBeanRoastInformation';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { cellNumberText } from '../beans/bean-form-layout-rules';
import { positiveDecimal } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import {
  parseRoastTime,
  RoastTimeField,
  roastTimeText,
} from './roast-time-rules';

/** Rules of the roast mask, as pure functions of store data and the typed texts. */

/**
 * The fields of a roast that belong to the whole roast: a frozen portion
 * shares them with the other portions of its roast. The green bean weight
 * and the roasted weight are each portion's own.
 */
export const SHARED_ROAST_FIELDS = [
  'roaster_machine',
  'roast_length',
  'drop_temperature',
  'first_crack_minute',
  'first_crack_temperature',
  'second_crack_minute',
  'second_crack_temperature',
  'outside_temperature',
  'humidity',
] as const satisfies readonly (keyof IBeanRoastInformation)[];

export type SharedRoastField = (typeof SHARED_ROAST_FIELDS)[number];
export type SharedRoast = Pick<IBeanRoastInformation, SharedRoastField>;

/** The measured fields "Take over the last roast" fills: times and temperatures. */
export const LAST_ROAST_FIELDS = [
  'roast_length',
  'drop_temperature',
  'first_crack_minute',
  'first_crack_temperature',
  'second_crack_minute',
  'second_crack_temperature',
] as const satisfies readonly SharedRoastField[];

type MeasuredField = Exclude<SharedRoastField, 'roaster_machine'>;
const MEASURED_FIELDS = SHARED_ROAST_FIELDS.filter(
  (field): field is MeasuredField => field !== 'roaster_machine',
);
export const TIME_FIELDS: readonly RoastTimeField[] = [
  'roast_length',
  'first_crack_minute',
  'second_crack_minute',
];

/** The roast mask's input, as typed: numbers and times as text, '' for none. */
export interface RoastDraft extends Record<MeasuredField, string> {
  roaster_machine: string;
  green_bean_weight: string;
  /** The weight after roasting, which is the weight of the roasted bean. */
  weight: string;
  roastingDate: string;
  /** Key of the roast category; '' for none. */
  bean_roasting_type: string;
  /** 1 to 5; 0 for none. */
  roast_range: number;
  /** Key of the roast type; 'UNKNOWN' for none. */
  roast: string;
  roast_custom: string;
  note: string;
}

const isTime = (field: string): field is RoastTimeField =>
  (TIME_FIELDS as readonly string[]).includes(field);

/** A stored roast value as its field shows it. */
function fieldText(
  field: MeasuredField | 'green_bean_weight',
  value: unknown,
  language: string,
): string {
  return isTime(field)
    ? roastTimeText(Number(value))
    : cellNumberText(value, language);
}

/** An empty draft to record a roast on `roastingDate` with `machine`. */
export function newRoastDraft(
  roastingDate: string,
  machine: string,
): RoastDraft {
  return {
    roaster_machine: machine,
    green_bean_weight: '',
    roast_length: '',
    drop_temperature: '',
    first_crack_minute: '',
    first_crack_temperature: '',
    second_crack_minute: '',
    second_crack_temperature: '',
    outside_temperature: '',
    humidity: '',
    weight: '',
    roastingDate,
    bean_roasting_type: '',
    roast_range: 0,
    roast: 'UNKNOWN',
    roast_custom: '',
    note: '',
  };
}

type RoastedBean = Pick<
  DeepReadonly<IBean>,
  | 'weight'
  | 'roastingDate'
  | 'bean_roasting_type'
  | 'roast_range'
  | 'roast'
  | 'roast_custom'
  | 'note'
> & {
  readonly bean_roast_information?: DeepReadonly<IBeanRoastInformation> | null;
};

/** The draft of the roast of a stored bean; a bean without roast reads as empty. */
export function roastDraftOf(bean: RoastedBean, language: string): RoastDraft {
  const roast = bean.bean_roast_information;
  const draft = newRoastDraft(bean.roastingDate, roast?.roaster_machine ?? '');
  for (const field of [...MEASURED_FIELDS, 'green_bean_weight'] as const) {
    draft[field] = fieldText(field, roast?.[field], language);
  }
  return {
    ...draft,
    weight: cellNumberText(bean.weight, language),
    bean_roasting_type:
      (bean.bean_roasting_type as string) === 'UNKNOWN'
        ? ''
        : bean.bean_roasting_type,
    roast_range: bean.roast_range,
    roast: bean.roast,
    roast_custom: bean.roast_custom,
    note: bean.note,
  };
}

/**
 * The value to store of a field: the stored one while its text is still
 * what the field showed of it, so a value is never changed only by being
 * shown; else the typed one, 0 for none.
 */
function savedValue(
  field: MeasuredField | 'green_bean_weight',
  typed: string,
  stored: unknown,
  language: string,
): number {
  if (
    typeof stored === 'number' &&
    typed === fieldText(field, stored, language)
  ) {
    return stored;
  }
  return isTime(field) ? (parseRoastTime(typed) ?? 0) : positiveDecimal(typed);
}

/** The shared fields of the roast to store from the draft, against what is stored. */
export function savedSharedRoast(
  draft: RoastDraft,
  stored: DeepReadonly<IBeanRoastInformation> | null | undefined,
  language: string,
): SharedRoast {
  const roast = { roaster_machine: draft.roaster_machine } as SharedRoast;
  for (const field of MEASURED_FIELDS) {
    roast[field] = savedValue(field, draft[field], stored?.[field], language);
  }
  return roast;
}

/** What one save of the edit mask changes. */
export interface RoastEdit {
  readonly shared: SharedRoast;
  readonly green_bean_weight: number;
  /** The weight after roasting, the weight of the bean. */
  readonly weight: number;
}

/** The edit to store from the draft of the stored bean `bean`. */
export function roastEditOf(
  draft: RoastDraft,
  bean: RoastedBean,
  language: string,
): RoastEdit {
  const roast = bean.bean_roast_information;
  return {
    shared: savedSharedRoast(draft, roast, language),
    green_bean_weight: savedValue(
      'green_bean_weight',
      draft.green_bean_weight,
      roast?.green_bean_weight,
      language,
    ),
    weight: savedValue(
      'green_bean_weight',
      draft.weight,
      bean.weight,
      language,
    ),
  };
}

type GroupBean = DeepReadonly<
  Pick<IBean, 'config' | 'frozenGroupId' | 'weight' | 'bean_roast_information'>
>;

/** The portions frozen from the roast of `bean`, in stored order; only itself when it has none. */
function portionsOf<B extends GroupBean>(beans: readonly B[], bean: B): B[] {
  return bean.frozenGroupId
    ? beans.filter((other) => other.frozenGroupId === bean.frozenGroupId)
    : [bean];
}

/**
 * The beans to store for an edit of the roast of the bean `uuid`, as copies
 * of the stored ones: that bean with all of the edit, the other portions
 * frozen from the same roast with the shared fields the edit changed, so a
 * portion keeps what nobody changed now.
 */
export function roastEdits<B extends GroupBean>(
  beans: readonly B[],
  uuid: string,
  edit: RoastEdit,
): IBean[] {
  const bean = beans.find((entry) => entry.config.uuid === uuid);
  if (!bean) {
    return [];
  }
  const changed = SHARED_ROAST_FIELDS.filter(
    (field) => edit.shared[field] !== bean.bean_roast_information?.[field],
  );
  return portionsOf(beans, bean).map((portion) => {
    const copy = structuredClone(portion) as unknown as IBean;
    const roast = { ...copy.bean_roast_information };
    for (const field of portion === bean ? SHARED_ROAST_FIELDS : changed) {
      (roast[field] as unknown) = edit.shared[field];
    }
    if (portion === bean) {
      roast.green_bean_weight = edit.green_bean_weight;
      copy.weight = edit.weight;
    }
    copy.bean_roast_information = roast;
    return copy;
  });
}

/** The roast fields and weight of each bean, to put back what an edit changed. */
export type RoastBefore = readonly {
  readonly uuid: string;
  readonly roast: DeepReadonly<IBeanRoastInformation> | null;
  readonly weight: number;
}[];

/** What `roastEdits` changes, as it is stored before. */
export function roastBefore<B extends GroupBean>(
  beans: readonly B[],
  uuid: string,
): RoastBefore {
  const bean = beans.find((entry) => entry.config.uuid === uuid);
  return bean
    ? portionsOf(beans, bean).map((portion) => ({
        uuid: portion.config.uuid,
        roast: portion.bean_roast_information ?? null,
        weight: portion.weight,
      }))
    : [];
}

/** The stored beans with their roast fields and weight as in `before`. */
export function restoredRoasts<B extends GroupBean>(
  beans: readonly B[],
  before: RoastBefore,
): IBean[] {
  return before.flatMap(({ uuid, roast, weight }) => {
    const bean = beans.find((entry) => entry.config.uuid === uuid);
    if (!bean) {
      return [];
    }
    const copy = structuredClone(bean) as unknown as IBean;
    copy.bean_roast_information = structuredClone(roast);
    copy.weight = weight;
    return [copy];
  });
}

/** A frozen portion: which of how many, and the green weight of the whole roast. */
export interface FrozenPart {
  readonly part: number;
  readonly parts: number;
  readonly green: number;
}

/** The place of `bean` among the portions of its roast; null when it was not frozen in portions. */
export function frozenPart<B extends GroupBean>(
  beans: readonly B[],
  bean: B,
): FrozenPart | null {
  const portions = portionsOf(beans, bean);
  if (portions.length < 2) {
    return null;
  }
  return {
    part:
      portions.findIndex(
        (portion) => portion.config.uuid === bean.config.uuid,
      ) + 1,
    parts: portions.length,
    green: portions.reduce(
      (sum, portion) =>
        sum + (portion.bean_roast_information?.green_bean_weight ?? 0),
      0,
    ),
  };
}

/** The weight lost in roasting in percent; null unless both weights are known and it lost. */
export function weightLoss(green: number, roasted: number): number | null {
  return green > 0 && roasted > 0 && roasted <= green
    ? ((green - roasted) / green) * 100
    : null;
}

/** The development after the first crack, in seconds and in percent of the roast. */
export interface Development {
  readonly seconds: number;
  readonly percent: number;
}

/** Roast length minus the first crack; null unless both are known and in order. */
export function development(
  length: number | null,
  firstCrack: number | null,
): Development | null {
  if (!length || !firstCrack || firstCrack >= length) {
    return null;
  }
  const seconds = length - firstCrack;
  return { seconds, percent: Math.round((seconds / length) * 100) };
}

/**
 * The part of the green bean's cost the roast used, rounded to cents, as a
 * suggestion for the cost of the roasted bean; 0 when it cannot be told.
 */
export function proportionalCost(
  greenBean: Pick<DeepReadonly<IGreenBean>, 'cost' | 'weight'>,
  green: number,
): number {
  const cost = positiveDecimal(greenBean.cost);
  const weight = positiveDecimal(greenBean.weight);
  return cost && weight && green > 0
    ? Math.round((cost / weight) * green * 100) / 100
    : 0;
}

/**
 * The green bean left for this roast: its weight less what the other
 * roasts used. `own` is what the stored roast being edited used, which is
 * free again for it. Null for a green bean without weight.
 */
export function greenFree(
  greenWeight: number,
  used: number,
  own: number,
): number | null {
  return greenWeight > 0 ? greenWeight - used + own : null;
}

type LastRoastBean = DeepReadonly<
  Pick<IBean, 'config' | 'bean_roast_information'>
>;

/** The roast recorded last, of any green bean; undefined before the first. */
export function lastRoast<B extends LastRoastBean>(
  beans: readonly B[],
): B | undefined {
  let last: B | undefined;
  for (const bean of beans) {
    if (
      bean.bean_roast_information?.bean_uuid &&
      (!last || bean.config.unix_timestamp >= last.config.unix_timestamp)
    ) {
      last = bean;
    }
  }
  return last;
}

export type LastRoastTexts = Readonly<
  Record<(typeof LAST_ROAST_FIELDS)[number], string>
>;

/** The times and temperatures of the last roast as their fields show them; null when it has none. */
export function lastRoastTexts(
  roast: DeepReadonly<IBeanRoastInformation> | null | undefined,
  language: string,
): LastRoastTexts | null {
  const texts = {} as Record<(typeof LAST_ROAST_FIELDS)[number], string>;
  for (const field of LAST_ROAST_FIELDS) {
    texts[field] = fieldText(field, roast?.[field], language);
  }
  return Object.values(texts).some((text) => text !== '') ? texts : null;
}

/** The draft after "Take over the last roast", and how many values it took and kept. */
export interface LastRoastFill {
  readonly draft: RoastDraft;
  readonly taken: number;
  readonly kept: number;
}

/** Fills the empty times and temperatures from the last roast; typed values stay. */
export function fillFromLast(
  draft: RoastDraft,
  last: LastRoastTexts,
): LastRoastFill {
  const filled = { ...draft };
  let taken = 0;
  let kept = 0;
  for (const field of LAST_ROAST_FIELDS) {
    if (!last[field]) {
      continue;
    }
    if (!draft[field]) {
      filled[field] = last[field];
      taken++;
    } else if (draft[field] !== last[field]) {
      kept++;
    }
  }
  return { draft: filled, taken, kept };
}

type CopiedGreenFields =
  | 'name'
  | 'bean_information'
  | 'cupping_points'
  | 'ean_article_number'
  | 'url'
  | 'decaffeinated'
  | 'aromatics';

/**
 * The roasted bean a recorded roast becomes: from the green bean its name,
 * origin, cupping points, article number, website, decaf and flavours; from
 * the roast its data, weight, date, category, degree, type and note. The
 * green bean's note stays with the green bean. The roaster stays empty: the
 * bean is roasted by the user. Fields not named keep the defaults of a new
 * bean when it is stored.
 */
export function roastedBean(
  greenBean: Pick<
    DeepReadonly<IGreenBean>,
    CopiedGreenFields | 'config' | 'cost' | 'weight'
  >,
  draft: RoastDraft,
  language: string,
): Partial<IBean> {
  const green = positiveDecimal(draft.green_bean_weight);
  return {
    name: greenBean.name,
    bean_information: structuredClone(
      greenBean.bean_information,
    ) as IBean['bean_information'],
    cupping_points: greenBean.cupping_points,
    ean_article_number: greenBean.ean_article_number,
    url: greenBean.url,
    decaffeinated: greenBean.decaffeinated,
    aromatics: greenBean.aromatics,
    beanMix: 'SINGLE_ORIGIN' as IBean['beanMix'],
    roaster: '',
    roastingDate: draft.roastingDate,
    weight: positiveDecimal(draft.weight),
    cost: proportionalCost(greenBean, green),
    bean_roasting_type: (draft.bean_roasting_type ||
      'UNKNOWN') as IBean['bean_roasting_type'],
    roast_range: draft.roast_range,
    roast: draft.roast as IBean['roast'],
    roast_custom: draft.roast === 'CUSTOM_ROAST' ? draft.roast_custom : '',
    note: draft.note,
    bean_roast_information: {
      ...savedSharedRoast(draft, null, language),
      green_bean_weight: green,
      bean_uuid: greenBean.config.uuid,
    },
  };
}

/** A row of the copy list: a label key and a value as text or as a key. */
export interface CopyRow {
  readonly label: string;
  /** '' for none. */
  readonly text?: string;
  readonly key?: string;
  readonly params?: Readonly<Record<string, string>>;
  /** Key of a short line on where the value comes from. */
  readonly note?: string;
}

/** How the copy list shows dates and amounts, in the language and settings of the app. */
export interface CopyFormats {
  readonly date: (date: string) => string;
  readonly grams: (grams: number) => string;
  readonly cost: (cost: number) => string;
  readonly number: (value: number) => string;
}

const ORIGIN_SHOWN = [
  'country',
  'region',
  'variety',
  'processing',
  'harvest_time',
] as const;

/** The first origin in short: country, region, variety, processing and harvest. */
function originText(bean: Partial<IBean>): string {
  const origin = bean.bean_information?.[0];
  return ORIGIN_SHOWN.map((field) => origin?.[field])
    .filter(
      (value): value is string => typeof value === 'string' && value !== '',
    )
    .join(' · ');
}

const keyRow = (label: string, key: string | undefined): CopyRow =>
  key ? { label, key } : { label, text: '' };

/** The rows of the roast's own values. */
function roastRows(bean: Partial<IBean>, formats: CopyFormats): CopyRow[] {
  // Stored are the keys of the enums, not their values.
  const roast: string = bean.roast ?? 'UNKNOWN';
  const category: string = bean.bean_roasting_type ?? 'UNKNOWN';
  return [
    {
      label: 'BEAN_DATA_ROASTING_DATE',
      text: bean.roastingDate ? formats.date(bean.roastingDate) : '',
    },
    {
      label: 'BEAN_DATA_WEIGHT',
      text: bean.weight ? formats.grams(bean.weight) : '',
      note: 'BEAN_DATA_WEIGHT_AFTER_ROASTING',
    },
    {
      label: 'BEAN_DATA_COST',
      text: bean.cost ? formats.cost(bean.cost) : '',
      note: 'ROAST_COPY_COST_SHARE',
    },
    keyRow(
      'BEAN_DATA_ROASTING_TYPE',
      category === 'UNKNOWN' ? undefined : `BEAN_ROASTING_TYPE_${category}`,
    ),
    bean.roast_range
      ? {
          label: 'BEAN_DATA_ROAST_NAME',
          key: 'ROAST_COPY_DEGREE',
          params: { value: formats.number(bean.roast_range) },
        }
      : { label: 'BEAN_DATA_ROAST_NAME', text: '' },
    roast === 'CUSTOM_ROAST'
      ? { label: 'BEAN_DATA_ROAST_NAME_TYPE', text: bean.roast_custom ?? '' }
      : keyRow(
          'BEAN_DATA_ROAST_NAME_TYPE',
          roast === 'UNKNOWN' ? undefined : `ROAST_TYPE_${roast}`,
        ),
  ];
}

const textRow = (label: string, text: string | undefined): CopyRow => ({
  label,
  text: text ?? '',
});

/** What the roasted bean takes over, as the copy list shows it. */
export function copyList(
  bean: Partial<IBean>,
  formats: CopyFormats,
): CopyRow[] {
  return [
    textRow('BEAN_DATA_NAME', bean.name),
    ...roastRows(bean, formats),
    keyRow('BEAN_DATA_MIX', 'BEAN_MIX_SINGLE_ORIGIN'),
    textRow('BEAN_SORT_INFORMATION', originText(bean)),
    textRow('BEAN_DATA_AROMATICS', bean.aromatics),
    { ...textRow('NOTES', bean.note), note: 'ROAST_COPY_NOTE_STAYS' },
    textRow('BEAN_DATA_CUPPING_POINTS', bean.cupping_points),
    keyRow('BEAN_DATA_DECAFFEINATED', bean.decaffeinated ? 'YES' : 'NO'),
    textRow('BEAN_DATA_URL', bean.url),
    textRow('BEAN_DATA_EAN', bean.ean_article_number),
  ];
}

/** How many values of the copy list the roasted bean gets. */
export function copiedCount(rows: readonly CopyRow[]): number {
  return rows.filter((row) => row.key || row.text).length;
}
