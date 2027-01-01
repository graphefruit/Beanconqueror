import { computed, Signal } from '@angular/core';

import { Brew } from '../../../classes/brew/brew';
import {
  CardValue,
  CardValuePart,
} from '../../../components/ui/card-values/card-values.component';
import { brewQuantityUnit } from '../../../enums/brews/brewQuantityTypes';
import { AppText } from '../../../interfaces/i18n/appText';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { BrewCardField } from '../../../stores/brews/brew-card-rules';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { countKey } from '../../../stores/core/count-key';
import {
  amountValue,
  asShown,
  countFigure,
  durationText,
  grindText,
  heldEmpty,
  millFeedText,
  millSpeedText,
  noteCells,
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

/** The grind size in the scale of the grinder, the burrs, the speed and the bean feed. */
function grind(brew: Brew, words: BrewCardWords): ValueText | undefined {
  const mill = brew.mill ? brew.getMill() : undefined;
  const size = grindText(brew.grind_size, mill, words.language, words.t);
  const burr = size ? shownBurrName(mill, brew) : '';
  const parts = [
    size,
    asShown(burr),
    millSpeedText(brew.mill_speed, words.language, words.t),
    millFeedText(brew.mill_feed, words.language, words.t),
  ].filter((part) => part !== undefined);
  // A size alone is a number; with anything else a line of words.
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
  bean_age_by_brew_date: (brew, words) => {
    if (!brew.bean || !brew.getBean()?.roastingDate) {
      return undefined;
    }
    const days = brew.getCalculatedBeanAge();
    // A brew from before the roast date, as with a mistyped one.
    if (days < 0) {
      return undefined;
    }
    const text = countKey('BEAN_AGE.DAYS', days, words.language);
    return countFigure(words.t(text.key, text.params), String(days));
  },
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

/** The values of a card of a brew in a view, as its head and grid show them. */
export interface BrewCardView {
  /** "★ 4" at the end of the head; the rating takes no cell. */
  readonly rating?: BrewCardValue;
  /** The one line of compact below the title: "18 g → 37,2 g Getränk". */
  readonly line?: BrewCardLine;
  /** The cells of the closed card. */
  readonly cells: readonly CardValue[];
  /** The cells an open card adds. */
  readonly more: readonly CardValue[];
}

/** The line of compact: its pieces as shown and the whole as said. */
export interface BrewCardLine {
  readonly pieces: readonly {
    readonly parts: readonly CardValuePart[];
    readonly word: string;
  }[];
  readonly spoken: string;
}

/** What a view of the card is built from. */
export interface BrewCardViewInput {
  readonly level: CardLevel;
  readonly fields: {
    readonly short: readonly BrewCardField[];
    readonly more: readonly BrewCardField[];
  };
  readonly expanded: boolean;
  readonly espresso: boolean;
  /** The value of a field; its texts are empty where the brew has none. */
  readonly value: (field: BrewCardField) => BrewCardValue;
  readonly t: AppText;
  /** The note shown with the values; '' for none. */
  readonly note?: string;
  /** "Kiambu AA 9 g · Guji 9 g" of a brew of several beans; '' for one. */
  readonly shares?: string;
}

/** The name of the quantity in the recipe: "Getränk", "Menge". */
function quantityWord(espresso: boolean, t: AppText): string {
  return t(espresso ? 'BREW_CARD_BEVERAGE' : 'BREW_CARD_AMOUNT');
}

function said(value: BrewCardValue): string {
  return `${value.label} ${value.spoken}`;
}

function part(value: BrewCardValue): CardValuePart {
  return { shown: value.shown, figure: value.figure };
}

/**
 * Two values as one cell, said once each with the words of their labels:
 * "Dosis und Wassermenge", "15 g und 250 g".
 */
function pairCell(
  key: string,
  label: string,
  [first, second]: readonly [BrewCardValue, BrewCardValue],
  joint: string,
  t: AppText,
): CardValue {
  const and = (one: string, other: string) =>
    t('BREW_CARD_PAIR_SAID', { first: one, second: other });
  return {
    key,
    label,
    labelSaid: and(first.label, second.label),
    shown: `${first.shown} ${joint} ${second.shown}`,
    parts: [part(first), part(second)],
    joint,
    spoken: and(first.spoken, second.spoken),
  };
}

/** Dose and quantity as one cell "Dosis → Getränk", and as their parts. */
function doseCells(
  value: (field: BrewCardField) => BrewCardValue,
  espresso: boolean,
  t: AppText,
): CardValue[] {
  const dose = value('grind_weight');
  const quantity = value('quantity');
  const label = t(
    espresso ? 'BREW_CARD_DOSE_BEVERAGE' : 'BREW_CARD_DOSE_AMOUNT',
  );
  return [
    {
      ...pairCell('recipe', label, [dose, quantity], '→', t),
      hiddenIn: ['narrow', 'three'],
    },
    { ...dose, hiddenIn: ['two', 'list'] },
    {
      ...quantity,
      label: quantityWord(espresso, t),
      labelSaid: quantity.label,
      hiddenIn: ['two', 'list'],
    },
  ];
}

/** Ratio and time as one cell "Verhältnis · Zeit", and as their parts. */
function ratioCells(
  value: (field: BrewCardField) => BrewCardValue,
  t: AppText,
): CardValue[] {
  const ratio = value('ratio');
  const time = value('brew_time');
  return [
    {
      ...pairCell(
        'ratio_time',
        t('BREW_CARD_RATIO_TIME'),
        [ratio, time],
        '·',
        t,
      ),
      hiddenIn: ['narrow', 'three', 'list'],
    },
    {
      ...ratio,
      label: t('BREW_CARD_RATIO'),
      labelSaid: ratio.label,
      hiddenIn: ['two'],
    },
    { ...time, hiddenIn: ['two'] },
  ];
}

/** The pairs of the recipe, each by the fields it joins. */
const PAIRS: readonly (readonly [BrewCardField, BrewCardField])[] = [
  ['grind_weight', 'quantity'],
  ['ratio', 'brew_time'],
];

/**
 * The cells of `fields`: dose and quantity as one cell "Dosis → Getränk",
 * ratio and time as one "Verhältnis · Zeit" where both of a pair show, at
 * the place of the first. Each pair also stands as its single values, which
 * a narrow card and three columns show instead; the large-text list keeps
 * the dose with its quantity and the ratio apart from the time.
 */
function brewCells(
  fields: readonly BrewCardField[],
  value: (field: BrewCardField) => BrewCardValue,
  espresso: boolean,
  t: AppText,
): CardValue[] {
  const pairs = PAIRS.filter((pair) =>
    pair.every((field) => fields.includes(field)),
  );
  const done = new Set<BrewCardField>();
  return fields.flatMap((field): CardValue[] => {
    const pair = pairs.find((one) => one.includes(field));
    if (!pair) {
      return [value(field)];
    }
    if (done.has(field)) {
      return [];
    }
    pair.forEach((one) => done.add(one));
    return pair[0] === 'grind_weight'
      ? doseCells(value, espresso, t)
      : ratioCells(value, t);
  });
}

/** The line of compact: the recipe as "18 g → 37,2 g Getränk", other values with their name. */
function compactLine(
  fields: readonly BrewCardField[],
  value: (field: BrewCardField) => BrewCardValue,
  espresso: boolean,
  t: AppText,
): BrewCardLine | undefined {
  const recipe = fields.includes('grind_weight') && fields.includes('quantity');
  const pieces: BrewCardLine['pieces'][number][] = [];
  const spoken: string[] = [];
  for (const field of fields) {
    const one = value(field);
    if (recipe && field === 'quantity') {
      continue;
    }
    if (recipe && field === 'grind_weight') {
      const quantity = value('quantity');
      pieces.push({
        parts: [part(one), part(quantity)],
        word: quantityWord(espresso, t),
      });
      spoken.push(said(one), said(quantity));
    } else {
      pieces.push({
        parts: [part(one)],
        word: field === 'quantity' ? quantityWord(espresso, t) : one.label,
      });
      spoken.push(said(one));
    }
  }
  return pieces.length > 0 ? { pieces, spoken: spoken.join(', ') } : undefined;
}

/** The shares of several beans and the note as cells. */
function notes(input: BrewCardViewInput): {
  shares: CardValue[];
  note: CardValue[];
} {
  const { t } = input;
  return {
    shares: input.shares
      ? [
          {
            key: 'shares',
            label: t('BREW_CARD_BEANS'),
            shown: input.shares,
            wide: true,
          },
        ]
      : [],
    note: noteCells(
      input.note ?? '',
      t('BREW_DATA_NOTES'),
      input.level === 'detailed',
    ),
  };
}

/**
 * The card of a brew in `level`: the rating in the head; compact in one
 * line below the title, standard and detailed as cells with the recipe in
 * pairs. Compact and standard mark a value the brew lacks with "–" at its
 * place ("not recorded"); detailed and an open card leave it out. The note
 * and the shares of several beans stand in detailed, and open in the other
 * views.
 */
export function brewCardView(input: BrewCardViewInput): BrewCardView {
  const { level, fields, expanded, espresso, t } = input;
  const marked = level !== 'detailed';
  const value = (field: BrewCardField): BrewCardValue => {
    const one = input.value(field);
    return marked ? heldEmpty(one, t('VALUE_NOT_RECORDED')) : one;
  };
  const filled = (field: BrewCardField) => input.value(field).shown !== '';
  const ratingShown =
    (fields.short.includes('rating') ||
      (expanded && fields.more.includes('rating'))) &&
    filled('rating');
  const short = fields.short.filter(
    (field) => field !== 'rating' && (marked || filled(field)),
  );
  const more = fields.more.filter(
    (field) => field !== 'rating' && filled(field),
  );
  const { shares, note } = notes(input);
  // Open, standard shows the shares first; compact has too little room.
  const opened = [
    ...(level === 'standard' ? shares : []),
    ...brewCells(more, input.value, espresso, t),
    ...(level === 'detailed' ? [] : note),
  ];
  return {
    rating: ratingShown ? input.value('rating') : undefined,
    line:
      level === 'compact' ? compactLine(short, value, espresso, t) : undefined,
    cells:
      level === 'compact'
        ? []
        : [
            ...brewCells(short, value, espresso, t),
            ...(level === 'detailed' ? [...shares, ...note] : []),
          ],
    more: expanded ? opened : [],
  };
}
