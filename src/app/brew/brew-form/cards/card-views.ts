import { cardHead } from '../../../../stores/brews/brew-card-heads';
import {
  cardsOf,
  type CardFacts,
} from '../../../../stores/brews/brew-field-rules';
import type {
  BrewCard,
  BrewFieldKey,
} from '../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../stores/brews/field-view';

/** A card of the form with its fields as they are shown now. */
export interface CardView {
  readonly card: BrewCard;
  /** The key of its heading and the sign before it; '' for a card without one. */
  readonly title: string;
  readonly icon: string;
  readonly views: readonly FieldView[];
  /** Its last line leads to the units and the calculator of the amounts. */
  readonly endsWithUnits: boolean;
}

/** Whether there is a unit to choose for an amount now, or its calculator helps. */
export function offersUnits(
  views: ReadonlyMap<BrewFieldKey, FieldView>,
): boolean {
  return [...views.values()].some(({ tools }) => tools.includes('amounts'));
}

/** Those of the values worked out from others that there is something to show of. */
export function workedOutIn(
  views: ReadonlyMap<BrewFieldKey, FieldView>,
): BrewFieldKey[] {
  return [...views.values()]
    .filter(({ from, text }) => from === 'computed' && text !== '')
    .map(({ key }) => key);
}

/** What decides where the fields stand; `workedOut` are the values with a box, see `hasValue()`. */
type PlacingFacts = Omit<CardFacts, 'hasValue'> & {
  readonly workedOut: readonly BrewFieldKey[];
  /** See `offersUnits()`. */
  readonly offersUnits: boolean;
};

/** Where the results stand, the first one that is there. */
const RESULTS: readonly BrewCard[] = ['graph', 'result'];

/** The cards of the form in their order. `views` are those of all fields that the brew has. */
export function cardViews(
  views: ReadonlyMap<BrewFieldKey, FieldView>,
  { workedOut, offersUnits, ...facts }: PlacingFacts,
): CardView[] {
  const cards = cardsOf([...views.keys()], {
    ...facts,
    hasValue: (key) => workedOut.includes(key),
  });
  // The amounts can stand on the plate alone, so it goes with the results and not with them.
  const last = RESULTS.find((one) => cards.some(({ card }) => card === one));
  return cards.map(({ card, fields }) => ({
    card,
    title: cardHead(card, fields)?.title ?? '',
    icon: cardHead(card, fields)?.icon ?? '',
    views: fields.map((field) => views.get(field)),
    endsWithUnits: offersUnits && card === last,
  }));
}
