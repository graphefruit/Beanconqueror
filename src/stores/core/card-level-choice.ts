import { signal } from '@angular/core';

import { CardLevel, cardLevelOf } from './card-level-rules';

/** The lists with a choice of view. */
export type CardList = 'BREWS' | 'BEANS';

/**
 * The view chosen for one list. Kept in the web storage of this device only,
 * outside the app database, so no backup, export or sync carries it; where
 * that storage fails the list shows the standard view.
 */
export class CardLevelChoice {
  private readonly key: string;
  private readonly chosen = signal<CardLevel>('standard');
  public readonly level = this.chosen.asReadonly();

  public constructor(list: CardList) {
    this.key = `CARD_LEVEL_${list}`;
    try {
      this.chosen.set(cardLevelOf(localStorage.getItem(this.key)));
    } catch {
      // Without a stored view the list shows the standard one.
    }
  }

  public choose(level: CardLevel): void {
    this.chosen.set(level);
    try {
      localStorage.setItem(this.key, level);
    } catch {
      // Kept for this visit of the list only.
    }
  }
}
