import moment from 'moment';

import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { DeepReadonly } from '../core/read-only';

/**
 * Rules about a single bean for new code, as pure functions of store data.
 * One with the name of a method of `Bean` gives the same result; the current
 * time comes in as a parameter.
 */

type BeanFields<K extends keyof IBean> = Pick<DeepReadonly<IBean>, K>;

export function isFrozen(
  bean: BeanFields<'frozenDate' | 'unfrozenDate'>,
): boolean {
  return !!bean.frozenDate && !bean.unfrozenDate;
}

export function hasFrozenInformation(
  bean: BeanFields<'frozenDate' | 'unfrozenDate'>,
): boolean {
  return !!(bean.frozenDate || bean.unfrozenDate);
}

export function isSelfRoasted(bean: {
  readonly bean_roast_information?: { readonly bean_uuid?: string };
}): boolean {
  return !!bean.bean_roast_information?.bean_uuid;
}

/** The key of the roasting type of a bean; older entries and imports left it empty. */
export function roastingTypeOf(
  bean: BeanFields<'bean_roasting_type'>,
): IBean['bean_roasting_type'] {
  return bean.bean_roasting_type || ('UNKNOWN' as IBean['bean_roasting_type']);
}

/** A bean without a code, also one of null, was not scanned. */
export function isScannedBean(bean: BeanFields<'qr_code'>): boolean {
  return !!bean.qr_code;
}

export function hasPhotos(bean: BeanFields<'attachments'>): boolean {
  return !!bean.attachments && bean.attachments.length > 0;
}

/** Whether the card shows the price per kilogram next to the cost. */
export function showsCostPerKg(bean: BeanFields<'weight' | 'cost'>): boolean {
  return (
    !!bean.weight &&
    bean.weight > 0 &&
    bean.weight !== 1000 &&
    !!bean.cost &&
    bean.cost > 0
  );
}

/**
 * The time of a stored date in milliseconds, undefined without a readable
 * one. Dates are stored in UTC, with an offset or without a time, so their
 * texts do not compare; one without a time means the start of the local day.
 */
export function storedTime(text: string | undefined): number | undefined {
  const time = Date.parse(
    /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') ? `${text}T00:00:00` : (text ?? ''),
  );
  return Number.isNaN(time) ? undefined : time;
}

/** Days are counted between the starts of the local days. */
function startOfDay(time: moment.MomentInput): moment.Moment {
  return moment(time).startOf('day');
}

/**
 * Age of the roast in days at `now` (milliseconds). An archived bean stops
 * ageing on the day of its last brew, `lastBrewAt` (seconds, as
 * `config.unix_timestamp`), if it has one. Days in the freezer count one per
 * 90.
 */
export function beanAgeInDays(
  bean: BeanFields<'roastingDate' | 'finished' | 'frozenDate' | 'unfrozenDate'>,
  now: number,
  lastBrewAt: number | undefined,
): number {
  if (
    bean.roastingDate === null ||
    bean.roastingDate === undefined ||
    bean.roastingDate === ''
  ) {
    return 0;
  }
  const today =
    bean.finished && lastBrewAt !== undefined
      ? startOfDay(lastBrewAt * 1000)
      : startOfDay(now);
  const roastingDate = startOfDay(bean.roastingDate);
  if (!bean.frozenDate) {
    return today.diff(roastingDate, 'days');
  }

  const frozenDate = startOfDay(bean.frozenDate);
  // The days between roasting and freezing count in full.
  let days = frozenDate.diff(roastingDate, 'days');
  if (bean.unfrozenDate) {
    const unfrozenDate = startOfDay(bean.unfrozenDate);
    days += Math.floor(unfrozenDate.diff(frozenDate, 'days') / 90);
    days += today.diff(unfrozenDate, 'days');
  } else {
    // Still frozen, or used straight from the freezer.
    days += Math.floor(today.diff(frozenDate, 'days') / 90);
  }
  return days;
}

/**
 * The age to show: none without a roast date, nor where the dates give a
 * negative one, as with a roast date in the future or a bean frozen before it.
 */
export function shownAgeInDays(
  bean: BeanFields<'roastingDate' | 'finished' | 'frozenDate' | 'unfrozenDate'>,
  now: number,
  lastBrewAt: number | undefined,
): number | undefined {
  const days = bean.roastingDate
    ? beanAgeInDays(bean, now, lastBrewAt)
    : undefined;
  return days >= 0 ? days : undefined;
}

/** Whether the roast date is a local day after the one of `now`. */
export function roastDateAhead(date: string | undefined, now: number): boolean {
  return storedTime(date) > moment(now).endOf('day').valueOf();
}

