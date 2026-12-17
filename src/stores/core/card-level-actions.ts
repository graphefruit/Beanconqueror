import { DestroyRef, inject, Signal } from '@angular/core';

import {
  CARD_GROUP_CHOICE_NAMES,
  CARD_GROUP_NAMES,
  CardGroup,
  CardLevel,
  cardLevelBelow,
  CardLevelMove,
  CardLevelName,
  CardLevelSection,
} from '../../interfaces/parameter/iCardLevel';
import { Announcer } from '../../services/a11y/announcer.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIAlert } from '../../services/uiAlert';
import { UIToast } from '../../services/uiToast';
import {
  cardLevelAllowed,
  CardLevelChange,
  cardLevelDown,
  cardLevelLowered,
  cardLevelsBack,
  CardLevelSource,
  moveCardValue,
  setCardLevel,
} from './card-level-rules';
import { pluralKey } from './plural-key';

/** A change of the views, worked out from the views as they are when it is stored. */
export type CardLevelMake<K extends string> = (
  source: CardLevelSource<K>,
) => CardLevelChange<K> | undefined;

/** The card whose views the actions change: the brew or the bean card. */
export interface CardLevelHost<K extends string> {
  readonly source: Signal<CardLevelSource<K>>;
  readonly sections: Signal<readonly CardLevelSection<K>[]>;
  readonly names: Signal<ReadonlyMap<K, CardLevelName>>;
  /**
   * Stores the change `make` gives for the views as stored then, so a change
   * that could not be stored is not written with the next one. Resolves
   * whether it was stored; false also when there is nothing to change.
   */
  write(make: CardLevelMake<K>): Promise<boolean>;
  /** The heading of a view takes the focus. */
  focusHead(group: CardGroup): void;
  /**
   * The next change takes own fields and says so with a toast of its own,
   * whose "Undo" takes it back too (a method that follows the template).
   */
  takesOwnFields?(): boolean;
}

/** What the list of the views and the sheet of a value do, for every card. */
export interface CardLevelActions<K extends string> {
  readonly sections: Signal<readonly CardLevelSection<K>[]>;
  readonly names: Signal<ReadonlyMap<K, CardLevelName>>;
  allowed(key: K, to: CardGroup): boolean;
  /** The value goes to `to`; said with its new place. */
  choose(key: K, to: CardGroup): Promise<void>;
  /** "Up" and "Down", which say the new place themselves. */
  move(key: K, by: number): Promise<void>;
  drag(move: CardLevelMove<K>): void;
  /**
   * "All one level down": the shown values of `level` go one group down,
   * the focus to its heading, and a toast says how many and offers "Undo",
   * which takes back only those values. Detailed asks first, as its values
   * leave the card.
   */
  lower(level: CardLevel): Promise<void>;
}

type Store<K extends string> = (make: CardLevelMake<K>) => Promise<boolean>;

/** Below detailed the values leave the card, so that is asked first. */
async function removeAllConfirmed(
  uiAlert: UIAlert,
  t: ReturnType<typeof appText>,
): Promise<boolean> {
  const answer = await uiAlert.showConfirmWithYesNoTranslation(
    'CARD_LEVEL_REMOVE_ALL_QUESTION',
    'CARD_LEVEL_REMOVE_ALL_TITLE',
    'CARD_LEVEL_REMOVE_ALL_YES',
    'CANCEL',
    true,
    { from: t(CARD_GROUP_NAMES.detailed), to: t(CARD_GROUP_NAMES.none) },
  );
  return answer === 'YES';
}

/**
 * "All one level down" of `level`, with its toast and "Undo"; the values it
 * moves are read when the change is written, after the ones before it.
 */
function lowerLevel<K extends string>(
  host: CardLevelHost<K>,
  store: Store<K>,
): (level: CardLevel) => Promise<void> {
  const uiToast = inject(UIToast);
  const uiAlert = inject(UIAlert);
  const destroyRef = inject(DestroyRef);
  const t = appText();
  const language = appLanguage();
  return async (level) => {
    if (level === 'detailed' && !(await removeAllConfirmed(uiAlert, t))) {
      return;
    }
    let before: CardLevelSource<K> | undefined;
    let lowered: K[] = [];
    const ownToast = host.takesOwnFields?.() ?? false;
    host.focusHead(level);
    const stored = await store((source) => {
      before = source;
      lowered = cardLevelLowered(source, level);
      return cardLevelDown(source, level);
    });
    const was = before;
    if (!stored || ownToast || !was) {
      return;
    }
    const undo = await uiToast.showUndoToast(
      pluralKey('CARD_LEVEL_MOVED', lowered.length, language()),
      {
        count: String(lowered.length),
        level: t(CARD_GROUP_NAMES[cardLevelBelow(level)]),
      },
      { until: destroyRef },
    );
    if (
      undo &&
      (await store((source) => cardLevelsBack(source, was, lowered)))
    ) {
      uiToast.announceUndone();
      host.focusHead(level);
    }
  };
}

/**
 * The actions of the editor of the views of a card. The changes are stored
 * one after the other, each worked out from the views stored by then.
 * Built in an injection context.
 */
export function cardLevelActions<K extends string>(
  host: CardLevelHost<K>,
): CardLevelActions<K> {
  const announcer = inject(Announcer);
  const t = appText();
  let writing: Promise<unknown> = Promise.resolve();

  // A write that throws counts as not stored; its message comes from the host.
  const store: Store<K> = (make) => {
    const written = writing.then(() => host.write(make)).catch(() => false);
    writing = written;
    return written;
  };

  const move = async (key: K, by: number): Promise<void> => {
    await store((source) => moveCardValue(source, key, by));
  };

  return {
    sections: host.sections,
    names: host.names,
    allowed: (key, to) => cardLevelAllowed(host.source(), key, to),
    choose: async (key, to) => {
      if (await store((source) => setCardLevel(source, key, to))) {
        announcer.announce(
          t('CARD_LEVEL_CHOSEN', {
            name: host.names().get(key)?.name ?? key,
            choice: t(CARD_GROUP_CHOICE_NAMES[to]),
          }),
        );
      }
    },
    move,
    drag: ({ key, by }) => void move(key, by),
    lower: lowerLevel(host, store),
  };
}
