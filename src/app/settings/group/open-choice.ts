import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import {
  ChoiceOption,
  ChoiceSheetComponent,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { STEPPER_VALUE_KEY } from '../../../components/ui/stepper/stepper.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';

export type OpenChoice = <T>(
  title: string,
  options: readonly ChoiceOption<T>[],
  value: T,
) => Promise<T | undefined>;

/**
 * Opens the choice of a choice row: a sheet as high as its content on a
 * phone, a centred dialog on a tablet (W14). Resolves the chosen value, or
 * undefined when the sheet was closed without one. Call in an injection
 * context.
 */
export function openChoice(): OpenChoice {
  const modalCtrl = inject(ModalController);
  const tabletLayout = inject(TabletLayoutService);
  return (title, options, value) =>
    openChosen(modalCtrl, tabletLayout.tablet(), ChoiceSheetComponent, {
      title,
      options,
      value,
    });
}

/**
 * Says the value a stepper was set to through the one live region; a newer
 * value replaces one still waiting. Call in an injection context.
 */
export function announceStep(): (message: string) => void {
  const announcer = inject(Announcer);
  return (message) => {
    announcer.announce(message, 'polite', STEPPER_VALUE_KEY);
  };
}
