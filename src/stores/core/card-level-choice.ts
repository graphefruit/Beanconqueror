import { Signal, signal, WritableSignal } from '@angular/core';

import { CardLevel, cardLevelOf } from './card-level-rules';

/** The lists with a choice of view. */
export type CardList = 'BREWS' | 'BEANS';

/**
 * The view of a list on a device that chose none: a brew is chosen by its
 * recipe, a bean by name, age and rest.
 */
const FIRST_LEVEL: Readonly<Record<CardList, CardLevel>> = {
  BREWS: 'standard',
  BEANS: 'compact',
};

/**
 * The view chosen for one list. Kept in the web storage of this device only,
 * outside the app database, so no backup, export or sync carries it; where
 * that storage fails the list shows its first view.
 */
export class CardLevelChoice {
  private readonly key: string;
  private readonly chosen: WritableSignal<CardLevel>;
  public readonly level: Signal<CardLevel>;

  public constructor(list: CardList) {
    this.key = `CARD_LEVEL_${list}`;
    this.chosen = signal(FIRST_LEVEL[list]);
    this.level = this.chosen.asReadonly();
    try {
      this.chosen.set(
        cardLevelOf(localStorage.getItem(this.key), FIRST_LEVEL[list]),
      );
    } catch {
      // Without a stored view the list shows its first one.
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
