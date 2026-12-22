import moment from 'moment';

import { AppText } from '../../interfaces/i18n/appText';
import { IMill } from '../../interfaces/mill/iMill';
import {
  grindScaleOf,
  hearGrind,
  parseGrind,
  shownGrind,
} from '../mills/grind-scale';
import {
  DateFormats,
  formatOfYear,
  spokenFormats,
} from '../preparations/preparation-card-rules';
import { ratingDisplay } from '../settings/settings-view-rules';
import { currencySymbol } from './currency';
import { storedSeconds } from './local-day';
import { decimalSign, languageTag, numberText } from './number-text';
import { pluralKey } from './plural-key';

/**
 * The values of brews and beans as their cards and details write them, and
 * as a screen reader says them: one format per kind of value, the decimal
 * sign and grouping of the app language.
 */

/** A number as shown and its unit ('' for none), which a card sets smaller. */
export interface ValueFigure {
  readonly number: string;
  readonly unit: string;
}

/** A value as shown and as said; `figure` where it is a number. */
export interface ValueText {
  readonly shown: string;
  readonly spoken: string;
  readonly figure?: ValueFigure;
}

/** Shown for a value that was not recorded. */
export const NO_VALUE = '–';

/**
 * A value the entry lacks, kept at its fixed place: "–", said as not
 * recorded (`notRecorded`). A value with a text stays as it is.
 */
export function heldEmpty<
  T extends { readonly shown: string; readonly spoken?: string },
>(value: T, notRecorded: string): T {
  return value.shown === ''
    ? { ...value, shown: NO_VALUE, figure: undefined, spoken: notRecorded }
    : value;
}

/**
 * The note of a brew or bean as a cell over the full width: in two lines on
 * the closed card of detailed (`clamped`), opened all of it; none for ''.
 */
export function noteCells(
  note: string,
  label: string,
  clamped: boolean,
): {
  key: string;
  label: string;
  shown: string;
  wide: boolean;
  clamp: boolean;
}[] {
  return note
    ? [{ key: 'note', label, shown: note, wide: true, clamp: clamped }]
    : [];
}

/** A number and its unit never part at the end of a line. */
const UNIT_SPACE = ' ';

/** A text said as it is shown; undefined for none. */
export function asShown(text: string): ValueText | undefined {
  return text ? { shown: text, spoken: text } : undefined;
}

/** A number with its unit, shown and said alike. */
export function figureText(number: string, unit = ''): ValueText {
  const shown = unit ? `${number}${UNIT_SPACE}${unit}` : number;
  return { shown, spoken: shown, figure: { number, unit } };
}

/**
 * A translated count ("12 Tage", "12日") as a figure: the number as
 * written in it, the rest as its unit; a plain text where the translation
 * does not start with the number.
 */
export function countFigure(
  text: string,
  number: string,
): ValueText | undefined {
  if (!text) {
    return undefined;
  }
  return text.startsWith(number)
    ? {
        ...asShown(text),
        figure: { number, unit: text.slice(number.length).trim() },
      }
    : asShown(text);
}

/** `value` as a figure, the same in shown and said. */
function withFigure(value: ValueText): ValueText {
  return { ...value, figure: { number: value.shown, unit: '' } };
}

