import currencyToSymbolMap from 'currency-symbol-map/map';
import moment from 'moment';

import { IMill } from '../../interfaces/mill/iMill';
import {
  formatGrind,
  grindScaleOf,
  hearGrind,
  parseGrind,
} from '../mills/grind-scale';
import { spokenFormats } from '../preparations/preparation-card-rules';
import { ratingAsStars } from '../settings/settings-view-rules';
import { numberText } from './number-text';
import { pluralKey } from './plural-key';

/**
 * The values of brews and beans as their cards and details write them, and
 * as a screen reader says them: one format per kind of value, the decimal
 * sign and grouping of the app language.
 */

/** A text of the app by its key, translated with its parameters. */
export type Translate = (
  key: string,
  params?: Record<string, unknown>,
) => string;

/** A value as shown and as said. */
export interface ValueText {
  readonly shown: string;
  readonly spoken: string;
}

/** Shown for a value that was not recorded. */
export const NO_VALUE = '–';

/** A number and its unit never part at the end of a line. */
const UNIT_SPACE = ' ';

/** A value that was not recorded: a dash, said "not recorded". */
export function noValue(t: Translate): ValueText {
  return { shown: NO_VALUE, spoken: t('VALUE_NOT_RECORDED') };
}

function same(text: string): ValueText {
  return { shown: text, spoken: text };
}

