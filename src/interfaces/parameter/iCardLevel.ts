/**
 * The views of a list card, shared by the brew and the bean card: compact
 * within standard within detailed. Each value stands in one group, the
 * views or "not on the card". The rules are in `card-level-rules.ts`.
 */
export type CardLevel = 'compact' | 'standard' | 'detailed';
export type CardGroup = CardLevel | 'none';

/** A value in the editor of the views. */
export interface CardLevelRow<K extends string> {
  readonly key: K;
  /** Out of the form: keeps its group, not shown, not counted. */
  readonly inForm: boolean;
  /** A fixed place on the card: it cannot be moved. */
  readonly placed: boolean;
}

/** A group in the editor of the views, its values in the order of the card. */
export interface CardLevelSection<K extends string> {
  readonly group: CardGroup;
  readonly rows: readonly CardLevelRow<K>[];
  /** The values the view shows, those of the smaller views with them. */
  readonly count: number;
  readonly max: number | undefined;
  /** No other value can come into this view. */
  readonly full: boolean;
}
