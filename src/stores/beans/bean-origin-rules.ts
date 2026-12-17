import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { numberText, positiveDecimal } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly } from '../core/read-only';
import { Translate } from '../core/translate';
import { hasSortInformation, isBlendMix } from './bean-form-rules';

/**
 * The origins of a bean in its form: changing the mix never drops an origin
 * silently, a blend sums up its shares, and a new origin of a blend takes
 * the share still missing.
 */

type Origin = DeepReadonly<Partial<IBeanInformation>>;

/** What a change of the mix does to the origins. */
export type MixChange<T> =
  | { readonly kind: 'apply'; readonly origins: readonly T[] }
  /** Origins with values would go: the form asks first. */
  | {
      readonly kind: 'confirm';
      readonly origins: readonly T[];
      readonly removed: readonly T[];
    };

/**
 * The origins once the mix is `mix`: a blend keeps all; any other mix keeps
 * the first one with values, or the first. Empty origins go without a word;
 * when one with values would go, the form has to ask, naming `removed`,
 * before it takes `origins`.
 */
export function mixChange<T extends Origin>(
  mix: BEAN_MIX_ENUM | string | undefined,
  origins: readonly T[],
): MixChange<T> {
  if (isBlendMix(mix) || origins.length <= 1) {
    return { kind: 'apply', origins };
  }
  const holds = (origin: T) => !!origin && hasSortInformation(origin);
  // An empty first origin is no reason to drop one with values.
  const first = Math.max(0, origins.findIndex(holds));
  const kept = [origins[first]];
  const removed = origins.filter((origin, at) => at !== first && holds(origin));
  return removed.length > 0
    ? { kind: 'confirm', origins: kept, removed }
    : { kind: 'apply', origins: kept };
}

/**
 * The question before the origins `removed` go, "Remove 1 origin?", with
 * each named by its values: "Ethiopia · Sidama · Heirloom · washed".
 */
export function originRemoveQuestion(
  removed: readonly Origin[],
  language: string,
  t: Translate,
): { readonly question: string; readonly names: readonly string[] } {
  const count = removed.length;
  return {
    question: t(pluralKey('BEAN_ORIGIN_REMOVE_QUESTION', count, language), {
      count,
    }),
    names: removed.map(originSummary),
  };
}

/** The values that name an origin, in the order of its fields. */
export function originPieces(origin: Origin): string[] {
  return [
    origin.country,
    origin.region,
    origin.variety,
    origin.processing,
  ].filter(
    (value): value is string =>
      typeof value === 'string' && value.trim() !== '',
  );
}

/** Country, region, variety and processing of an origin, as far as given. */
export function originSummary(origin: Origin): string {
  return originPieces(origin).join(' · ');
}

function share(origin: Origin): number {
  return positiveDecimal(origin?.percentage);
}

/** Whether the shares of a blend, once one is given, do not make 100 %. */
export function sharesOff(
  mix: string | undefined,
  origins: readonly Origin[],
): boolean {
  if (!isBlendMix(mix) || !origins.some((origin) => share(origin) > 0)) {
    return false;
  }
  const sum = origins.reduce((total, origin) => total + share(origin), 0);
  return Math.round((100 - sum) * 10) / 10 !== 0;
}

/**
 * The sum of the shares of a blend, "Shares 90 % · 10 % missing", "Shares
 * 100 % · 2 without share"; undefined before the first share, and for any
 * other mix. Origins without a share keep it empty: nothing is shared out.
 */
export function originSharesText(
  mix: string | undefined,
  origins: readonly Origin[],
  language: string,
  t: Translate,
): string | undefined {
  const given = origins.filter((origin) => share(origin) > 0).length;
  if (!isBlendMix(mix) || given === 0) {
    return undefined;
  }
  const sum = origins.reduce((total, origin) => total + share(origin), 0);
  const percent = (value: number) => numberText(value, language, { max: 1 });
  const parts = [t('BEAN_ORIGIN_SHARES', { sum: percent(sum) })];
  // Rounded, so 33,3 + 33,3 + 33,4 is a whole.
  const rest = Math.round((100 - sum) * 10) / 10;
  if (rest > 0) {
    parts.push(t('BEAN_ORIGIN_SHARES_MISSING', { share: percent(rest) }));
  } else if (rest < 0) {
    parts.push(t('BEAN_ORIGIN_SHARES_OVER', { share: percent(-rest) }));
  } else if (given < origins.length) {
    const count = origins.length - given;
    parts.push(
      t(pluralKey('BEAN_ORIGIN_WITHOUT_SHARE', count, language), { count }),
    );
  }
  return parts.join(' · ');
}

/** The values of an origin no field has been typed into. */
export function emptyOrigin(): IBeanInformation {
  return {
    country: '',
    region: '',
    farm: '',
    farmer: '',
    elevation: '',
    harvest_time: '',
    variety: '',
    processing: '',
    certification: '',
    percentage: 0,
    purchasing_price: 0,
    fob_price: 0,
  };
}

/**
 * The origin "Add another origin" adds to a blend: empty, with the share
 * still missing to 100 %. None while no origin has a share, as the rest
 * would then be all of it, and none once the shares reach 100 %.
 */
export function addedOrigin(origins: readonly Origin[]): IBeanInformation {
  const sum = origins.reduce((total, origin) => total + share(origin), 0);
  const rest = sum > 0 ? Math.round((100 - sum) * 10) / 10 : 0;
  return { ...emptyOrigin(), percentage: Math.max(0, rest) };
}

/**
 * "2 origins – keep as a blend?" for a stored bean that is no blend but has
 * several origins, as from a QR code: all of them stay shown until the user
 * chooses. Undefined for any other bean.
 */
export function offerBlendText(
  mix: string | undefined,
  origins: readonly Origin[],
  language: string,
  t: Translate,
): string | undefined {
  const count = origins.length;
  return !isBlendMix(mix) && count > 1
    ? t(pluralKey('BEAN_ORIGIN_OFFER_BLEND', count, language), { count })
    : undefined;
}
