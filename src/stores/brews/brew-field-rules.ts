import { sortBy } from 'lodash';

import { OrderBrewParameter } from '../../classes/parameter/orderBrewParameter';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import {
  brewFieldsSorted,
  BrewOrderField,
  isBrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from './brew-field-order-rules';
import type { BrewFieldRow } from './brew-field-rows-rules';
import {
  BREW_FIELDS,
  BrewCard,
  BrewFieldKey,
  FieldFacts,
  FieldPlace,
} from './brew-fields';

/**
 * Which fields a brew has and where they stand, as pure functions of the one list: the
 * same answer for the form, for what is taken over and stored, for the details and for the
 * choice of the fields.
 */

/** Switches and order of the fields, as the settings and a method hold them. */
export interface FieldSettings {
  /** A switch that is not there counts as off. */
  readonly manage_parameters: Readonly<Partial<IManageBrewParameter>>;
  readonly brew_order: StoredBrewOrder;
}

export interface FieldMethod extends FieldSettings {
  /** Else it follows the settings. */
  readonly use_custom_parameters: boolean;
  readonly style_type: PREPARATION_STYLE_TYPE;
}

const LISTED = Object.keys(BREW_FIELDS) as BrewFieldKey[];

/** How all the fields follow each other: as the user has sorted them, else as listed. */
function inOrder(stored: StoredBrewOrder): readonly BrewFieldKey[] {
  if (!brewFieldsSorted(stored)) {
    return LISTED;
  }
  const behind = (key: BrewOrderField) =>
    LISTED.filter((other) => {
      const field = BREW_FIELDS[other];
      return field.kind === 'computed' && field.behind === key;
    });
  return readBrewFieldOrder(stored).flatMap((key) => [key, ...behind(key)]);
}

/**
 * The fields of a brew, one behind the other as the user has sorted them. Without a method,
 * as one that was deleted, they are those of the settings.
 */
export function shownFields(
  settings: FieldSettings,
  method: FieldMethod | undefined,
  mill?: FieldFacts['mill'],
): BrewFieldKey[] {
  const ownFields = method?.use_custom_parameters === true;
  const { manage_parameters: switches, brew_order } = ownFields
    ? method
    : settings;
  const shows = (key: BrewFieldKey): boolean => {
    // A value that is worked out has no switch.
    const isOn =
      !isBrewOrderField(key) || BREW_FIELDS[key].always || !!switches[key];
    return isOn && (BREW_FIELDS[key].needs?.(facts) ?? true);
  };
  const facts: FieldFacts = {
    espresso: method?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
    ownFields,
    mill,
    shows,
  };
  return inOrder(brew_order).filter(shows);
}

/** What decides besides the list where a field stands. */
export interface CardFacts {
  /** The shot is over or the brew is a stored one, so the result comes first. */
  readonly done: boolean;
  /** The brew is edited, and no device is asked for it. */
  readonly stored: boolean;
  readonly severalBeans: boolean;
  /** See `isGrindInWords()`. */
  readonly grindInWords: boolean;
  /** The plate asks with three boxes for the first recipe. */
  readonly firstRecipe: boolean;
  /** The plate has an amount that the dose leads to, with the ratio between them. */
  readonly leadsToAmount: boolean;
  /** Somebody has set the time of the brew; else it is the one of saving. */
  readonly timeSet: boolean;
  /**
   * Cards that have something to show besides fields: a change, an offer, the line of a
   * machine or of the webhook, what is measured, the curve, the way to the fields.
   */
  readonly filled: ReadonlySet<BrewCard>;
  /**
   * Whether a value that is worked out has a box before there is a result: as there is something
   * to show of it, or was before the brew began.
   */
  readonly hasValue: (key: BrewFieldKey) => boolean;
}

/** Another place than the list gives a field. */
interface Exception {
  readonly place: FieldPlace;
  readonly when: (facts: CardFacts, shown: readonly BrewFieldKey[]) => boolean;
}

/** The first one that holds counts. */
const EXCEPTIONS: Readonly<
  Partial<Record<BrewFieldKey, readonly Exception[]>>
> = {
  bean_weight_in: [{ place: 'beans', when: (facts) => facts.severalBeans }],
  grind_size: [
    {
      place: 'grindInWords',
      when: ({ done, grindInWords, firstRecipe }) =>
        !done && grindInWords && !firstRecipe,
    },
  ],
  brew_temperature: [
    { place: 'recipe', when: ({ done, firstRecipe }) => !done && firstRecipe },
  ],
  brew_ratio: [
    {
      place: 'result',
      when: ({ done, leadsToAmount }) => !done && !leadsToAmount,
    },
    { place: 'recipe', when: ({ done, firstRecipe }) => !done && firstRecipe },
  ],
  // The plate has one amount, and that of a filter is its water.
  brew_beverage_quantity: [
    {
      place: 'graph',
      when: ({ done }, shown) => done && shown.includes('brew_quantity'),
    },
  ],
  set_custom_brew_time: [
    { place: 'result', when: ({ done, timeSet }) => !done && timeSet },
  ],
};

/** The second place of a field that says something else there. */
const ALSO_AT: Readonly<Partial<Record<BrewFieldKey, Exception>>> = {
  // Of several beans each has its dose there; the plate has what they add up to.
  grind_weight: { place: 'beans', when: ({ severalBeans }) => severalBeans },
  // What has come of the brew; the plate has what it leads to. Of water both are the same.
  brew_ratio: {
    place: 'result',
    when: ({ done }, shown) => !done && !shown.includes('brew_quantity'),
  },
};

function placeOf(
  key: BrewFieldKey,
  shown: readonly BrewFieldKey[],
  facts: CardFacts,
): FieldPlace {
  const { before, after } = BREW_FIELDS[key];
  const exception = EXCEPTIONS[key]?.find(({ when }) => when(facts, shown));
  const place = exception?.place ?? (facts.done ? after : before);
  return place === 'graph' && !facts.filled.has('graph') ? 'result' : place;
}

/**
 * Until the shot is over a value that is worked out comes with what it follows from. Only
 * the ratio waits in an empty box, as every brew gets one.
 */
function isLeftOut(
  key: BrewFieldKey,
  { done, hasValue }: Pick<CardFacts, 'done' | 'hasValue'>,
): boolean {
  return (
    !done &&
    key !== 'brew_ratio' &&
    BREW_FIELDS[key].kind === 'computed' &&
    !hasValue(key)
  );
}

/** The fields in a place, in the order of the user. */
export function fieldsAt(
  place: FieldPlace,
  shown: readonly BrewFieldKey[],
  facts: CardFacts,
): BrewFieldKey[] {
  const isAlsoAt = (key: BrewFieldKey) =>
    ALSO_AT[key]?.place === place && ALSO_AT[key].when(facts, shown);
  return shown.filter(
    (key) =>
      !isLeftOut(key, facts) &&
      (placeOf(key, shown, facts) === place || isAlsoAt(key)),
  );
}

const UNTIL_DONE: readonly BrewCard[] = [
  'changed',
  'offer',
  'grindInWords',
  'recipe',
  'beans',
  'brewing',
  'measuring',
  'grinding',
  'equipment',
  'result',
  'rating',
  'adjust',
];

const WHEN_DONE: readonly BrewCard[] = [
  'changed',
  'rating',
  'graph',
  'result',
  'recipe',
  'beans',
  'brewing',
  'measuring',
  'grinding',
  'equipment',
  'adjust',
];

/** A card with its fields; one can be there without any. */
export interface CardOfFields {
  readonly card: BrewCard;
  readonly fields: readonly BrewFieldKey[];
}

/** The cards of a form in their fixed order, without those that have nothing in them. */
export function cardsOf(
  shown: readonly BrewFieldKey[],
  facts: CardFacts,
): CardOfFields[] {
  const isFilled = (card: BrewCard) =>
    card === 'beans' ? facts.severalBeans : facts.filled.has(card);
  return (facts.done ? WHEN_DONE : UNTIL_DONE)
    .filter((card) => !(facts.stored && card === 'measuring'))
    .map((card) => ({ card, fields: fieldsAt(card, shown, facts) }))
    .filter(({ card, fields }) => fields.length > 0 || isFilled(card));
}

/** Fields to choose from, under the heading of a card. */
export interface FieldGroup {
  readonly card: BrewCard;
  readonly rows: readonly BrewFieldRow[];
}

const HEADINGS: readonly BrewCard[] = [
  'grinding',
  'brewing',
  'equipment',
  'measuring',
  'result',
  'rating',
];

/**
 * The fields that can be switched on and off, by the cards of the form and in its order;
 * bean and method stand below none of them, as they are always there. `inForm` says what
 * the brew has: a method or a grinder can lack a field that is switched on.
 */
export function fieldGroups(
  rows: readonly BrewFieldRow[],
  shown: readonly BrewFieldKey[],
  stored: StoredBrewOrder,
): FieldGroup[] {
  const headingOf = ({ key }: BrewFieldRow) =>
    BREW_FIELDS[key].chosenUnder ?? BREW_FIELDS[key].before;
  const order = inOrder(stored);
  const sorted = sortBy(rows, ({ key }) => order.indexOf(key));
  return HEADINGS.map((card) => ({
    card,
    rows: sorted
      .filter((row) => !row.formLocked && headingOf(row) === card)
      .map((row) => ({ ...row, inForm: shown.includes(row.key) })),
  }));
}

const LABELS = new OrderBrewParameter();

/** The key of the text that names a field. */
export function fieldLabel(key: BrewFieldKey): string {
  const field = BREW_FIELDS[key];
  return field.kind === 'computed' ? field.label : LABELS.getLabel(key);
}

/**
 * Names of the form for fields whose own has the unit in it, asks for a yes or no, or is so
 * long in German that it has to say where it breaks.
 */
const NAMES_IN_BOX: Readonly<Partial<Record<BrewFieldKey, string>>> = {
  grind_weight: 'BREW_CARD_GRIND_WEIGHT',
  bean_weight_in: 'BREW_CARD_BEAN_WEIGHT_IN',
  mill_speed: 'BREW_FIELD.MILL_SPEED',
  mill_feed: 'BREW_FIELD.MILL_FEED',
  calculated_coffee_brew_time: 'BREW_FIELD.COFFEE_BREW_TIME',
  tds: 'BREW_CARD_TDS',
  calculated_extraction_yield: 'BREW_CARD_EXTRACTION_YIELD',
  set_custom_brew_time: 'BREW_CREATION_DATE',
};

/** The key of the name of a field where its unit stands beside the value. */
export function boxLabel(key: BrewFieldKey): string {
  return NAMES_IN_BOX[key] ?? fieldLabel(key);
}
