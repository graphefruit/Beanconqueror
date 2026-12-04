import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { SettingsPatch } from './settings-rules';

/**
 * How the settings show several stored fields as one control, and back. A
 * control reads and writes only through these functions; every stored field
 * stays as it is, so nothing is rewritten and an older app version reads the
 * same values.
 */

type SettingsView = DeepReadonly<ISettings>;

// ── Rating scale ────────────────────────────────────────────────────────────

export type RatingKind = 'brew' | 'bean';

export type RatingScale =
  'stars5' | 'stars5Half' | 'points10' | 'points100' | 'custom';

export interface RatingBounds {
  readonly max: number;
  readonly step: number;
}

/** The scales to choose from; any other pair of maximum and step is custom. */
export const RATING_SCALES: Readonly<
  Record<Exclude<RatingScale, 'custom'>, RatingBounds>
> = {
  stars5: { max: 5, step: 1 },
  stars5Half: { max: 5, step: 0.5 },
  points10: { max: 10, step: 1 },
  points100: { max: 100, step: 1 },
};

/** The steps a custom scale can have, as before. */
export const RATING_STEPS: readonly number[] = [1, 0.75, 0.5, 0.25, 0.1];

/** Bounds of the maximum of a custom scale, as before. */
export const RATING_MAX_BOUNDS = { min: 5, max: 100, step: 1 } as const;

const RATING_FIELDS: Readonly<
  Record<RatingKind, readonly ['brew_rating' | 'bean_rating', string]>
> = {
  brew: ['brew_rating', 'brew_rating_steps'],
  bean: ['bean_rating', 'bean_rating_steps'],
};

export function ratingBounds(
  settings: SettingsView,
  kind: RatingKind,
): RatingBounds {
  return kind === 'brew'
    ? { max: settings.brew_rating, step: settings.brew_rating_steps }
    : { max: settings.bean_rating, step: settings.bean_rating_steps };
}

/** The scale a stored maximum and step make up. */
export function ratingScaleOf(bounds: RatingBounds): RatingScale {
  const found = (
    Object.entries(RATING_SCALES) as [RatingScale, RatingBounds][]
  ).find(([, scale]) => scale.max === bounds.max && scale.step === bounds.step);
  return found?.[0] ?? 'custom';
}

/** Stores a maximum and step of a rating; the stored ratings stay as they are. */
export function ratingPatch(
  kind: RatingKind,
  bounds: RatingBounds,
): SettingsPatch {
  const [max, step] = RATING_FIELDS[kind];
  return { [max]: bounds.max, [step]: bounds.step };
}

/** How many stored entries (brews or beans) are rated above `max`. */
export function ratingsAbove(
  storedEntries: readonly unknown[],
  max: number,
): number {
  let count = 0;
  for (const entry of storedEntries) {
    if (isStoredObject(entry)) {
      const rating = field(entry, 'rating', 0);
      if (typeof rating === 'number' && rating > max) {
        count++;
      }
    }
  }
  return count;
}

export interface RatingShown {
  /** "4.5", "8/10", "–" without a rating; numbers in the given language. */
  readonly text: string;
  /** Shown as stars (a scale up to 5). */
  readonly stars: boolean;
  /** Rated above the maximum of the scale, e.g. after the scale was lowered. */
  readonly over: boolean;
  readonly empty: boolean;
}

function decimalsOf(step: number): number {
  const [, decimals = ''] = String(step).split('.');
  return Math.min(decimals.length, 2);
}

