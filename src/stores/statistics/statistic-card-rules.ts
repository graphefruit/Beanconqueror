import { StatisticBeanScope } from '../../interfaces/settings/iStatisticsSettings';

/** The five pages of the statistics, also the last part of their route. */
export type StatisticPageId = 'general' | 'brews' | 'beans' | 'preps' | 'mills';

export const STATISTIC_PAGES: readonly StatisticPageId[] = [
  'general',
  'brews',
  'beans',
  'preps',
  'mills',
];

/**
 * The cards of each page in the order of the app. The ids are stored in
 * `statistics.cards` and are never renamed; a card belongs to its page.
 */
export const STATISTIC_CARDS = {
  general: [
    'general.mills',
    'general.preparations',
    'general.ground',
    'general.money',
    'general.cups',
    'general.quantity',
    'general.time',
    'general.photos',
  ],
  brews: ['brews.total', 'brews.perDay', 'brews.quantity'],
  beans: [
    'beans.country',
    'beans.processing',
    'beans.roaster',
    'beans.ratingByCountry',
  ],
  preps: ['preps.usage', 'preps.timeline'],
  mills: ['mills.ground', 'mills.timeline'],
} as const satisfies Record<StatisticPageId, readonly string[]>;

export type StatisticCardId = (typeof STATISTIC_CARDS)[StatisticPageId][number];

/** A card as `statistics.cards` stores it: its place from 1, and whether it shows. */
export interface StoredCard {
  readonly pos?: number;
  readonly on?: boolean;
}

export type StoredCards = Readonly<Record<string, StoredCard | undefined>>;

/** A card of a page in its place, shown or not. */
export interface CardPlace<T extends string = string> {
  readonly id: T;
  readonly on: boolean;
}

export function isStatisticPage(
  value: string | null | undefined,
): value is StatisticPageId {
  return (STATISTIC_PAGES as readonly (string | null | undefined)[]).includes(
    value,
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The cards of a page (`known`, in the order of the app) as the user set
 * them: in their saved places, shown unless switched off. Saved ids the app
 * does not know (a later version, another page) are left out; a card without
 * a usable place, e.g. one new since the setting was saved, follows at the
 * end, shown. Without a setting every card shows in the order of the app.
 */
export function cardOrder<T extends string>(
  saved: StoredCards | undefined,
  known: readonly T[],
): CardPlace<T>[] {
  const cards = isObject(saved) ? saved : {};
  const placed: { id: T; on: boolean; pos: number; index: number }[] = [];
  const rest: CardPlace<T>[] = [];
  known.forEach((id, index) => {
    const card = cards[id];
    const on = !isObject(card) || card['on'] !== false;
    const pos = isObject(card) ? card['pos'] : undefined;
    if (typeof pos === 'number' && Number.isFinite(pos)) {
      placed.push({ id, on, pos, index });
    } else {
      rest.push({ id, on });
    }
  });
  placed.sort((a, b) => a.pos - b.pos || a.index - b.index);
  return [...placed.map(({ id, on }) => ({ id, on })), ...rest];
}

/** The order with the card at `from` moved to `to`; beyond either end it stays. */
export function moveCard<T extends CardPlace>(
  order: readonly T[],
  from: number,
  to: number,
): T[] {
  const moved = [...order];
  if (
    from < 0 ||
    to < 0 ||
    from >= order.length ||
    to >= order.length ||
    from === to
  ) {
    return moved;
  }
  const [card] = moved.splice(from, 1);
  moved.splice(to, 0, card);
  return moved;
}

/** The order with card `id` shown or not. */
export function switchCard<T extends CardPlace>(
  order: readonly T[],
  id: string,
  on: boolean,
): T[] {
  return order.map((card) => (card.id === id ? { ...card, on } : card));
}

/** The ids of the cards that show, in their order. */
export function shownCards<T extends string>(
  order: readonly CardPlace<T>[],
): T[] {
  return order.filter((card) => card.on).map((card) => card.id);
}

/**
 * What `statistics.cards` stores for the cards of one page: each with its
 * place from 1. Written for all cards of the page at once, so the places
 * never collide; the cards of the other pages keep theirs.
 */
export function cardsSetting(
  order: readonly CardPlace[],
): Record<string, { pos: number; on: boolean }> {
  return Object.fromEntries(
    order.map((card, index) => [card.id, { pos: index + 1, on: card.on }]),
  );
}

/** Which beans the page Beans counts; anything but 'active' is the period. */
export function beanScopeOf(statistics: {
  readonly bean_scope?: string;
}): StatisticBeanScope {
  return statistics.bean_scope === 'active' ? 'active' : 'range';
}
