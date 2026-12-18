/**
 * The views of a list card, shared by the brew and the bean card: compact
 * within standard within detailed. Each value stands in one group, the
 * views or "not on the card". The rules are in `card-level-rules.ts`.
 */
export type CardLevel = 'compact' | 'standard' | 'detailed';
export type CardGroup = CardLevel | 'none';

/** The groups from the smallest view on. */
export const CARD_GROUPS: readonly CardGroup[] = [
  'compact',
  'standard',
  'detailed',
  'none',
];

/** The views of a list card, smallest first. */
export const CARD_LEVELS: readonly CardLevel[] = [
  'compact',
  'standard',
  'detailed',
];

/** The name of each group, a key of the translations. */
export const CARD_GROUP_NAMES: Readonly<Record<CardGroup, string>> = {
  compact: 'CARD_LEVEL_COMPACT',
  standard: 'CARD_LEVEL_STANDARD',
  detailed: 'CARD_LEVEL_DETAILED',
  none: 'CARD_LEVEL_NONE',
};

/** Where a value of each group shows, as the sheet of a value offers it. */
export const CARD_GROUP_CHOICE_NAMES: Readonly<Record<CardGroup, string>> = {
  compact: 'CARD_LEVEL_FROM_COMPACT',
  standard: 'CARD_LEVEL_FROM_STANDARD',
  detailed: 'CARD_LEVEL_ONLY_DETAILED',
  none: 'CARD_LEVEL_NONE',
};

/** How a value of the card is named in the editor, translated. */
export interface CardLevelName {
  readonly name: string;
  /** Said below the name, e.g. what the value needs. */
  readonly hint?: string;
}

/** A value moved by dragging, `by` places among the values of its group. */
export interface CardLevelMove<K extends string> {
  readonly key: K;
  readonly by: number;
}

/** Where "all" of `from` goes: one group down, from off the card into detailed. */
export function cardLevelAllTo(from: CardGroup): CardGroup {
  return from === 'none'
    ? 'detailed'
    : CARD_GROUPS[CARD_GROUPS.indexOf(from) + 1];
}

/** A value in the editor of the views. */
export interface CardLevelRow<K extends string> {
  readonly key: K;
  /** Out of the form: not shown on the card, but keeps its group and counts. */
  readonly inForm: boolean;
  /** A fixed place on the card: it cannot be moved. */
  readonly placed: boolean;
}

/** A group in the editor of the views, its values in the order of the card. */
export interface CardLevelSection<K extends string> {
  readonly group: CardGroup;
  readonly rows: readonly CardLevelRow<K>[];
  /** Its own values, as many as its rows. */
  readonly count: number;
  /** The limit of its own values; the smaller views have their own. */
  readonly max: number | undefined;
  /** No other value can come into this view. */
  readonly full: boolean;
  /** The note of a view over its limit, from before the limit: a text key and its numbers. */
  readonly over?: {
    readonly key: string;
    readonly params: Readonly<Record<string, number>>;
  };
}
