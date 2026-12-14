import { computed, inject, Signal } from '@angular/core';
import { Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import {
  CARD_GROUP_NAMES,
  CARD_LEVELS,
  CardLevel,
} from '../../interfaces/parameter/iCardLevel';
import { focusWhenShown } from '../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { CardLevelChoice, CardList } from '../../stores/core/card-level-choice';
import { cardLevelHint } from '../../stores/core/card-level-rules';
import {
  ChoiceLink,
  ChoiceOption,
  ChoiceSheetComponent,
  CHOSEN_ROLE,
  LINK_ROLE,
} from '../ui/choice-sheet/choice-sheet.component';
import { openSheet } from '../ui/sheet/open-sheet';

/** Where "Edit views" of a list leads. */
export interface CardLevelEdit {
  readonly link: ChoiceLink;
  readonly url: string;
}

export interface CardViewSheet {
  /** The view the cards of the list show. */
  readonly level: Signal<CardLevel>;
  /** "View: Standard", the name of the button that opens the sheet. */
  readonly label: Signal<string>;
  /**
   * Opens the sheet "View" from the button `event` was on: the three views,
   * each with the names (label keys) of the values a card shows in it, and
   * the row to edit them. Focus returns to the button, which names the view.
   */
  open(
    names: (level: CardLevel) => readonly string[],
    event: Event,
  ): Promise<void>;
}

/**
 * The choice of view of a list's cards with its sheet, kept on this device.
 * Call in an injection context.
 */
export function injectCardViewSheet(
  list: CardList,
  edit: CardLevelEdit,
): CardViewSheet {
  const modalController = inject(ModalController);
  const tabletLayout = inject(TabletLayoutService);
  const router = inject(Router);
  const t = appText();
  const language = appLanguage();
  const choice = new CardLevelChoice(list);
  const label = computed(() =>
    t('CARD_LEVEL_BUTTON', { level: t(CARD_GROUP_NAMES[choice.level()]) }),
  );

  const hintOf = (level: CardLevel, names: readonly string[]): string => {
    const hint = cardLevelHint(
      level,
      names.map((name) => t(name)),
      language(),
    );
    return t(hint.key, hint.params);
  };

  const options = (
    names: (level: CardLevel) => readonly string[],
  ): ChoiceOption<CardLevel>[] =>
    CARD_LEVELS.map((level) => ({
      value: level,
      label: CARD_GROUP_NAMES[level],
      hint: hintOf(level, names(level)),
    }));

  return {
    level: choice.level,
    label,
    open: async (names, event) => {
      const button = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        'ion-button, button',
      );
      const { data, role } = await openSheet<CardLevel>(modalController, {
        component: ChoiceSheetComponent,
        props: {
          title: t('VIEW'),
          options: options(names),
          value: choice.level(),
          link: edit.link,
        },
        tablet: tabletLayout.tablet(),
      });
      if (role === LINK_ROLE) {
        await router.navigateByUrl(edit.url);
        return;
      }
      if (role === CHOSEN_ROLE && data) {
        choice.choose(data);
      }
      // Its name now says the view: heard when the focus is back on it.
      focusWhenShown(button);
    },
  };
}
