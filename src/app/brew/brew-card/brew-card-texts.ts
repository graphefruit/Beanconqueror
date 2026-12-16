import { computed, Signal } from '@angular/core';

import { Brew } from '../../../classes/brew/brew';
import { CardValue } from '../../../components/ui/card-values/card-values.component';
import { brewQuantityUnit } from '../../../enums/brews/brewQuantityTypes';
import { AppText } from '../../../interfaces/i18n/appText';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { BrewCardField } from '../../../stores/brews/brew-card-rules';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import {
  amountValue,
  asShown,
  durationText,
  figureText,
  grindText,
  millSpeedText,
  ratingText,
  ratioText,
  temperatureValue,
  ValueText,
} from '../../../stores/core/value-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { msDigitsOf } from '../../../stores/settings/settings-view-rules';

type WordSettings = Pick<
  ISettings,
  | 'brew_rating'
  | 'brew_rating_steps'
  | 'brew_milliseconds'
  | 'brew_milliseconds_leading_digits'
>;

/** How the card writes its values: the app language and the settings. */
export interface BrewCardWords {
  readonly language: string;
  readonly t: AppText;
  readonly ratingMax: number;
  readonly ratingSteps: number;
  /** Digits of the milliseconds after the seconds, 0 for none. */
  readonly msDigits: number;
}

/**
 * How brew values are written, following the app language and only the
 * settings they use, so another change of the settings writes nothing anew.
 * Call in an injection context of the screen.
 */
export function brewCardWords(
  settings: Signal<WordSettings>,
  language: Signal<string>,
  t: AppText,
): Signal<BrewCardWords> {
  const ratingMax = computed(() => settings().brew_rating);
  const ratingSteps = computed(() => settings().brew_rating_steps);
  const msDigits = computed(() => msDigitsOf(settings()));
  return computed(() => ({
    language: language(),
    t,
    ratingMax: ratingMax(),
    ratingSteps: ratingSteps(),
    msDigits: msDigits(),
  }));
}

function measure(
  value: number,
  unit: string,
  words: BrewCardWords,
): ValueText | undefined {
  return amountValue(value, unit, words.language);
}

function duration(
  seconds: number,
  milliseconds: number,
  words: BrewCardWords,
): ValueText | undefined {
  return durationText(
    seconds,
    milliseconds,
    words.msDigits,
    words.language,
    words.t,
  );
}

function quantity(
  [value, type]: readonly [number, string],
  words: BrewCardWords,
): ValueText | undefined {
  return measure(value, brewQuantityUnit(type), words);
}

/** The grind size in the scale of the grinder, the burrs and the speed. */
function grind(brew: Brew, words: BrewCardWords): ValueText | undefined {
  const mill = brew.mill ? brew.getMill() : undefined;
  const size = grindText(brew.grind_size, mill, words.language, words.t);
  const burr = size ? shownBurrName(mill, brew) : '';
  const parts = [
    size,
    asShown(burr),
    millSpeedText(brew.mill_speed, words.language, words.t),
  ].filter((part) => part !== undefined);
  // A size alone is a number; with burrs or speed a line of words.
  if (parts.length === 1) {
    return parts[0];
  }
  return parts.length > 0
    ? {
        shown: parts.map((part) => part.shown).join(' · '),
        spoken: parts.map((part) => part.spoken).join(' · '),
      }
    : undefined;
}

type Text = (
  brew: Brew,
  words: BrewCardWords,
  espresso: boolean,
) => ValueText | undefined;

/** The water and the beverage, of an espresso the beverage first. */
function quantities(
  brew: Brew,
  espresso: boolean,
): readonly (readonly [number, string])[] {
  const water = [brew.brew_quantity, brew.brew_quantity_type] as const;
  const beverage = [
    brew.brew_beverage_quantity,
    brew.brew_beverage_quantity_type,
  ] as const;
  return espresso ? [beverage, water] : [water, beverage];
}

function named(name: string | undefined): ValueText | undefined {
  return asShown((name ?? '').trim());
}

