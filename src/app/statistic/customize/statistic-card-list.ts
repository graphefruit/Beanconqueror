import { computed } from '@angular/core';

import { ReorderMove } from '../../../components/reorder-buttons/reorder-buttons.component';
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

/**
 * The cards of a statistic page in their order, switched and moved in the
 * settings at once. The page and the sheet of a card each build one, so the
 * sheet changes its card without reaching into the page.
 *
 * Built in an injection context.
 */
export function statisticCardList(
  page: () => StatisticPageId,
  editor = new SettingsEditor(),
) {
  const order = computed(() =>
    cardOrder(editor.settings().statistics.cards, STATISTIC_CARDS[page()]),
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
