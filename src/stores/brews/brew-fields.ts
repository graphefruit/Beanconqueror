import type { Measured } from '../../brew-session/brew-session';
import type { IMill } from '../../interfaces/mill/iMill';
import { hasAdjustableFeed } from '../mills/mill-rules';
import type { BrewOrderField } from './brew-field-order-rules';

/**
 * Every field of a brew, once, with all that a screen has to know of it: where it stands,
 * how it is entered and when a brew has it. A new field is one more row here, with its
 * keys in `DRAFT_KEYS`, its switch and its text. As long as nobody has sorted the fields,
 * they follow each other as they do here.
 */

/** The cards of the form, in no order; `cardsOf()` knows that. */
export type BrewCard =
  /** What the last choice has changed. */
  | 'changed'
  /** The values of an earlier brew, to take over. */
  | 'offer'
  /** A grind size that is a sentence, for which the plate has no room. */
  | 'grindInWords'
  | 'recipe'
  /** Beans, method and grinder with what is weighed: on the dark head until the shot is over. */
  | 'beans'
  | 'brewing'
  | 'measuring'
  | 'grinding'
  | 'equipment'
  | 'result'
  /** The curve of the shot with its results; without one they are the 'result'. */
  | 'graph'
  | 'rating'
  /** The way to the choice of the fields. */
  | 'adjust';

/** Where a field stands. */
export type FieldPlace =
  | BrewCard
  /** The dark head of the form: grind size and recipe. */
  | 'plate'
  /** The menu of the title row. */
  | 'menu'
  /** The line below the title. */
  | 'title';

/** What helps to fill in a field, or what it leads to. */
export type FieldTool =
  /** Takes what lies on the scale. */
  | 'scale'
  /** Takes what the refractometer reads. */
  | 'refractometer'
  | 'brixCalculator'
  /** Grams or millilitres, and the beverage worked out from the weight with its vessel. */
  | 'amounts'
  | 'extractionChart'
  | 'lastGrinds'
  | 'grindHistory'
  | 'anotherBean'
  /** Scale and burrs of the grinder. */
  | 'grinderSetup'
  /** Opens the address that a profile can be. */
  | 'link'
  /** Goes back to the time of saving. */
  | 'now';

/** What decides besides its switch whether a brew has a field. */
export interface FieldFacts {
  readonly espresso: boolean;
  /** The method has fields of its own, so somebody has chosen each of them for it. */
  readonly ownFields: boolean;
  /** Undefined while none is chosen. */
  readonly mill?: Pick<
    IMill,
    'has_timer' | 'has_adjustable_speed' | 'has_adjustable_feed'
  >;
  /** Whether the brew has another field. */
  readonly shows: (field: BrewOrderField) => boolean;
}

interface FieldBase {
  /** Its place until the shot is over, and then; `fieldsAt()` knows the exceptions. */
  readonly before: FieldPlace;
  readonly after: FieldPlace;
  /** Beside the value; that of the speed is a text, and an amount brings its own. */
  readonly unit?: 'g' | '°C' | '%' | 'g/l' | 'MILL_SPEED_UNIT';
  /** At most, also of what is typed; an amount can be weighed in hundredths of a gram. */
  readonly decimals?: number;
  readonly tools?: readonly FieldTool[];
  /** What has to be so besides its switch. */
  readonly needs?: (facts: FieldFacts) => boolean;
}

/** A field that is entered. Its switch and its text go by its key. */
export interface EnteredField extends FieldBase {
  readonly kind:
    /** One entry of a list, in a sheet; 'choices' are several. */
    | 'choice'
    | 'choices'
    /** Free text, with steps where the grinder has a scale. */
    | 'grind'
    | 'number'
    /** A number with a unit of its own, grams or millilitres. */
    | 'amount'
    | 'text'
    /** A text of several lines. */
    | 'note'
    | 'time'
    /** A time that can be taken with a clock of its own. */
    | 'clock'
    /** Stars, or points where the scale of the ratings is not five. */
    | 'stars'
    | 'photos'
    /** Date and time of day. */
    | 'moment';
  /** No brew is without it, so its switch does not count. */
  readonly always?: true;
  /** The heading that it is chosen under, where that is not its card. */
  readonly chosenUnder?: BrewCard;
  /** The value of the brew session that covers it. */
  readonly measuredAs?: keyof Measured;
}

