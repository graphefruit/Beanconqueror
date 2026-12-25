import {
  inMilliseconds,
  type ClockTime,
} from '../../brew-session/rules/timer-status';
import { storedNumber } from '../../classes/storedFields';
import type { IGrindScale } from '../../interfaces/mill/iMill';
import { typedClock, type TypedClock } from '../core/clock-text';
import {
  decimalSign,
  typedDecimal,
  typedNumberText,
} from '../core/number-text';
import { roundedNumber } from '../core/rounded-number';
import { asText } from '../core/stored-entry-fields';
import { durationShown } from '../core/value-text';
import { formatGrind, parseGrind, shownGrind } from '../mills/grind-scale';
import {
  EMPTY_VALUES,
  type DraftValues,
  type FieldContent,
} from './brew-draft';
import { valueKeys } from './brew-draft-rules';
import type { ShownValues } from './brew-entry-rules';
import {
  BREW_FIELDS,
  type BrewFieldKey,
  type FieldOfKind,
} from './brew-fields';

/**
 * How the fields of a brew write what it holds and read what is typed, as pure functions.
 * An older version or an import can have stored a number as a text, a text as a number or
 * nothing at all, so each value is read as what it stands for.
 */

type TypedKind =
  'grind' | 'number' | 'amount' | 'text' | 'note' | 'time' | 'clock' | 'stars';

/** The fields that somebody types into; what is chosen in a sheet is none of them. */
export type TypedField = FieldOfKind<TypedKind>;

/** How the app writes for its user; what is typed is read in the same way. */
export interface FieldWriting {
  readonly language: string;
  /** Of the milliseconds behind a time, see `msDigitsOf()`. */
  readonly msDigits: number;
  /** Of the grinder of the brew: a typed grind size is for that, whatever stood there. */
  readonly grindScale: IGrindScale;
  /** The grind size is typed on the keyboard for numbers. */
  readonly grindAsNumber: boolean;
}

/** How the fields of a kind are written and read; `decimals` are those of the field. */
interface Notation {
  /** The text for what a brew has stored under the keys of a field. */
  readonly write: (
    stored: readonly unknown[],
    writing: FieldWriting,
    decimals?: number,
  ) => string;
  /** What it is to store under them; undefined for a text that says nothing to the field. */
  readonly read: (
    text: string,
    writing: FieldWriting,
    decimals?: number,
  ) => readonly (string | number)[] | undefined;
}

/** The number that a text starts with; undefined for none, and for one below `least`. */
function readNumber(
  text: string,
  language: string,
  decimals: number,
  least = 0,
): readonly number[] | undefined {
  const number = typedDecimal(text, language);
  return number >= least ? [roundedNumber(number, decimals)] : undefined;
}

const NUMBER: Notation = {
  write: ([stored], { language }, decimals) =>
    typedNumberText(roundedNumber(storedNumber(stored), decimals), language),
  read: (text, { language }, decimals) => readNumber(text, language, decimals),
};

/** Below 0 lies the rating that somebody has left out on purpose: no number to show. */
const RATING: Notation = {
  write: ([stored], writing, decimals) =>
    storedNumber(stored) > 0 ? NUMBER.write([stored], writing, decimals) : '',
  read: (text, { language }, decimals) =>
    readNumber(text, language, decimals, -1),
};

/** Digits alone fill up from the seconds, two for each part: "245" is 2:45. */
function secondsOfDigits(digits: string): number {
  const [hours, minutes, seconds] = [
    digits.slice(0, -4),
    digits.slice(-4, -2),
    digits.slice(-2),
  ].map(Number);
  return (hours * 60 + minutes) * 60 + seconds;
}

/** Seconds and milliseconds, these cut as they are shown, so none are kept unseen. */
function readTime(
  text: string,
  msDigits: number,
): readonly number[] | undefined {
  const [, clock = '', fraction = ''] =
    /^([\d:]*)(?:[.,](\d*))?$/.exec(text.replace(/\s/g, '')) ?? [];
  const parts = clock.split(':');
  if (!/\d/.test(clock + fraction) || parts.length > 3) {
    return undefined;
  }
  const seconds =
    parts.length === 1
      ? secondsOfDigits(clock)
      : parts.reduce((sum, part) => sum * 60 + Number(part), 0);
  return [seconds, Number(fraction.slice(0, msDigits).padEnd(3, '0'))];
}

/** An older version could store the milliseconds as a part of the seconds. */
function timeOf(stored: readonly unknown[]): ClockTime {
  const [seconds, milliseconds] = stored.map(storedNumber);
  const all = Math.round(inMilliseconds({ seconds, milliseconds }));
  return { seconds: Math.floor(all / 1000), milliseconds: all % 1000 };
}

/** A card shows no time of 0, a field in which somebody has entered one does. */
function noTimeText({ language, msDigits }: FieldWriting): string {
  return msDigits > 0
    ? `0:00${decimalSign(language)}${'0'.repeat(msDigits)}`
    : '0:00';
}

const TIME: Notation = {
  write: (stored, writing) => {
    const { seconds, milliseconds } = timeOf(stored);
    const { language, msDigits } = writing;
    return (
      durationShown(seconds, milliseconds, msDigits, language) ??
      noTimeText(writing)
    );
  },
  read: (text, { msDigits }) => readTime(text, msDigits),
};