function formatNumber(value: number, decimals: number, language: string) {
  try {
    return new Intl.NumberFormat(language.replace('_', '-'), {
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return String(+value.toFixed(decimals));
  }
}

/**
 * Whether a scale is shown as 5 stars: whole stars, or half stars with a step
 * of 0.5. Finer steps cannot be drawn as stars and are shown as points. Takes
 * stored values that may be strings.
 */
export function ratingAsStars(max: number, step: number): boolean {
  return Number(max) === 5 && (Number(step) === 1 || Number(step) === 0.5);
}

/**
 * A rating as all screens show it: on 5 whole or half stars as stars with the
 * number ("4.5"), otherwise as points ("8/10"). 0 means not rated.
 */
export function ratingDisplay(
  value: number,
  max: number,
  steps: number,
  language: string,
): RatingShown {
  if (!Number.isFinite(value) || value <= 0) {
    return { text: '–', stars: false, over: false, empty: true };
  }
  const number = formatNumber(value, decimalsOf(steps), language);
  const stars = ratingAsStars(max, steps);
  if (value > max) {
    return { text: number, stars, over: true, empty: false };
  }
  if (stars) {
    return { text: number, stars: true, over: false, empty: false };
  }
  return {
    text: `${number}/${formatNumber(max, 0, language)}`,
    stars: false,
    over: false,
    empty: false,
  };
}

/** A rating that shows how a scale looks, e.g. 4.5 of 5 with half stars. */
export function ratingSample(bounds: RatingBounds): number {
  return Math.floor((bounds.max * 0.9) / bounds.step) * bounds.step;
}

// ── A switch with its value: a stepper with "off" ──────────────────────────

type BooleanField = {
  [K in keyof ISettings]: ISettings[K] extends boolean ? K : never;
}[keyof ISettings];
type NumberField = {
  [K in keyof ISettings]: ISettings[K] extends number ? K : never;
}[keyof ISettings];

/** Each pair of a switch and the value it turns on. */
export const OFF_STEPPERS = {
  startDelay: ['brew_timer_start_delay_active', 'brew_timer_start_delay_time'],
  saveAutomatic: [
    'brew_save_automatic_active',
    'brew_save_automatic_active_delay',
  ],
  speechWeight: ['text_to_speech_weight', 'text_to_speech_interval_rate'],
  speechBrewTime: [
    'text_to_speech_brew_time',
    'text_to_speech_brew_time_interval',
  ],
  scaleStartAtWeight: [
    'bluetooth_scale_listening_threshold_active',
    'bluetooth_scale_listening_threshold_start',
  ],
  espressoStop: [
    'bluetooth_scale_espresso_stop_on_no_weight_change',
    'bluetooth_scale_espresso_stop_on_no_weight_change_min_flow',
  ],
  pressureStart: ['pressure_threshold_active', 'pressure_threshold_bar'],
  pressureStop: [
    'pressure_threshold_stop_shot_active',
    'pressure_threshold_stop_shot_bar',
  ],
  temperatureStart: [
    'temperature_threshold_active',
    'temperature_threshold_temp',
  ],
} as const satisfies Record<string, readonly [BooleanField, NumberField]>;

export type OffStepper = keyof typeof OFF_STEPPERS;

export interface OffStepperState {
  /** The stored value, kept while switched off, so + brings it back. */
  readonly value: number;
  readonly off: boolean;
}

export function offStepperState(
  settings: SettingsView,
  key: OffStepper,
): OffStepperState {
  const [active, value] = OFF_STEPPERS[key];
  return { value: settings[value], off: settings[active] !== true };
}

/** Every switch with its value, for a page that shows several of them. */
export function offStepperStates(
  settings: SettingsView,
): Readonly<Record<OffStepper, OffStepperState>> {
  return Object.fromEntries(
    (Object.keys(OFF_STEPPERS) as OffStepper[]).map((key) => [
      key,
      offStepperState(settings, key),
    ]),
  ) as Record<OffStepper, OffStepperState>;
}

/** `null` switches off and keeps the stored value. */
export function offStepperPatch(
  key: OffStepper,
  next: number | null,
): SettingsPatch {
  const [active, value] = OFF_STEPPERS[key];
  return next === null
    ? { [active]: false }
    : { [active]: true, [value]: next };
}

// ── Time display: milliseconds and their decimals ──────────────────────────

/** Whole seconds, or 1 to 3 decimals. */
export type TimeDecimals = 0 | 1 | 2 | 3;

export const TIME_DECIMALS: readonly TimeDecimals[] = [0, 1, 2, 3];

export function timeDecimalsOf(settings: SettingsView): TimeDecimals {
  if (settings.brew_milliseconds !== true) {
    return 0;
  }
  const digits = settings.brew_milliseconds_leading_digits;
  return digits === 1 || digits === 2 ? digits : 3;
}

/** Whole seconds keep the stored decimals for the next time. */
export function timeDecimalsPatch(decimals: TimeDecimals): SettingsPatch {
  return decimals === 0
    ? { brew_milliseconds: false }
    : { brew_milliseconds: true, brew_milliseconds_leading_digits: decimals };
}

// ── Scale timer on opening the brew form: stop and reset as one ────────────

export type BothOrMixed = 'on' | 'off' | 'mixed';

export function scaleTimerOnOpen(settings: SettingsView): BothOrMixed {
  const stop = settings.bluetooth_scale_stop_timer_on_brew === true;
  const reset = settings.bluetooth_scale_reset_timer_on_brew === true;
  if (stop === reset) {
    return stop ? 'on' : 'off';
  }
  return 'mixed';
}

export function scaleTimerOnOpenPatch(on: boolean): SettingsPatch {
  return {
    bluetooth_scale_stop_timer_on_brew: on,
    bluetooth_scale_reset_timer_on_brew: on,
  };
}

// ── Start axes of the live graph from the last brews ───────────────────────

/** The brews of a preparation method the start axes are taken from. */
export const START_AXES_BREWS = 5;
/** With fewer brews that have a value, the stored axis applies. */
export const START_AXES_MIN_BREWS = 3;
/** Room above the second largest value. */
const START_AXES_ROOM = 1.1;

export interface StartAxes {
  /** Upper end of the weight axis, in grams. */
  readonly weight?: number;
  /** Seconds the time axis starts with. */
  readonly time?: number;
}

function timestampOf(brew: Record<string, unknown>): number {
  const config = field(brew, 'config', null) as {
    unix_timestamp?: unknown;
  } | null;
  const at = config?.unix_timestamp;
  return typeof at === 'number' ? at : 0;
}

function latest(
  storedBrews: readonly unknown[],
  count: number,
): Record<string, unknown>[] {
  const picked: Record<string, unknown>[] = [];
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const at = timestampOf(brew);
    let index = picked.length;
    while (index > 0 && timestampOf(picked[index - 1]) < at) {
      index--;
    }
    if (index < count) {
      picked.splice(index, 0, brew);
      picked.length = Math.min(picked.length, count);
    }
  }
  return picked;
}

function axisFrom(
  brews: readonly Record<string, unknown>[],
  key: string,
): number | undefined {
  const values = brews
    .map((brew) => field(brew, key, 0))
    .filter(
      (value): value is number =>
        typeof value === 'number' && Number.isFinite(value) && value > 0,
    )
    .sort((a, b) => b - a);
  if (values.length < START_AXES_MIN_BREWS) {
    return undefined;
  }
  // The second largest keeps a forgotten timer out of the axis.
  // Rounded first, so 300 × 1.1 (330.00000000000006) gives 330.
  return Math.ceil(+(values[1] * START_AXES_ROOM).toFixed(6));
}

/**
 * Weight and time axes the live graph starts with, from the stored head
 * values of the last brews of a preparation method (never their graph
 * files): the weight is the water of a filter brew and the beverage of an
 * espresso. An axis without enough brews is left out, so the stored setting
 * applies.
 */
export function startAxes(
  storedBrews: readonly unknown[],
  espresso: boolean,
): StartAxes {
  const brews = latest(storedBrews, START_AXES_BREWS);
  const weight = axisFrom(
    brews,
    espresso ? 'brew_beverage_quantity' : 'brew_quantity',
  );
  const time = axisFrom(brews, 'brew_time');
  return {
    ...(weight === undefined ? {} : { weight }),
    ...(time === undefined ? {} : { time }),
  };
}

interface Bounds {
  lower: number;
  upper: number;
}

interface ScreenTimes {
  NORMAL_SCREEN: number;
  FULL_SCREEN: number;
}

/** The axis settings the live graph reads. */
export interface LiveAxisSettings {
  graph_weight: { ESPRESSO: Bounds; FILTER: Bounds };
  graph_flow: { ESPRESSO: Bounds; FILTER: Bounds };
  graph_pressure: Bounds;
  graph_time: { ESPRESSO: ScreenTimes; FILTER: ScreenTimes };
}

/**
 * The axis settings with the start axes in place of the stored weight and
 * time of that kind of brew; flow, pressure and the rest stay as stored. The
 * weight keeps its stored lower end and is used only above it.
 */
export function withStartAxes<T extends DeepReadonly<LiveAxisSettings>>(
  settings: T,
  espresso: boolean,
  axes: StartAxes,
): T {
  const key = espresso ? 'ESPRESSO' : 'FILTER';
  let result = settings;
  if (axes.weight !== undefined) {
    const weight = settings.graph_weight[key];
    if (axes.weight > weight.lower) {
      result = {
        ...result,
        graph_weight: {
          ...settings.graph_weight,
          [key]: { ...weight, upper: axes.weight },
        },
      };
    }
  }
  if (axes.time !== undefined) {
    result = {
      ...result,
      graph_time: {
        ...settings.graph_time,
        [key]: { NORMAL_SCREEN: axes.time, FULL_SCREEN: axes.time },
      },
    };
  }
  return result;
}