export function isBlend(bean: { readonly beanMix?: BEAN_MIX_ENUM }): boolean {
  return (
    BEAN_MIX_ENUM[bean.beanMix as unknown as keyof typeof BEAN_MIX_ENUM] ===
    BEAN_MIX_ENUM.BLEND
  );
}

/** Which of the three ways the roast degree of a bean is shown in. */
export function roastShownAs(
  bean: BeanFields<'roast'>,
): 'unknown' | 'custom' | 'named' {
  const roast = bean.roast as string;
  if (roast === 'UNKNOWN') {
    return 'unknown';
  }
  return roast === 'CUSTOM_ROAST' ? 'custom' : 'named';
}

/** The weight lost in roasting in percent; null unless both weights are known and it lost. */
export function weightLoss(green: number, roasted: number): number | null {
  return green > 0 && roasted > 0 && roasted <= green
    ? ((green - roasted) / green) * 100
    : null;
}

/**
 * What a roast lost of the green beans: its share in percent and its grams;
 * undefined unless both weights are known and the roasted beans weigh no
 * more.
 */
export function roastWeightLoss(
  greenBeanWeight: unknown,
  roastedWeight: unknown,
): { percent: number; grams: number } | undefined {
  const green = Number(greenBeanWeight);
  const roasted = Number(roastedWeight);
  const percent = weightLoss(green, roasted);
  return percent === null ? undefined : { percent, grams: green - roasted };
}

/** What the roaster's code describes; a value from the code replaces the own one. */
const ROASTER_FIELDS = [
  'name',
  'roaster',
  'roast',
  'roast_custom',
  'roast_range',
  'beanMix',
  'bean_roasting_type',
  'aromatics',
  'cupping_points',
  'decaffeinated',
  'ean_article_number',
  'url',
  'co2e_kg',
  'qr_code',
] as const satisfies readonly (keyof IBean)[];

/** The code may carry these too, but once filled in they are the user's own. */
const OWN_FIELDS = [
  'roastingDate',
  'weight',
  'cost',
  'note',
] as const satisfies readonly (keyof IBean)[];

type QrCodeFields =
  | (typeof ROASTER_FIELDS)[number]
  | (typeof OWN_FIELDS)[number]
  | 'bean_information';

/**
 * Zero, `false` and `UNKNOWN` are what the code and a new bean hold for "not
 * given": a code without a word on caffeine must not undo an own "decaffeinated".
 */
function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    value === 0 ||
    value === false ||
    value === 'UNKNOWN'
  );
}

function countryOf(origin: IBeanInformation): string {
  return (origin.country ?? '').trim().toLowerCase();
}

function filledIn<T extends object>(own: T, fromCode: T): T {
  const merged = { ...own };
  for (const key of Object.keys(fromCode) as (keyof T)[]) {
    if (!isBlank(fromCode[key])) {
      merged[key] = fromCode[key];
    }
  }
  return merged;
}

/**
 * The changes that refreshing a bean from its roaster's QR code makes. Only
 * fields the code describes change, and only where it gives a value: the
 * user's own entries (rating, photos, archive and freezer state, a filled-in
 * roast date, amount, cost or note, origin details the code leaves blank,
 * further origins) stay. An origin of the code completes the user's origin of
 * the same country; one of another country never mixes with it.
 */
export function refreshFromQrCode(
  own: BeanFields<QrCodeFields>,
  fromCode: BeanFields<QrCodeFields>,
): Partial<IBean> {
  const changes: Partial<Record<QrCodeFields, unknown>> = {};
  for (const key of ROASTER_FIELDS) {
    if (!isBlank(fromCode[key])) {
      changes[key] = fromCode[key];
    }
  }
  for (const key of OWN_FIELDS) {
    if (isBlank(own[key]) && !isBlank(fromCode[key])) {
      changes[key] = fromCode[key];
    }
  }
  const ownOrigins = own.bean_information ?? [];
  const codeOrigins = fromCode.bean_information ?? [];
  const unmatched = [...ownOrigins];
  const fromCodeMerged = codeOrigins.map((origin) => {
    const i = unmatched.findIndex(
      (mine) => countryOf(mine) === countryOf(origin),
    );
    return i < 0 ? { ...origin } : filledIn(unmatched.splice(i, 1)[0], origin);
  });
  changes.bean_information = [
    ...fromCodeMerged,
    ...unmatched.map((origin) => ({ ...origin })),
  ];
  return changes as Partial<IBean>;
}
