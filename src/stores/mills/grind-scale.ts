import { IGrindScale } from '../../interfaces/mill/iMill';
import { numberText, stepDecimals } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { TranslatedText } from '../delete-rules';

/**
 * The grind scale of a grinder as pure functions. A setting is a number in
 * the scale: the setting itself for number, clicks and micron, the count of
 * ticks from 0.0.0 for turns. Smaller is always finer. A brew keeps its grind
 * size as the text it was saved with; it is only read, never rewritten.
 */

/** Free text, what every grinder without a scale has. */
export const TEXT_SCALE: IGrindScale = { kind: 'text' };

interface Turns {
  readonly turns: number;
  readonly numbers: number;
  readonly ticks: number;
}

const DEFAULT_TURNS: Turns = { turns: 3, numbers: 10, ticks: 10 };

/** A whole or decimal number, with a point or a comma, nothing else. */
export const NUMBER_TEXT = /^\d+(?:[.,]\d+)?$/;
/** Two or three whole numbers with points or commas between: "2.4" or "2.4.7". */
const TURNS_TEXT = /^(\d+)[.,](\d+)(?:[.,](\d+))?$/;
const UNIT_SUFFIX: Partial<Record<IGrindScale['kind'], RegExp>> = {
  clicks: /\s*(?:clicks?|klicks?)$/i,
  micron: /\s*(?:µm|μm|um)$/i,
};

function positive(value: unknown, missing: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : missing;
}

function finite(value: unknown, missing: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : missing;
}

/**
 * The scale of a grinder, with every missing or damaged part filled in. A
 * grinder without a scale, or with one that is no object or of no known
 * kind (a newer app, a broken sync), reads its settings as free text.
 */
export function grindScaleOf(
  mill: { readonly grind_scale?: unknown } | null | undefined,
): IGrindScale {
  const scale = mill?.grind_scale as Partial<IGrindScale> | null | undefined;
  if (!scale || typeof scale !== 'object') {
    return TEXT_SCALE;
  }
  switch (scale.kind) {
    case 'number':
    case 'micron': {
      const min = finite(scale.min, 0);
      return {
        kind: scale.kind,
        step: positive(scale.step, 1),
        min,
        max: Math.max(min, finite(scale.max, min)),
      };
    }
    case 'clicks': {
      const min = Math.round(finite(scale.min, 0));
      return {
        kind: 'clicks',
        step: 1,
        min,
        max: Math.max(min, Math.round(finite(scale.max, min))),
        rc: scale.rc === true,
      };
    }
    case 'turns':
      return { kind: 'turns', ...turnsOf(scale) };
    default:
      return TEXT_SCALE;
  }
}

function turnsOf(scale: Partial<IGrindScale>): Turns {
  return {
    turns: Math.round(positive(scale.turns, DEFAULT_TURNS.turns)),
    numbers: Math.round(positive(scale.numbers, DEFAULT_TURNS.numbers)),
    ticks: Math.round(positive(scale.ticks, DEFAULT_TURNS.ticks)),
  };
}

/** The finest and the coarsest setting of a scale with settings. */
function bounds(scale: IGrindScale): { min: number; max: number } {
  if (scale.kind === 'turns') {
    const { turns, numbers, ticks } = turnsOf(scale);
    return { min: 0, max: turns * numbers * ticks - 1 };
  }
  return { min: scale.min ?? 0, max: scale.max ?? 0 };
}

function stepOf(scale: IGrindScale): number {
  return scale.kind === 'number' || scale.kind === 'micron'
    ? (scale.step ?? 1)
    : 1;
}

/** Whether `value` lies on a step of the scale, against rounding errors. */
function onStep(value: number, scale: IGrindScale): boolean {
  const steps = (value - bounds(scale).min) / stepOf(scale);
  return Math.abs(steps - Math.round(steps)) < 1e-6;
}

function inScale(value: number, scale: IGrindScale): boolean {
  const { min, max } = bounds(scale);
  return value >= min - 1e-9 && value <= max + 1e-9 && onStep(value, scale);
}

