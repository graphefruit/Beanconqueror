import { CARD_HEADS } from '../../../../stores/brews/brew-card-heads';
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
}

/** The cards of the form in their order. `views` are those of all fields that the brew has. */
export function cardViews(
  views: ReadonlyMap<BrewFieldKey, FieldView>,
  facts: Omit<CardFacts, 'hasValue'>,
): CardView[] {
  const cards = cardsOf([...views.keys()], {
    ...facts,
    hasValue: (key) => !!views.get(key)?.text,
  });
  return cards.map(({ card, fields }) => ({
    card,
    title: CARD_HEADS[card]?.title ?? '',
    icon: CARD_HEADS[card]?.icon ?? '',
    views: fields.map((field) => views.get(field)),
  }));
}
