import type { BrewCard, BrewFieldKey } from './brew-fields';

/** The heading of a card: the key of its text, and the sign before it. */
export interface CardHead {
  readonly title: string;
  readonly icon: string;
}

/** Those of the cards that hold fields to choose; what else has a heading gets its row here. */
export const CARD_HEADS: Readonly<Partial<Record<BrewCard, CardHead>>> = {
  beans: {
    title: 'BREW_HEAD.MADE_WITH',
    icon: 'beanconqueror-nodo-coffee-bean',
  },
  recipe: {
    title: 'BREW_DETAIL_GROUP_RECIPE',
    icon: 'beanconqueror-nodo-droplet',
  },
  grinding: {
    title: 'BREW_DETAIL_GROUP_GRIND',
    icon: 'beanconqueror-nodo-coffee-grinder',
  },
  brewing: {
    title: 'SETTINGS_GROUP.BREWING',
    icon: 'beanconqueror-nodo-coffee-maker',
  },
  equipment: {
    title: 'BREW_DETAIL_GROUP_EQUIPMENT',
    icon: 'beanconqueror-nodo-water-jug',
  },
  measuring: {
    title: 'DEVICES.SECTION.MEASURING',
    icon: 'beanconqueror-nodo-stopwatch',
  },
  result: {
    title: 'BREW_DETAIL_GROUP_RESULT',
    icon: 'beanconqueror-nodo-coffee',
  },
  rating: { title: 'BREW_DATA_RATING', icon: 'document-text-outline' },
};

/** The heading of a card with these fields; undefined for a card that has none. */
export function cardHead(
  card: BrewCard,
  fields: readonly BrewFieldKey[],
): CardHead | undefined {
  const head = CARD_HEADS[card];
  return card === 'rating' && !fields.includes('rating')
    ? { ...head, title: 'BREW_DATA_NOTES' }
    : head;
}