/**
 * A stored grind size read in `scale`: the setting, or undefined when it does
 * not fit the scale. Takes whatever a brew carries (text, a number of an old
 * version or the Excel import, null, undefined) and never throws. Free text
 * fits no scale.
 */
export function parseGrind(
  raw: unknown,
  scale: IGrindScale,
): number | undefined {
  if (scale.kind === 'text') {
    return undefined;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 && scale.kind !== 'turns'
      ? fitting(raw, scale)
      : undefined;
  }
  if (typeof raw !== 'string') {
    return undefined;
  }
  const unit = UNIT_SUFFIX[scale.kind];
  const text = unit ? raw.trim().replace(unit, '') : raw.trim();
  if (scale.kind === 'turns') {
    return parseTurns(text, turnsOf(scale));
  }
  return NUMBER_TEXT.test(text)
    ? fitting(Number(text.replace(',', '.')), scale)
    : undefined;
}

function fitting(value: number, scale: IGrindScale): number | undefined {
  return inScale(value, scale) ? value : undefined;
}

function parseTurns(text: string, scale: Turns): number | undefined {
  const parts = TURNS_TEXT.exec(text);
  if (!parts) {
    return undefined;
  }
  const [turn, number, tick] = [parts[1], parts[2], parts[3] ?? '0'].map(
    Number,
  );
  if (turn >= scale.turns || number >= scale.numbers || tick >= scale.ticks) {
    return undefined;
  }
  return (turn * scale.numbers + number) * scale.ticks + tick;
}

function turnParts(value: number, scale: IGrindScale) {
  const { numbers, ticks } = turnsOf(scale);
  const tick = value % ticks;
  const rest = (value - tick) / ticks;
  return { turn: Math.floor(rest / numbers), number: rest % numbers, tick };
}

/** A grind size read by itself, whatever the grinder it was written for. */
export interface WrittenGrind {
  /** The number as it stands there: "14,5", "2.4.7". */
  readonly number: string;
  /** The unit behind it with its space, " clicks"; '' for none. */
  readonly unit: string;
}

/**
 * The number of a grind size and its unit, read without a scale; undefined for
 * words ("a bit below 4").
 */
export function writtenGrind(text: string): WrittenGrind | undefined {
  const written = text.trim();
  const unit =
    Object.values(UNIT_SUFFIX)
      .map((suffix) => suffix.exec(written)?.[0])
      .find((found) => found !== undefined) ?? '';
  const number = written.slice(0, written.length - unit.length);
  return NUMBER_TEXT.test(number) || TURNS_TEXT.test(number)
    ? { number, unit }
    : undefined;
}

/** A grind size in one way of writing, to compare two of them without a scale. */
function plainGrind(text: string): string {
  const number = writtenGrind(text)?.number;
  if (number === undefined) {
    return text.trim();
  }
  const pointed = number.replace(/,/g, '.');
  return NUMBER_TEXT.test(number) ? String(Number(pointed)) : pointed;
}

/**
 * Whether two grind sizes are the same setting, however they are written: "14,5"
 * and "14.5", "24 clicks" and "24". Where neither fits the scale, their numbers
 * count, else their words.
 */
export function sameGrind(
  one: string,
  other: string,
  scale: IGrindScale = TEXT_SCALE,
): boolean {
  if (one === other) {
    return true;
  }
  const setting = parseGrind(one, scale);
  const otherSetting = parseGrind(other, scale);
  return setting === undefined && otherSetting === undefined
    ? plainGrind(one) === plainGrind(other)
    : setting === otherSetting;
}

/** Enough decimals for the step, without trailing zeros or grouping. */
function decimalText(value: number, scale: IGrindScale, language: string) {
  return numberText(value, language, {
    max: stepDecimals(stepOf(scale)),
    grouping: false,
  });
}

/**
 * A setting as text: "24", "12.5", "2.4.7". In English, the form in which
 * the setting is stored at a brew; the language of the app is for showing it.
 */