/** A value that is worked out from others. It has no switch, and nobody enters it. */
export interface ComputedField extends FieldBase {
  readonly kind: 'computed';
  readonly label: string;
  /** The field it stands behind in an order of the user, which does not know it. */
  readonly behind: BrewOrderField;
  readonly needs: (facts: FieldFacts) => boolean;
}

export type ComputedFieldKey =
  | 'brew_ratio'
  | 'calculated_coffee_brew_time'
  | 'calculated_extraction_yield'
  | 'grams_per_liter';

export type BrewFieldKey = BrewOrderField | ComputedFieldKey;

export type BrewField = EnteredField | ComputedField;

type BrewFields = Record<BrewOrderField, EnteredField> &
  Record<ComputedFieldKey, ComputedField>;

const FIELDS = {
  bean_type: {
    kind: 'choice',
    before: 'beans',
    after: 'beans',
    always: true,
    tools: ['anotherBean'],
  },
  method_of_preparation: {
    kind: 'choice',
    before: 'beans',
    after: 'beans',
    always: true,
  },
  mill: {
    kind: 'choice',
    before: 'beans',
    after: 'beans',
    chosenUnder: 'grinding',
    tools: ['grinderSetup'],
  },
  grind_size: {
    kind: 'grind',
    before: 'plate',
    after: 'recipe',
    chosenUnder: 'grinding',
    tools: ['lastGrinds', 'grindHistory'],
  },
  grind_weight: {
    kind: 'number',
    unit: 'g',
    decimals: 2,
    before: 'beans',
    after: 'beans',
    chosenUnder: 'grinding',
    tools: ['scale'],
  },
  brew_quantity: {
    kind: 'amount',
    decimals: 2,
    before: 'plate',
    after: 'plate',
    chosenUnder: 'brewing',
    tools: ['scale', 'amounts'],
    needs: ({ espresso }) => !espresso,
    measuredAs: 'water',
  },
  target_weight: {
    kind: 'number',
    unit: 'g',
    decimals: 1,
    before: 'plate',
    after: 'recipe',
    chosenUnder: 'brewing',
  },
  brew_temperature: {
    kind: 'number',
    unit: '°C',
    decimals: 1,
    before: 'plate',
    after: 'recipe',
    chosenUnder: 'brewing',
    measuredAs: 'temperature',
  },
  pressure_profile: {
    kind: 'text',
    before: 'brewing',
    after: 'brewing',
    tools: ['link'],
    measuredAs: 'profile',
  },
  bean_weight_in: {
    kind: 'number',
    unit: 'g',
    decimals: 2,
    before: 'beans',
    after: 'beans',
    chosenUnder: 'grinding',
    tools: ['scale'],
  },
  mill_speed: {
    kind: 'number',
    unit: 'MILL_SPEED_UNIT',
    decimals: 0,
    before: 'grinding',
    after: 'grinding',
    needs: ({ mill }) => !mill || mill.has_adjustable_speed,
  },
  mill_feed: {
    kind: 'number',
    decimals: 0,
    before: 'grinding',
    after: 'grinding',
    // Few grinders have it, so it is not asked for while none is chosen.
    needs: ({ mill }) => hasAdjustableFeed(mill),
  },
  mill_timer: {
    kind: 'clock',
    before: 'grinding',
    after: 'grinding',
    needs: ({ mill }) => !mill || mill.has_timer,
  },
  water: { kind: 'choice', before: 'equipment', after: 'equipment' },
  method_of_preparation_tool: {
    kind: 'choices',
    before: 'equipment',
    after: 'equipment',
  },
  vessel: { kind: 'choice', before: 'equipment', after: 'equipment' },
  brew_beverage_quantity: {
    kind: 'amount',
    decimals: 2,
    before: 'result',
    after: 'plate',
    tools: ['scale', 'amounts'],
    measuredAs: 'beverage',
  },
  brew_time: {
    kind: 'time',
    before: 'result',
    after: 'plate',
    chosenUnder: 'measuring',
    measuredAs: 'time',
  },
  brew_ratio: {
    kind: 'computed',
    label: 'BREW_INFORMATION_BREW_RATIO',
    behind: 'brew_beverage_quantity',
    before: 'plate',
    after: 'plate',
    needs: ({ shows }) =>
      shows('grind_weight') &&
      (shows('brew_quantity') || shows('brew_beverage_quantity')),
  },
  coffee_first_drip_time: {
    kind: 'time',
    before: 'result',
    after: 'graph',
    chosenUnder: 'measuring',
    // Of any other brew it is only asked for where somebody wants it.
    needs: ({ espresso, ownFields }) => espresso || ownFields,
    measuredAs: 'firstDrip',
  },
  calculated_coffee_brew_time: {
    kind: 'computed',
    label: 'BREW_DATA_CALCULATED_COFFEE_BREW_TIME',
    behind: 'brew_time',
    before: 'result',
    after: 'graph',
    // With fields of its own a method that has the first drip has this as well.
    needs: ({ ownFields, shows }) =>
      shows('coffee_first_drip_time') && (ownFields || shows('brew_time')),
  },
  grams_per_liter: {
    kind: 'computed',
    label: 'BREW_DATA_GRAMS_PER_LITER',
    behind: 'brew_beverage_quantity',
    unit: 'g/l',
    decimals: 1,
    before: 'result',
    after: 'graph',
    needs: ({ espresso, shows }) =>
      shows('grind_weight') &&
      shows(espresso ? 'brew_beverage_quantity' : 'brew_quantity'),
  },
  coffee_blooming_time: {
    kind: 'time',
    before: 'result',
    after: 'graph',
    chosenUnder: 'measuring',
    measuredAs: 'bloom',
  },
  tds: {
    kind: 'number',
    unit: '%',
    decimals: 2,
    before: 'result',
    after: 'graph',
    tools: ['refractometer', 'brixCalculator'],
  },
  calculated_extraction_yield: {
    kind: 'computed',
    label: 'BREW_DATA_CALCULATED_EXTRACTION_YIELD',
    behind: 'tds',
    unit: '%',
    decimals: 2,
    before: 'result',
    after: 'graph',
    tools: ['extractionChart'],
    needs: ({ shows }) =>
      shows('grind_weight') && shows('brew_beverage_quantity') && shows('tds'),
  },
  // Its keys give it a row of its own, so it does not stand between two that share one.
  brew_temperature_time: {
    kind: 'clock',
    before: 'result',
    after: 'graph',
    chosenUnder: 'measuring',
  },
  rating: {
    kind: 'stars',
    // The steps of a scale can be as fine as that.
    decimals: 2,
    before: 'rating',
    after: 'rating',
  },
  note: { kind: 'note', before: 'rating', after: 'rating' },
  coffee_type: { kind: 'text', before: 'rating', after: 'rating' },
  coffee_concentration: { kind: 'text', before: 'rating', after: 'rating' },
  attachments: { kind: 'photos', before: 'rating', after: 'rating' },
  set_custom_brew_time: {
    kind: 'moment',
    before: 'menu',
    after: 'title',
    chosenUnder: 'rating',
    tools: ['now'],
  },
} as const satisfies BrewFields;

export const BREW_FIELDS: Readonly<BrewFields> = FIELDS;

/** The fields that are entered in one of these ways. */
export type FieldOfKind<K extends BrewField['kind']> = {
  [Key in BrewFieldKey]: (typeof FIELDS)[Key]['kind'] extends K ? Key : never;
}[BrewFieldKey];
