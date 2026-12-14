import { computed, inject, Signal } from '@angular/core';
import { Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { focusWhenShown } from '../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { CardLevelChoice, CardList } from '../../stores/core/card-level-choice';
import {
  CARD_LEVEL_NAMES,
  CARD_LEVELS,
  CardLevel,
  cardLevelHint,
} from '../../stores/core/card-level-rules';
import {
  ChoiceLink,
  ChoiceOption,
  ChoiceSheetComponent,
  CHOSEN_ROLE,
  LINK_ROLE,
} from '../ui/choice-sheet/choice-sheet.component';
import { openSheet } from '../ui/sheet/open-sheet';

/** Where "Edit views" of a list leads, and whose values the lines name. */
export interface CardLevelEdit {
  readonly link: ChoiceLink;
  readonly url: string;
  /**
   * A key that frames each line, with the line as `hint`, when the values
   * are those of another set than the cards of the list show ("Template · …").
   */
  readonly hintFrame?: string;
}

export interface CardLevelSheet {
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
export function injectCardLevelSheet(
  list: CardList,
  edit: CardLevelEdit,
): CardLevelSheet {
  const modalController = inject(ModalController);
  const tabletLayout = inject(TabletLayoutService);
  const router = inject(Router);
  const t = appText();
  const language = appLanguage();
  const choice = new CardLevelChoice(list);
  const label = computed(() =>
    t('CARD_LEVEL_BUTTON', { level: t(CARD_LEVEL_NAMES[choice.level()]) }),
  );

  const hintOf = (level: CardLevel, names: readonly string[]): string => {
    const hint = cardLevelHint(
      level,
      names.map((name) => t(name)),
      language(),
    );
    const line = t(hint.key, hint.params);
    return edit.hintFrame ? t(edit.hintFrame, { hint: line }) : line;
  };

  const options = (
    names: (level: CardLevel) => readonly string[],
  ): ChoiceOption<CardLevel>[] =>
    CARD_LEVELS.map((level) => ({
      value: level,
      label: CARD_LEVEL_NAMES[level],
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
