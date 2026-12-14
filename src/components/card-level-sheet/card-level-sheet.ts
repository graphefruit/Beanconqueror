import { computed, inject, Signal } from '@angular/core';
import { Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { Announcer } from '../../services/a11y/announcer.service';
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

/** Where "Edit views" of a list leads. */
export interface CardLevelEdit {
  readonly link: ChoiceLink;
  readonly url: string;
}

export interface CardLevelSheet {
  /** The view the cards of the list show. */
  readonly level: Signal<CardLevel>;
  /** "View: Standard", the name of the button that opens the sheet. */
  readonly label: Signal<string>;
  /**
   * Opens the sheet "View": the three views, each with the `names` of the
   * values a card shows in it, and the row to edit them. Focus returns to
   * `button`; a chosen view is announced.
   */
  open(
    names: (level: CardLevel) => readonly string[],
    button: HTMLElement | null,
  ): Promise<void>;
}

/** The live region key, so a quick second choice replaces the first. */
const ANNOUNCE_KEY = 'card-level';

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
  const announcer = inject(Announcer);
  const router = inject(Router);
  const t = appText();
  const language = appLanguage();
  const choice = new CardLevelChoice(list);
  const label = computed(() =>
    t('CARD_LEVEL_BUTTON', { level: t(CARD_LEVEL_NAMES[choice.level()]) }),
  );

  const options = (
    names: (level: CardLevel) => readonly string[],
  ): ChoiceOption<CardLevel>[] =>
    CARD_LEVELS.map((level) => {
      const hint = cardLevelHint(level, names(level), language());
      return {
        value: level,
        label: CARD_LEVEL_NAMES[level],
        hint: t(hint.key, hint.params),
      };
    });

  return {
    level: choice.level,
    label,
    open: async (names, button) => {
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
      focusWhenShown(button);
      if (role === CHOSEN_ROLE && data) {
        choice.choose(data);
        announcer.announce(label(), 'polite', ANNOUNCE_KEY);
      }
    },
  };
}
