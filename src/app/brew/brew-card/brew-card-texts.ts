import { Brew } from '../../../classes/brew/brew';
import { brewQuantityTypeName } from '../../../enums/brews/brewQuantityTypes';
import { BrewCardField } from '../../../stores/brews/brew-card-rules';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import { numberText } from '../../../stores/core/number-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { ratingAsStars } from '../../../stores/settings/settings-view-rules';

/** How the card writes numbers and ratings, in the app language. */
export interface BrewCardWords {
  number(value: number, max?: number, min?: number): string;
  /** "★ 4,5" on five stars, else "8/10". */
  rating(value: number): string;
}

/** How a card writes in `language`, its rating on the scale of the settings. */
export function brewCardWords(
  language: string,
  scale: number,
  steps: number,
): BrewCardWords {
  const stars = ratingAsStars(scale, steps);
  const number = (value: number, max = 2, min = 0) =>
    numberText(value, language, { max, min });
  return {
    number,
    rating: (value) =>
      stars ? `★ ${number(value)}` : `${number(value)}/${number(scale, 0)}`,
  };
}

/** `value` and its unit, '' for none. */
function measure(value: number, unit: string, words: BrewCardWords): string {
  return value > 0 ? `${words.number(value)} ${unit}`.trim() : '';
}

/** A duration of the brew as it shows it, '' for none. */
function duration(value: number, text: () => string): string {
  return value > 0 ? text() : '';
}

function quantity(
  [value, type]: readonly [number, string],
  words: BrewCardWords,
): string {
  return measure(
    value,
    brewQuantityTypeName(type) === 'ml' ? 'ml' : 'g',
    words,
  );
}

function grind(brew: Brew, words: BrewCardWords): string {
  const size = (brew.grind_size ?? '').trim();
  const burr = size ? shownBurrName(brew.getMill(), brew) : '';
  return [
    size,
    burr && `· ${burr}`,
    brew.mill_speed > 0 && `@ ${words.number(brew.mill_speed)}`,
  ]
    .filter((part) => !!part)
    .join(' ');
}

type Text = (brew: Brew, words: BrewCardWords, espresso: boolean) => string;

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

function named(name: string | undefined): string {
  return (name ?? '').trim();
}

const TEXTS: Readonly<Record<BrewCardField, Text>> = {
  rating: (brew, words) => (brew.rating > 0 ? words.rating(brew.rating) : ''),
  grind_weight: (brew, words) => measure(brew.grind_weight, 'g', words),
  bean_weight_in: (brew, words) => measure(brew.bean_weight_in, 'g', words),
  quantity: (brew, words, espresso) =>
    quantity(quantities(brew, espresso)[0], words),
  other_quantity: (brew, words, espresso) =>
    quantity(quantities(brew, espresso)[1], words),
  // As `Brew.getBrewRatio`, from the quantity the card shows.
  ratio: (brew, words, espresso) => {
    const dose = quantities(brew, espresso)[0][0];
    return brew.grind_weight > 0 && dose > 0
      ? `1 / ${words.number(dose / brew.grind_weight, 2, 2)}`
      : '';
  },
  ey: (brew, words) => {
    const ey = brew.tds > 0 ? Number(brew.getExtractionYield()) : NaN;
    return Number.isFinite(ey) && ey > 0 ? `${words.number(ey)} %` : '';
  },
  bean_age_by_brew_date: (brew) =>
    brew.bean && brew.getBean()?.roastingDate
      ? String(brew.getCalculatedBeanAge())
      : '',
  brew_time: (brew) =>
    duration(brew.brew_time, () => brew.getFormattedTotalCoffeeBrewTime()),
  coffee_first_drip_time: (brew) =>
    duration(brew.coffee_first_drip_time, () =>
      brew.getFormattedTotalCoffeeFirstDripTime(),
    ),
  coffee_blooming_time: (brew) =>
    duration(brew.coffee_blooming_time, () =>
      brew.getFormattedTotalCoffeeBloomingTime(),
    ),
  mill_timer: (brew) =>
    duration(brew.mill_timer, () => brew.getFormattedTotalMillTimerTime()),
  brew_temperature_time: (brew) =>
    duration(brew.brew_temperature_time, () =>
      brew.getFormattedTotalCoffeeTemperatureTime(),
    ),
  grind_size: (brew, words) => grind(brew, words),
  brew_temperature: (brew, words) => measure(brew.brew_temperature, '', words),
  tds: (brew, words) => measure(brew.tds, '%', words),
  mill: (brew) => (brew.mill ? named(brew.getMill()?.name) : ''),
  water: (brew) => (brew.water ? named(brew.getWater()?.name) : ''),
  vessel: (brew) => (brew.vessel ? named(brew.getVessel()?.name) : ''),
  method_of_preparation_tool: (brew) =>
    brew.method_of_preparation_tools
      .map((uuid) => brew.getPreparationToolName(uuid))
      .filter((tool) => !!tool)
      .join(', '),
  pressure_profile: (brew) => named(brew.pressure_profile),
  coffee_type: (brew) => named(brew.coffee_type),
  coffee_concentration: (brew) => named(brew.coffee_concentration),
};

/**
 * The text of a value of `brew` on its card, in the list and in the preview
 * of the card alike; '' where the brew has none, which the card then leaves
 * out. Of an espresso the quantity is the beverage and the other one the
 * water. The ratio is written in the app language, as everywhere else.
 */
export function brewCardText(
  brew: Brew,
  field: BrewCardField,
  espresso: boolean,
  words: BrewCardWords,
): string {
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
