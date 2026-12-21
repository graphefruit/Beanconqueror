import { computed } from '@angular/core';

import { ReorderMove } from '../../../components/reorder-buttons/reorder-buttons.component';
import { HOME_CARDS, HomeCardId } from '../../../stores/home/home-rules';
import {
  cardOrder,
  CardPlace,
  cardsSetting,
  moveCard,
  STATISTIC_CARDS,
  StatisticPageId,
  switchCard,
} from '../../../stores/statistics/statistic-card-rules';
import { SettingsEditor } from '../../settings/settings-editor';
import { CARD_TITLES } from '../statistic-view';

/** A page whose cards are customized: one of the statistics, or Home. */
export type CustomizedPage = StatisticPageId | 'home';

/** The names of the blocks of Home and, below some, when they show. */
const HOME_CARD_TEXTS: Readonly<
  Record<HomeCardId, { readonly title: string; readonly hint?: string }>
> = {
  'home.recap': {
    title: 'UNWRAPPED.BUTTON.TITLE',
    hint: 'HOME_CARD_RECAP_HINT',
  },
  'home.repeat': { title: 'REPEAT' },
  'home.last': { title: 'PAGE_HOME_LAST_BREWS' },
  'home.low': { title: 'HOME_ALMOST_EMPTY', hint: 'HOME_CARD_LOW_HINT' },
  'home.stats': { title: 'NAV_STATISTICS', hint: 'HOME_CARD_STATS_HINT' },
};

/** The cards of `page` in the order of the app. */
export function cardsOf(page: CustomizedPage): readonly string[] {
  return page === 'home' ? HOME_CARDS : STATISTIC_CARDS[page];
}

/** The translation keys of the name of a card and of the line below it. */
export function cardTexts(id: string): {
  readonly title: string;
  readonly hint?: string;
} {
  return (
    HOME_CARD_TEXTS[id as HomeCardId] ?? {
      title: CARD_TITLES[id as keyof typeof CARD_TITLES],
    }
  );
}

/**
 * The cards of a statistic page or of Home in their order, switched and
 * moved in the settings at once. The page and the sheet of a card each
 * build one, so the sheet changes its card without reaching into the page.
 *
 * Built in an injection context.
 */
export function statisticCardList(
  page: () => CustomizedPage,
  editor = new SettingsEditor(),
) {
  const order = computed(() =>
    cardOrder(editor.settings().statistics.cards, cardsOf(page())),
  );
  // The cards of this page, all with their places; other pages keep theirs.
  const save = (next: readonly CardPlace[]) =>
    editor.change({ statistics: { cards: cardsSetting(next) } });
  return {
    order,
    switchCard: (key: string, on: boolean) =>
      save(switchCard(order(), key, on)),
    move: ({ from, to }: ReorderMove) => save(moveCard(order(), from, to)),
  };
}
