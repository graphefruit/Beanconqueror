/** An action of an equipment card, menu or detail, by its role `R`. */
export interface ActionEntry<R> {
  readonly role: R;
  readonly translationKey: string;
  readonly icon: string;
  /** Shown at the end of the row: the brews. */
  readonly count?: number;
  /** Deleting: drawn in the accent. */
  readonly danger?: true;
}
