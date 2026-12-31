import { inject, Injector, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { listText } from '../stores/core/list-text';
import { SETUP_NAMES, SetupStep } from '../stores/home/home-rules';
import { UIAlert } from './uiAlert';
import { UIBeanHelper } from './uiBeanHelper';
import { UIMillHelper } from './uiMillHelper';
import { UIPreparationHelper } from './uiPreparationHelper';

/** The button that leads to the form of a step. */
const ADDS: Readonly<Record<SetupStep, string>> = {
  bean: 'ADD_BEAN',
  preparation: 'ADD_PREPARATION',
  mill: 'ADD_MILL',
};

/** Leads to what a new brew still needs: an open bean, preparation or grinder. */
@Service()
export class BrewSetup {
  // The helpers are made only when a form is opened: this one is there from the start of the app.
  private readonly injector = inject(Injector);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);

  private isAsked = false;

  /** Names all that is missing, and opens the form of the first once the user agrees. */
  public async ask(missing: readonly SetupStep[]): Promise<void> {
    // Else each tag or link in a row would put one more question above the last one.
    if (this.isAsked) {
      return;
    }
    this.isAsked = true;
    try {
      const names = missing.map(
        (step) => this.translate.instant(SETUP_NAMES[step]) as string,
      );
      const language = this.translate.getCurrentLang() ?? 'en';
      const answer = await this.uiAlert.showConfirmWithYesNoTranslation(
        'BREW_NEEDS',
        'HOME_MISSING',
        ADDS[missing[0]],
        'CANCEL',
        true,
        { steps: listText(names, language) },
      );
      if (answer === 'YES') {
        await this.add(missing[0]);
      }
    } finally {
      this.isAsked = false;
    }
  }

  /** Opens the form of a step at once. */
  public async add(step: SetupStep): Promise<void> {
    switch (step) {
      case 'bean':
        return this.injector.get(UIBeanHelper).addBean();
      case 'preparation':
        return this.injector.get(UIPreparationHelper).addPreparation();
      case 'mill':
        return this.injector.get(UIMillHelper).addMill();
    }
  }
}