const TEXT: Notation = {
  write: ([stored]) => asText(stored),
  read: (text) => (text.trim() === '' ? undefined : [text]),
};

const PLAIN_NUMBER = /^\d+(?:[.,]\d+)?$/;

/**
 * A setting of the scale has the form of that, anything else stays as it was typed. The
 * keyboard for numbers has only the decimal sign of the phone, whatever the language, so
 * what comes from it never groups and is stored with a point.
 */
const GRIND: Notation = {
  write: ([stored], { language, grindScale, grindAsNumber }) => {
    const grind = asText(stored).trim();
    const isSetting = parseGrind(grind, grindScale) !== undefined;
    return !isSetting && grindAsNumber && PLAIN_NUMBER.test(grind)
      ? typedNumberText(storedNumber(grind), language)
      : shownGrind(grind, grindScale, language);
  },
  read: (text, writing) => {
    const { grindScale, grindAsNumber } = writing;
    const grind = text.trim();
    const setting = parseGrind(grind, grindScale);
    if (setting !== undefined) {
      return [formatGrind(setting, grindScale)];
    }
    return grindAsNumber && PLAIN_NUMBER.test(grind)
      ? [String(storedNumber(grind))]
      : TEXT.read(grind, writing);
  },
};

const NOTATIONS: Readonly<Record<TypedKind, Notation>> = {
  grind: GRIND,
  number: NUMBER,
  amount: NUMBER,
  text: TEXT,
  note: TEXT,
  time: TIME,
  clock: TIME,
  stars: RATING,
};

export function isTypedField(key: BrewFieldKey): key is TypedField {
  return BREW_FIELDS[key].kind in NOTATIONS;
}

function notationOf(field: TypedField): Notation {
  return NOTATIONS[BREW_FIELDS[field].kind as TypedKind];
}

/** What a phone brings up to type into a field. */
export type FieldKeyboard = 'decimal' | 'numeric' | 'text';

/** The app sets the colons of a time, so only its milliseconds need more than digits. */
export function fieldKeyboard(
  field: TypedField,
  { msDigits, grindAsNumber }: Pick<FieldWriting, 'msDigits' | 'grindAsNumber'>,
): FieldKeyboard {
  switch (BREW_FIELDS[field].kind as TypedKind) {
    case 'time':
    case 'clock':
      return msDigits > 0 ? 'decimal' : 'numeric';
    case 'grind':
      return grindAsNumber ? 'decimal' : 'text';
    case 'text':
    case 'note':
      return 'text';
    default:
      return 'decimal';
  }
}

/** What a brew has stored of a field, under each of its keys. */
function storedIn(
  field: TypedField,
  values: Readonly<DraftValues>,
): readonly unknown[] {
  return valueKeys(field).map((key) => values[key]);
}

export function timeIn(
  field: FieldOfKind<'time' | 'clock'>,
  values: Readonly<DraftValues>,
): ClockTime {
  return timeOf(storedIn(field, values));
}

/**
 * Whether a number or a time is none. A brew stores a 0 for nothing, too, so it only counts
 * as long as one knows who has entered or measured it.
 */
function isNothing(field: TypedField, { values, from }: ShownValues): boolean {
  const isUnsaid = from[field] === 'empty' || from[field] === 'prefilled';
  return (
    isUnsaid &&
    typeof EMPTY_VALUES[valueKeys(field)[0]] === 'number' &&
    storedIn(field, values).every((stored) => storedNumber(stored) === 0)
  );
}

/** What stands in a field, '' for nothing. */
export function fieldText(
  field: TypedField,
  shown: ShownValues,
  writing: FieldWriting,
): string {
  const { decimals } = BREW_FIELDS[field];
  const stored = storedIn(field, shown.values);
  return isNothing(field, shown)
    ? ''
    : notationOf(field).write(stored, writing, decimals);
}

/**
 * The number that stands in a field, undefined for nothing and where it holds none. A
 * rating of -1 was left out on purpose, and one of 0 says that nobody was asked.
 */
export function fieldNumber(
  field: TypedField,
  shown: ShownValues,
): number | undefined {
  const { kind, decimals } = BREW_FIELDS[field];
  const number = roundedNumber(
    storedNumber(storedIn(field, shown.values)[0]),
    decimals,
  );
  if (kind === 'stars') {
    return number === 0 ? undefined : number;
  }
  return (kind === 'number' || kind === 'amount') && !isNothing(field, shown)
    ? number
    : undefined;
}

/** What was typed into a field, as a brew stores it; 'emptied' where that is nothing. */
export function readField(
  field: TypedField,
  text: string,
  writing: FieldWriting,
): FieldContent {
  const { decimals } = BREW_FIELDS[field];
  const read = notationOf(field).read(text, writing, decimals);
  return read === undefined
    ? 'emptied'
    : Object.fromEntries(valueKeys(field).map((key, at) => [key, read[at]]));
}

/** More than a hundred hours no brew takes. */
const DIGITS_OF_A_TIME = 6;

/**
 * A time as its field holds it while it is typed: the app sets the colons, and what stands
 * behind a comma or a point stays as it is.
 */
export function typedTime(typed: string, autoColon: boolean): TypedClock {
  const [clock] = /^[^.,]*/.exec(typed);
  const next = typedClock(clock, autoColon, DIGITS_OF_A_TIME);
  return { ...next, text: next.text + typed.slice(clock.length) };
}