const TEXTS: Readonly<Record<BrewCardField, Text>> = {
  rating: (brew, words) =>
    brew.rating > 0
      ? ratingText(
          brew.rating,
          words.ratingMax,
          words.ratingSteps,
          words.language,
          words.t,
        )
      : undefined,
  grind_weight: (brew, words) => measure(brew.grind_weight, 'g', words),
  bean_weight_in: (brew, words) => measure(brew.bean_weight_in, 'g', words),
  quantity: (brew, words, espresso) =>
    quantity(quantities(brew, espresso)[0], words),
  other_quantity: (brew, words, espresso) =>
    quantity(quantities(brew, espresso)[1], words),
  // As `Brew.getBrewRatio`, from the quantity the card shows.
  ratio: (brew, words, espresso) =>
    ratioText(
      brew.grind_weight,
      quantities(brew, espresso)[0][0],
      words.language,
      words.t,
    ),
  ey: (brew, words) => {
    const ey = brew.tds > 0 ? Number(brew.getExtractionYield()) : NaN;
    return measure(ey, '%', words);
  },
  bean_age_by_brew_date: (brew) =>
    brew.bean && brew.getBean()?.roastingDate
      ? figureText(String(brew.getCalculatedBeanAge()))
      : undefined,
  brew_time: (brew, words) =>
    duration(brew.brew_time, brew.brew_time_milliseconds, words),
  coffee_first_drip_time: (brew, words) =>
    duration(
      brew.coffee_first_drip_time,
      brew.coffee_first_drip_time_milliseconds,
      words,
    ),
  coffee_blooming_time: (brew, words) =>
    duration(
      brew.coffee_blooming_time,
      brew.coffee_blooming_time_milliseconds,
      words,
    ),
  mill_timer: (brew, words) =>
    duration(brew.mill_timer, brew.mill_timer_milliseconds, words),
  brew_temperature_time: (brew, words) =>
    duration(
      brew.brew_temperature_time,
      brew.brew_temperature_time_milliseconds,
      words,
    ),
  grind_size: (brew, words) => grind(brew, words),
  brew_temperature: (brew, words) =>
    temperatureValue(brew.brew_temperature, words.language),
  tds: (brew, words) => measure(brew.tds, '%', words),
  mill: (brew) => (brew.mill ? named(brew.getMill()?.name) : undefined),
  water: (brew) => (brew.water ? named(brew.getWater()?.name) : undefined),
  vessel: (brew) => (brew.vessel ? named(brew.getVessel()?.name) : undefined),
  method_of_preparation_tool: (brew) =>
    asShown(
      brew.method_of_preparation_tools
        .map((uuid) => brew.getPreparationToolName(uuid))
        .filter((tool) => !!tool)
        .join(', '),
    ),
  pressure_profile: (brew) => named(brew.pressure_profile),
  coffee_type: (brew) => named(brew.coffee_type),
  coffee_concentration: (brew) => named(brew.coffee_concentration),
};

/**
 * A value of `brew` on its card, as shown and as said, in the list and in
 * the preview of the card alike; undefined where the brew has none, which
 * the card then leaves out. Of an espresso the quantity is the beverage and
 * the other one the water.
 */
export function brewCardText(
  brew: Brew,
  field: BrewCardField,
  espresso: boolean,
  words: BrewCardWords,
): ValueText | undefined {
  return TEXTS[field](brew, words, espresso);
}

/** Names that need a line of their own beside two columns of numbers. */
const WIDE: readonly BrewCardField[] = ['mill', 'water'];

/** A value of the card as its cell shows it and as it is said. */
export interface BrewCardValue extends CardValue {
  readonly field: BrewCardField;
  readonly spoken: string;
}

/** A value of the card as a cell, in the list and in the preview. */
export function brewCardValue(
  field: BrewCardField,
  label: string,
  text: ValueText | undefined,
): BrewCardValue {
  return {
    key: field,
    field,
    label,
    shown: text?.shown ?? '',
    spoken: text?.spoken ?? '',
    figure: text?.figure,
    wide: WIDE.includes(field),
  };
}

/** The field of the form an example of a value of the card is taken from. */
export function exampleField(
  field: BrewCardField,
  espresso: boolean,
): BrewOrderField | undefined {
  switch (field) {
    case 'quantity':
      return espresso ? 'brew_beverage_quantity' : 'brew_quantity';
    case 'other_quantity':
      return espresso ? 'brew_quantity' : 'brew_beverage_quantity';
    case 'ratio':
    case 'ey':
    case 'bean_age_by_brew_date':
      return undefined;
    default:
      return field;
  }
}