function recorded(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * The grams of `quantity` per gram of `dose`: two decimals below 1 : 10, one
 * from there, never grouped; undefined without both.
 */
function ratioNumber(
  dose: number,
  quantity: number,
  language: string,
): string | undefined {
  if (!recorded(dose) || !recorded(quantity)) {
    return undefined;
  }
  // Rounded first, so 9,996 is "10,0" and not "10,00".
  const ratio = Math.round((quantity / dose) * 100) / 100;
  const decimals = ratio < 10 ? 2 : 1;
  return numberText(ratio, language, {
    min: decimals,
    max: decimals,
    grouping: false,
  });
}

/** "1 : 2,07", where nothing is said; undefined without dose or quantity. */
export function ratioShown(
  dose: number,
  quantity: number,
  language: string,
): string | undefined {
  const number = ratioNumber(dose, quantity, language);
  return number && `1${UNIT_SPACE}:${UNIT_SPACE}${number}`;
}

/** "1 : 2,07", said "1 zu 2,07"; undefined without dose or quantity. */
export function ratioText(
  dose: number,
  quantity: number,
  language: string,
  t: AppText,
): ValueText | undefined {
  const number = ratioNumber(dose, quantity, language);
  return number
    ? withFigure({
        shown: ratioShown(dose, quantity, language),
        spoken: t('VALUE_RATIO_SAID', { ratio: number }),
      })
    : undefined;
}

/** "17,9 g", "1.000 g", "200 ml" in the stored unit, at most `decimals`; undefined for none. */
export function amountValue(
  value: number,
  unit: string,
  language: string,
  decimals = 2,
): ValueText | undefined {
  return recorded(value)
    ? figureText(numberText(value, language, { max: decimals }), unit)
    : undefined;
}

/** As `amountValue`, its text; '' for none. */
export function amountText(
  value: number,
  unit: string,
  language: string,
  decimals = 2,
): string {
  return amountValue(value, unit, language, decimals)?.shown ?? '';
}

/** "93 °C"; the app knows no other unit. Undefined for none. */
export function temperatureValue(
  value: number,
  language: string,
): ValueText | undefined {
  return amountValue(value, '°C', language);
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

function wholeOf(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** A duration in its parts, the milliseconds cut to `msDigits`. */
function durationParts(
  seconds: number,
  milliseconds: number,
  msDigits: number,
) {
  const whole = wholeOf(seconds);
  const ms = msDigits > 0 ? Math.min(999, wholeOf(milliseconds)) : 0;
  // Cut, not rounded, as the timer shows them.
  const digits = String(ms).padStart(3, '0').slice(0, msDigits);
  return {
    none: whole === 0 && ms === 0,
    hours: Math.floor(whole / 3600),
    minutes: Math.floor((whole % 3600) / 60),
    secs: whole % 60,
    digits,
  };
}

/**
 * A duration of `seconds` and `milliseconds`: "0:27", "3:44", "1:02:10",
 * with `msDigits` (0–3, from the settings) of the milliseconds; undefined
 * for none.
 */
export function durationShown(
  seconds: number,
  milliseconds: number,
  msDigits: number,
  language: string,
): string | undefined {
  const { none, hours, minutes, secs, digits } = durationParts(
    seconds,
    milliseconds,
    msDigits,
  );
  if (none) {
    return undefined;
  }
  const clock = hours > 0 ? `${hours}:${twoDigits(minutes)}` : `${minutes}`;
  const fraction = digits ? decimalSign(language) + digits : '';
  return `${clock}:${twoDigits(secs)}${fraction}`;
}

/** The times a coffee brew time is worked out from. */
export interface CoffeeBrewTimes {
  readonly brew_time: number;
  readonly brew_time_milliseconds: number;
  readonly coffee_first_drip_time: number;
  readonly coffee_first_drip_time_milliseconds: number;
}

/**
 * The brew time after the first drip, as `durationShown`; with a minus when
 * the first drip came after the end of the brew. Undefined for none.
 */
export function coffeeBrewTimeShown(
  brew: CoffeeBrewTimes,
  msDigits: number,
  language: string,
): string | undefined {
  const ms = (seconds: number, milliseconds: number) =>
    wholeOf(seconds) * 1000 + wholeOf(milliseconds);
  const after =
    ms(brew.brew_time, brew.brew_time_milliseconds) -
    ms(brew.coffee_first_drip_time, brew.coffee_first_drip_time_milliseconds);
  const shown = durationShown(
    Math.floor(Math.abs(after) / 1000),
    Math.abs(after) % 1000,
    msDigits,
    language,
  );
  return shown && after < 0 ? `-${shown}` : shown;
}

/** A duration as `durationShown`, said "3 Minuten 44 Sekunden". */
export function durationText(
  seconds: number,
  milliseconds: number,
  msDigits: number,
  language: string,
  t: AppText,
): ValueText | undefined {
  const shown = durationShown(seconds, milliseconds, msDigits, language);
  if (shown === undefined) {
    return undefined;
  }
  const { hours, minutes, secs, digits } = durationParts(
    seconds,
    milliseconds,
    msDigits,
  );
  const said = secs + Number(`0.${digits || 0}`);
  const parts: [string, number, string][] = [
    ['STATISTIC_QTY_HOURS', hours, String(hours)],
    ['STATISTIC_QTY_MINUTES', minutes, String(minutes)],
    ['STATISTIC_QTY_SECONDS', said, numberText(said, language, { max: 3 })],
  ];
  return withFigure({
    shown,
    spoken: parts
      .filter(([, count]) => count > 0)
      .map(([prefix, count, text]) =>
        t(pluralKey(prefix, count, language), { count: text }),
      )
      .join(' '),
  });
}

/**
 * A stored grind size in the scale of `mill`: "2,4", "24 Klicks", "2.4.7";
 * a size outside the scale, and old free text, as it is. Undefined for none.
 */
export function grindText(
  raw: unknown,
  mill: Pick<IMill, 'grind_scale'> | null | undefined,
  language: string,
  t: AppText,
): ValueText | undefined {
  const scale = grindScaleOf(mill);
  const shown = shownGrind(raw, scale, language);
  const value = parseGrind(raw, scale);
  if (value === undefined) {
    return asShown(shown);
  }
  const heard = hearGrind(value, scale, language);
  return withFigure({
    shown:
      scale.kind === 'clicks'
        ? t('MILL_GRIND_CLICKS', { value: shown })
        : shown,
    spoken: t(heard.key, heard.params),
  });
}

/** "1.200 U/min", said in words. Undefined for none. */
export function millSpeedText(
  speed: number,
  language: string,
  t: AppText,
): ValueText | undefined {
  if (!recorded(speed)) {
    return undefined;
  }
  const number = numberText(speed, language, { max: 0 });
  const unit = t('MILL_SPEED_UNIT');
  return {
    shown: `${number}${UNIT_SPACE}${unit}`,
    spoken: `${number} ${t('MILL_SPEED_UNIT_SAY')}`,
    figure: { number, unit },
  };
}

/**
 * A rating as `ratingDisplay` shows it, "★ 4" on stars, else "8/10"; said
 * with the same digits, "4 von 5". "Nicht bewertet" for none.
 */
export function ratingText(
  value: number,
  max: number,
  steps: number,
  language: string,
  t: AppText,
): ValueText | undefined {
  const rating = ratingDisplay(value, max, steps, language);
  if (rating.empty) {
    return asShown(t('VALUE_NOT_RATED'));
  }
  if (rating.over) {
    return withFigure({ shown: rating.text, spoken: rating.text });
  }
  return withFigure({
    shown: rating.stars ? `★ ${rating.text}` : rating.text,
    spoken: t('VALUE_RATING_SAID', {
      rating: rating.number,
      max: numberText(max, language, { max: 0 }),
    }),
  });
}

/**
 * The day of unix seconds `at` in `formats`, the year only outside the year
 * of `now`; said with the month written out. In the locale moment is set to.
 */
export function dayText(
  at: number,
  formats: DateFormats,
  now: moment.Moment,
): ValueText {
  const day = moment.unix(at);
  return {
    shown: day.format(formatOfYear(at, formats, now)),
    spoken: day.format(formatOfYear(at, spokenFormats(formats), now)),
  };
}

/**
 * A cost with two decimals in the language of the app and the symbol of the
 * `currency` chosen in the settings ('EUR').
 */
export function costValue(
  cost: number,
  language: string,
  currency: string,
): ValueText {
  return figureText(
    numberText(cost, language, { min: 2, max: 2 }),
    currencySymbol(currency),
  );
}

/** As `costValue`, its text. */
export function costText(
  cost: number,
  language: string,
  currency: string,
): string {
  return costValue(cost, language, currency).shown;
}

/**
 * What is left of a bag of `weight` grams: "927,4 g von 1.000 g", said
 * after its label "927,4 von 1.000 Gramm"; an empty bag is empty. Undefined
 * for a bag without a weight.
 */
export function restText(
  grams: number,
  weight: number,
  language: string,
  t: AppText,
): ValueText | undefined {
  if (!recorded(weight)) {
    return undefined;
  }
  if (!(grams > 0)) {
    return asShown(t('VALUE_REST_EMPTY'));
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

/** "November 2026": the month of `at` (seconds) in the locale moment is set to. */
export function monthText(at: number): string {
  return moment.unix(at).format('MMMM YYYY');
}

const timeFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * The time of day of `at` (seconds) with 24 hours in every language, "08:14",
 * as the app has always written it; only the digits follow the language. ''
 * for imported data without a time, which `Intl` would throw on.
 */
export function timeText(at: number | undefined, language: string): string {
  const seconds = storedSeconds(at);
  if (seconds === undefined) {
    return '';
  }
  let format = timeFormats.get(language);
  if (!format) {
    format = new Intl.DateTimeFormat(languageTag(language), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    timeFormats.set(language, format);
  }
  return format.format(seconds * 1000);
}

/** What a roast lost: "16,67 % (200 g)", the grams with at most one decimal. */
export function weightLossText(
  loss: { readonly percent: number; readonly grams: number },
  language: string,
): ValueText {
  const percent = numberText(loss.percent, language, { max: 2 });
  const shown = `${percent}\u00a0% (${amountText(loss.grams, 'g', language, 1) || `0\u00a0g`})`;
  return { shown, spoken: shown };
}

/**
 * A day in the date format of the settings: a stored day (read as the card
 * reads it, so a day of an older version shows too) or unix seconds;
 * undefined without a day that can be read.
 */
export function settingsDay(
  at: string | number | null | undefined,
  dateFormat: string,
): string | undefined {
  if (at === null || at === undefined || at === '') {
    return undefined;
  }
  const day = typeof at === 'number' ? moment.unix(at) : moment(at);
  return day.isValid() ? day.format(dateFormat) : undefined;
}
