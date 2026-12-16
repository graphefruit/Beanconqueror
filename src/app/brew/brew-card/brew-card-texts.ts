import { Brew } from '../../../classes/brew/brew';
import { brewQuantityTypeName } from '../../../enums/brews/brewQuantityTypes';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { BrewCardField } from '../../../stores/brews/brew-card-rules';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import {
  amountText,
  durationText,
  grindText,
  millSpeedText,
  ratingText,
  ratioText,
  temperatureText,
  Translate,
  ValueText,
} from '../../../stores/core/value-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';

type TimeSettings = Pick<
  ISettings,
  'brew_milliseconds' | 'brew_milliseconds_leading_digits'
>;

/** How the card writes its values: the app language and the settings. */
export interface BrewCardWords {
  readonly language: string;
  readonly t: Translate;
  readonly ratingMax: number;
  readonly ratingSteps: number;
  /** Digits of the milliseconds after the seconds, 0 for none. */
  readonly msDigits: number;
}

/** The digits of the milliseconds the settings show, 0 when they are off. */
export function msDigitsOf(settings: TimeSettings): number {
  if (!settings.brew_milliseconds) {
    return 0;
  }
  const digits = settings.brew_milliseconds_leading_digits;
  return digits === 2 || digits === 3 ? digits : 1;
}

function same(text: string): ValueText | undefined {
  return text ? { shown: text, spoken: text } : undefined;
}

function measure(
  value: number,
  unit: string,
  words: BrewCardWords,
): ValueText | undefined {
  return same(amountText(value, unit, words.language));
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
  return measure(
    value,
    brewQuantityTypeName(type) === 'ml' ? 'ml' : 'g',
    words,
  );
}

/** The grind size in the scale of the grinder, the burrs and the speed. */
function grind(brew: Brew, words: BrewCardWords): ValueText | undefined {
  const mill = brew.mill ? brew.getMill() : undefined;
  const size = grindText(brew.grind_size, mill, words.language, words.t);
  const burr = size ? shownBurrName(mill, brew) : '';
  const parts = [
    size,
    same(burr),
    millSpeedText(brew.mill_speed, words.language, words.t),
  ].filter((part) => part !== undefined);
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
  return same((name ?? '').trim());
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
      ? same(String(brew.getCalculatedBeanAge()))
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
    same(temperatureText(brew.brew_temperature, words.language)),
  tds: (brew, words) => measure(brew.tds, '%', words),
  mill: (brew) => (brew.mill ? named(brew.getMill()?.name) : undefined),
  water: (brew) => (brew.water ? named(brew.getWater()?.name) : undefined),
  vessel: (brew) => (brew.vessel ? named(brew.getVessel()?.name) : undefined),
  method_of_preparation_tool: (brew) =>
    same(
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