function recorded(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * "1 : 2,07" of `quantity` per gram of `dose`: two decimals below 1 : 10,
 * one from there, never grouped; said "1 zu 2,07". Only with both.
 */
export function ratioText(
  dose: number,
  quantity: number,
  language: string,
  t: Translate,
): ValueText | undefined {
  if (!recorded(dose) || !recorded(quantity)) {
    return undefined;
  }
  const ratio = quantity / dose;
  const decimals = ratio < 10 ? 2 : 1;
  const number = numberText(ratio, language, {
    min: decimals,
    max: decimals,
    grouping: false,
  });
  return {
    shown: `1${UNIT_SPACE}:${UNIT_SPACE}${number}`,
    spoken: t('VALUE_RATIO_SAID', { ratio: number }),
  };
}

/** "17,9 g", "1.000 g", "200 ml" in the stored unit; '' for none. */
export function amountText(
  value: number,
  unit: string,
  language: string,
): string {
  return recorded(value)
    ? `${numberText(value, language, { max: 2 })}${UNIT_SPACE}${unit}`
    : '';
}

/** "93 °C"; the app knows no other unit. '' for none. */
export function temperatureText(value: number, language: string): string {
  return amountText(value, '°C', language);
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** The sign between whole and decimals in `language`. */
function decimalSign(language: string): string {
  return numberText(1.5, language, { max: 1 }).charAt(1);
}

function wholeOf(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/**
 * A duration of `seconds` and `milliseconds`: "0:27", "3:44", "1:02:10",
 * with `msDigits` (0–3, from the settings) of the milliseconds; said
 * "3 Minuten 44 Sekunden". Undefined for none.
 */
export function durationText(
  seconds: number,
  milliseconds: number,
  msDigits: number,
  language: string,
  t: Translate,
): ValueText | undefined {
  const whole = wholeOf(seconds);
  const ms = msDigits > 0 ? Math.min(999, wholeOf(milliseconds)) : 0;
  if (whole === 0 && ms === 0) {
    return undefined;
  }
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  // Cut, not rounded, as the timer shows them.
  const digits = String(ms).padStart(3, '0').slice(0, msDigits);
  const fraction = digits ? decimalSign(language) + digits : '';
  const clock = hours > 0 ? `${hours}:${twoDigits(minutes)}` : `${minutes}`;
  const said = secs + Number(`0.${digits || 0}`);
  const parts: [string, number, string][] = [
    ['STATISTIC_QTY_HOURS', hours, String(hours)],
    ['STATISTIC_QTY_MINUTES', minutes, String(minutes)],
    ['STATISTIC_QTY_SECONDS', said, numberText(said, language, { max: 3 })],
  ];
  return {
    shown: `${clock}:${twoDigits(secs)}${fraction}`,
    spoken: parts
      .filter(([, count]) => count > 0)
      .map(([prefix, count, text]) =>
        t(pluralKey(prefix, count, language), { count: text }),
      )
      .join(' '),
  };
}

/**
 * A stored grind size in the scale of `mill`: "2,4", "24 Klicks", "2.4.7";
 * a size outside the scale, and old free text, as it is. Undefined for none.
 */
export function grindText(
  raw: unknown,
  mill: Pick<IMill, 'grind_scale'> | null | undefined,
  language: string,
  t: Translate,
): ValueText | undefined {
  const scale = grindScaleOf(mill);
  const value = parseGrind(raw, scale);
  if (value === undefined) {
    const text =
      typeof raw === 'string' || typeof raw === 'number'
        ? String(raw).trim()
        : '';
    return text ? same(text) : undefined;
  }
  const setting = formatGrind(value, scale, language);
  const heard = hearGrind(value, scale, language);
  return {
    shown:
      scale.kind === 'clicks'
        ? t('MILL_GRIND_CLICKS', { value: setting })
        : setting,
    spoken: t(heard.key, heard.params),
  };
}

/** "1.200 U/min", said in words. Undefined for none. */
export function millSpeedText(
  speed: number,
  language: string,
  t: Translate,
): ValueText | undefined {
  if (!recorded(speed)) {
    return undefined;
  }
  const number = numberText(speed, language, { max: 0 });
  return {
    shown: `${number}${UNIT_SPACE}${t('MILL_SPEED_UNIT')}`,
    spoken: `${number} ${t('MILL_SPEED_UNIT_SAY')}`,
  };
}

/**
 * A rating on the scale of the settings: "★ 4" on stars, else "8/10";
 * said "4 von 5". As stored, with up to two decimals, also off the steps of
 * the scale; above the scale without it. "Nicht bewertet" for none.
 */
export function ratingText(
  value: number,
  max: number,
  steps: number,
  language: string,
  t: Translate,
): ValueText {
  if (!recorded(value)) {
    return same(t('VALUE_NOT_RATED'));
  }
  const number = numberText(value, language, { max: 2 });
  if (value > max) {
    return same(number);
  }
  const scale = numberText(max, language, { max: 0 });
  return {
    shown: ratingAsStars(max, steps) ? `★ ${number}` : `${number}/${scale}`,
    spoken: t('VALUE_RATING_SAID', { rating: number, max: scale }),
  };
}

/**
 * The day of unix seconds `at`: "14. Dez.", with `weekday` "Mo., 14. Dez.",
 * the year only outside the year of `now`; said with the month and the
 * weekday written out. In the locale moment is set to.
 */
export function dayText(
  at: number,
  now: moment.Moment,
  t: Translate,
  weekday = false,
): ValueText {
  const day = moment.unix(at);
  const keys = weekday
    ? ['VALUE_DATE_WEEKDAY', 'VALUE_DATE_WEEKDAY_YEAR']
    : ['PREPARATION_LIST_DATE', 'PREPARATION_LIST_DATE_YEAR'];
  const format = t(keys[day.isSame(now, 'year') ? 0 : 1]);
  const said = spokenFormats({ date: format, withYear: format }).date;
  return {
    shown: day.format(format),
    spoken: day.format(said.replace(/\bddd\b/g, 'dddd')),
  };
}

/**
 * A cost with two decimals in the language of the app and the symbol of the
 * `currency` chosen in the settings ('EUR').
 */
export function costText(
  cost: number,
  language: string,
  currency: string,
): string {
  const symbol =
    (currencyToSymbolMap as Record<string, string | undefined>)[currency] ??
    currency;
  const number = numberText(cost, language, { min: 2, max: 2 });
  return `${number}${UNIT_SPACE}${symbol}`;
}

/**
 * What is left of a bag of `weight` grams: "927,4 g von 1.000 g", said
 * "Rest 927,4 von 1.000 Gramm"; an empty bag is empty. Undefined for a bag
 * without a weight.
 */
export function restText(
  grams: number,
  weight: number,
  language: string,
  t: Translate,
): ValueText | undefined {
  if (!recorded(weight)) {
    return undefined;
  }
  if (!(grams > 0)) {
    return same(t('BEAN_CARD_REMAINING_EMPTY'));
  }
  const params = {
    rest: numberText(grams, language, { max: 1 }),
    weight: numberText(weight, language, { max: 1 }),
  };
  return {
    shown: t('VALUE_REST', params),
    spoken: t('VALUE_REST_SAID', params),
  };
}
