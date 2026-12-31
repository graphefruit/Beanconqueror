import { IBean } from '../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../interfaces/bean/iBeanRoastInformation';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { cellNumberText } from '../beans/bean-form-layout-rules';
import {
  languageTag,
  positiveDecimal,
  typedDecimal,
  typedNumberText,
} from '../core/number-text';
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

export type MeasuredField = Exclude<SharedRoastField, 'roaster_machine'>;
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

/** The fields of a roast that hold a number, as typed in the mask. */
export type RoastValueField = MeasuredField | 'green_bean_weight';

/**
 * A stored roast value as its field shows it. The room temperature may be
 * below zero; every other value shows only when above it.
 */
function fieldText(
  field: RoastValueField,
  value: unknown,
  language: string,
): string {
  if (isTime(field)) {
    return roastTimeText(Number(value));
  }
  return field === 'outside_temperature' &&
    typeof value === 'number' &&
    value < 0
    ? typedNumberText(value, language)
    : cellNumberText(value, language);
}

/** A typed decimal that may be below zero; 0 for none. */
function signedDecimal(typed: string, language?: string): number {
  const number = typedDecimal(typed, language);
  return Number.isFinite(number) ? number : 0;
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
 * A typed value as stored: a time in seconds, a number read with the
 * grouping of `language`, 0 for none.
 */
export function parsedValue(
  field: RoastValueField,
  typed: string,
  language?: string,
): number {
  if (isTime(field)) {
    return parseRoastTime(typed) ?? 0;
  }
  return field === 'outside_temperature'
    ? signedDecimal(typed, language)
    : positiveDecimal(typed, language);
}

/** The shared fields of a recorded roast as typed. */
export function typedSharedRoast(
  draft: RoastDraft,
  language?: string,
): SharedRoast {
  const roast = { roaster_machine: draft.roaster_machine } as SharedRoast;
  for (const field of MEASURED_FIELDS) {
    roast[field] = parsedValue(field, draft[field], language);
  }
  return roast;
}

export type GroupBean = DeepReadonly<
  Pick<
    IBean,
    | 'config'
    | 'frozenGroupId'
    | 'frozenId'
    | 'weight'
    | 'bean_roast_information'
  >
>;

/** The beans of the roast of `bean`, its frozen portions and the bag left open, in stored order; only itself when it was not frozen. */
export function portionsOf<B extends GroupBean>(
  beans: readonly B[],
  bean: B,
): B[] {
  return bean.frozenGroupId
    ? beans.filter((other) => other.frozenGroupId === bean.frozenGroupId)
    : [bean];
}

type PortionBean = DeepReadonly<
  Partial<Pick<IBean, 'frozenId'>> & {
    config?: Partial<Pick<IBean['config'], 'unix_timestamp'>>;
  }
>;

/**
 * The frozen portions among the beans of one roast, in the order they were
 * made; of one second in the order given, which is the stored order for all
 * that number portions. A thawed portion stays one. The bag left open keeps the group of
 * its roast but has no frozen id: its weights belong to the roast, but it is
 * no portion.
 */
export function frozenPortions<B extends PortionBean>(
  beans: readonly B[],
): B[] {
  return beans
    .filter((bean) => !!bean.frozenId)
    .sort(
      (a, b) =>
        (a.config?.unix_timestamp ?? 0) - (b.config?.unix_timestamp ?? 0),
    );
}

type BagBean = DeepReadonly<
  Pick<IBean, 'frozenGroupId' | 'frozenId'> & {
    config: Pick<IBean['config'], 'uuid' | 'unix_timestamp'>;
  }
>;

/**
 * The number of each frozen portion by its uuid, counted within its bag in
 * the order of `frozenPortions` over the stored beans. A thawed portion keeps
 * its number, so the portions still frozen keep theirs on the card too.
 */
export function portionNumbers(
  beans: readonly BagBean[],
): ReadonlyMap<string, number> {
  const bags = new Map<string, BagBean[]>();
  for (const bean of beans) {
    if (bean.frozenGroupId) {
      bags.set(bean.frozenGroupId, [
        ...(bags.get(bean.frozenGroupId) ?? []),
        bean,
      ]);
    }
  }
  const numbers = new Map<string, number>();
  for (const bag of bags.values()) {
    frozenPortions(bag).forEach((portion, index) =>
      numbers.set(portion.config.uuid, index + 1),
    );
  }
  return numbers;
}

/** A frozen portion: which of how many, and the green weight of the whole roast. */
export interface FrozenPart {
  /** Null for the bag left open, which shares the roast but is no portion. */
  readonly part: number | null;
  readonly parts: number;
  readonly green: number;
}

/** The place of `bean` among the portions of its roast; null when it was not frozen in portions. */
export function frozenPart<B extends GroupBean>(
  beans: readonly B[],
  bean: B,
): FrozenPart | null {
  const roast = portionsOf(beans, bean);
  const portions = frozenPortions(roast);
  if (roast.length < 2 || portions.length === 0) {
    return null;
  }
  const part =
    portions.findIndex((portion) => portion.config.uuid === bean.config.uuid) +
    1;
  return {
    part: part || null,
    parts: portions.length,
    green: roast.reduce(
      (sum, portion) =>
        sum + (portion.bean_roast_information?.green_bean_weight ?? 0),
      0,
    ),
  };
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
 * The green bean left for this roast: its weight less what the other
 * roasts used, 0 once they used more. `own` is what the stored roast being
 * edited used, which is free again for it. Null for a green bean without
 * weight.
 */
export function greenFree(
  greenWeight: number,
  used: number,
  own: number,
): number | null {
  return greenWeight > 0 ? Math.max(0, greenWeight - used + own) : null;
}

type LastRoastBean = DeepReadonly<
  Pick<IBean, 'config' | 'bean_roast_information'> &
    Partial<Pick<IBean, 'roastingDate'>>
>;

/**
 * The roast done last of the green bean `greenBeanUuid`, else of any green
 * bean, by its roast date; of one date the one stored last. A portion frozen
 * later from an older roast is stored later, so the date decides first.
 * Undefined before the first roast.
 */
export function lastRoast<B extends LastRoastBean>(
  beans: readonly B[],
  greenBeanUuid = '',
): B | undefined {
  let last: B | undefined;
  let lastOfGreen: B | undefined;
  for (const bean of beans) {
    const green = bean.bean_roast_information?.bean_uuid;
    if (!green) {
      continue;
    }
    if (!last || later(bean, last)) {
      last = bean;
    }
    if (
      greenBeanUuid &&
      green === greenBeanUuid &&
      (!lastOfGreen || later(bean, lastOfGreen))
    ) {
      lastOfGreen = bean;
    }
  }
  return lastOfGreen ?? last;
}

function later(bean: LastRoastBean, than: LastRoastBean): boolean {
  // Stored in several formats over the versions, so compared as times.
  const date = Date.parse(bean.roastingDate ?? '') || 0;
  const thanDate = Date.parse(than.roastingDate ?? '') || 0;
  return date === thanDate
    ? bean.config.unix_timestamp >= than.config.unix_timestamp
    : date > thanDate;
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
  greenBean: Pick<DeepReadonly<IGreenBean>, CopiedGreenFields | 'config'>,
  draft: RoastDraft,
  language?: string,
): Partial<IBean> {
  const green = positiveDecimal(draft.green_bean_weight, language);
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
    weight: positiveDecimal(draft.weight, language),
    bean_roasting_type: (draft.bean_roasting_type ||
      'UNKNOWN') as IBean['bean_roasting_type'],
    roast_range: draft.roast_range,
    roast: draft.roast as IBean['roast'],
    roast_custom: draft.roast === 'CUSTOM_ROAST' ? draft.roast_custom : '',
    note: draft.note,
    bean_roast_information: {
      ...typedSharedRoast(draft, language),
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
  /** Pieces of a line ("Kenya", "Kiambu", …), shown with a dot between them. */
  readonly pieces?: readonly string[];
  readonly key?: string;
  readonly params?: Readonly<Record<string, string>>;
  /** Key of a short line on where the value comes from. */
  readonly note?: string;
}

/** How the copy list shows dates and amounts, in the language and settings of the app. */
export interface CopyFormats {
  readonly date: (date: string) => string;
  readonly grams: (grams: number) => string;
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
function originPieces(bean: Partial<IBean>): string[] {
  const origin = bean.bean_information?.[0];
  return ORIGIN_SHOWN.map((field) => origin?.[field]).filter(
    (value): value is string => typeof value === 'string' && value !== '',
  );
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
    { label: 'BEAN_SORT_INFORMATION', pieces: originPieces(bean) },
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
  return rows.filter((row) => row.key || row.text || row.pieces?.length).length;
}

/** The day of a roast as its mask names it, "10.12." in German, "12/10" in English; '' for none. */
export function roastDayText(date: string, language: string): string {
  const at = Date.parse(date);
  if (!date || Number.isNaN(at)) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat(languageTag(language), {
      day: '2-digit',
      month: '2-digit',
    }).format(at);
  } catch {
    return '';
  }
}