export function formatGrind(
  value: number,
  scale: IGrindScale,
  language = 'en',
): string {
  if (scale.kind === 'turns') {
    const { turn, number, tick } = turnParts(value, scale);
    return `${turn}.${number}.${tick}`;
  }
  return decimalText(value, scale, language);
}

/**
 * A stored grind size as shown in `language`: a setting of `scale` in its
 * form, an old text as it is; '' for none.
 */
export function shownGrind(
  raw: unknown,
  scale: IGrindScale,
  language: string,
): string {
  const value = parseGrind(raw, scale);
  if (value !== undefined) {
    return formatGrind(value, scale, language);
  }
  return typeof raw === 'string' || typeof raw === 'number'
    ? String(raw).trim()
    : '';
}

/**
 * The ends of a range of settings as shown: "14" and "22", or only "14"
 * when both ends show the same setting.
 */
export function grindRangeEnds(
  min: number,
  max: number,
  scale: IGrindScale,
  language = 'en',
): readonly string[] {
  const from = formatGrind(min, scale, language);
  const to = formatGrind(max, scale, language);
  return from === to ? [from] : [from, to];
}

/** The nearest setting of the scale. */
export function clampGrind(value: number, scale: IGrindScale): number {
  const { min, max } = bounds(scale);
  const step = stepOf(scale);
  const onGrid = min + Math.round((value - min) / step) * step;
  return Number(Math.min(max, Math.max(min, onGrid)).toFixed(6));
}

/**
 * What a screen reader says for a setting, e.g. "24 clicks", with the
 * numbers in `language`, the language of the device (`spokenLanguage`).
 */
export function hearGrind(
  value: number,
  scale: IGrindScale,
  language = 'en',
): TranslatedText {
  switch (scale.kind) {
    case 'clicks':
      return { key: 'MILL_GRIND_SAY_CLICKS', params: { value } };
    case 'micron':
      return {
        key: 'MILL_GRIND_SAY_MICRON',
        params: { value: decimalText(value, scale, language) },
      };
    case 'turns':
      return { key: 'MILL_GRIND_SAY_TURNS', params: turnParts(value, scale) };
    default:
      return {
        key: 'MILL_GRIND_SAY_NUMBER',
        params: { value: decimalText(value, scale, language) },
      };
  }
}

/**
 * A setting explained in the way of its scale, the example below the scale
 * of the grinder form: "“2.4.7” = 2 turns, number 4, mark 7",
 * "“24 clicks”, counted from finest". Undefined for free text.
 */
export function grindExample(
  value: number,
  scale: IGrindScale,
  language = 'en',
): TranslatedText | undefined {
  switch (scale.kind) {
    case 'text':
      return undefined;
    case 'turns': {
      const parts = turnParts(value, scale);
      return {
        key: pluralKey('MILL_SCALE_EXAMPLE_TURNS', parts.turn, language),
        params: { value: formatGrind(value, scale), ...parts },
      };
    }
    case 'clicks':
      return {
        key: scale.rc
          ? 'MILL_SCALE_EXAMPLE_RED_CLIX'
          : 'MILL_SCALE_EXAMPLE_CLICKS',
        params: { value: decimalText(value, scale, language) },
      };
    default:
      return {
        key:
          scale.kind === 'micron'
            ? 'MILL_SCALE_EXAMPLE_MICRON'
            : 'MILL_SCALE_EXAMPLE_NUMBER',
        params: { value: decimalText(value, scale, language) },
      };
  }
}

/** The number of steps from the finest to the coarsest setting; 0 for free text. */
export function grindSteps(scale: IGrindScale): number {
  if (scale.kind === 'text') {
    return 0;
  }
  const { min, max } = bounds(scale);
  return Math.round((max - min) / stepOf(scale));
}

/** The step of a setting, counted from the finest. */
export function grindIndex(value: number, scale: IGrindScale): number {
  return Math.round(
    (clampGrind(value, scale) - bounds(scale).min) / stepOf(scale),
  );
}

/** The setting at step `index`, within the scale. */
export function grindAt(index: number, scale: IGrindScale): number {
  return clampGrind(bounds(scale).min + index * stepOf(scale), scale);
}
