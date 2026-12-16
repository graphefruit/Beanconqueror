import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analyticsOutline,
  listOutline,
  pencilOutline,
  shareSocialOutline,
  trashOutline,
  trophy,
  trophyOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { BrewShareComponent } from '../../components/brew-share/brew-share.component';
import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { BrewBeanNames } from '../../services/brewBeanNames/brew-bean-names';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { brewMenu } from '../../stores/brews/brew-action-rules';
import { BrewActionRunner } from '../../stores/brews/brew-action-runner';
import { brewWhen } from '../../stores/brews/brew-card-rules';
import { brewFieldVisible } from '../../stores/brews/brew-visibility-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

/**
 * The sheet "More actions" of a brew card (V5 T2), of "…" and of a long
 * press on the card, and what an entry or a button of the card does.
 */
@Service()
export class BrewMenu {
  private readonly runner = inject(BrewActionRunner);
  private readonly settings = inject(SettingsStore).settings;
  private readonly beanNames = inject(BrewBeanNames);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);

  public constructor() {
    // The icons of the sheet not drawn by the app's own set (brew-action-rules).
    addIcons({
      analyticsOutline,
      listOutline,
      pencilOutline,
      shareSocialOutline,
      trashOutline,
      trophy,
      trophyOutline,
    });
  }

  /** The name of a brew: its beans, or "Brew" without one. */
  public nameOf(brew: Brew): string {
    return (
      this.beanNames.view(brew).name ||
      (this.translate.instant('BREW_CARD_NO_BEAN') as string)
    );
  }

  /** "Today · 08:14", "4. Dez. · 17:05". */
  public whenOf(brew: Brew): string {
    return this.whenParts(brew).join(' · ');
  }

  /** "Today · 08:14", "4. Dezember · 17:05": as a screen reader says it. */
  public whenSaid(brew: Brew): string {
    const { said, time } = this.when(brew);
    return `${said} · ${time}`;
  }

  /** Date and time of `brew`, apart: ["Today", "08:14"]. */
  public whenParts(brew: Brew): readonly string[] {
    const { date, time } = this.when(brew);
    return [date, time];
  }

  private when(brew: Brew) {
    return brewWhen(
      brew.config.unix_timestamp,
      (key, params) => this.translate.instant(key, params) as string,
    );
  }

  /** Shows the sheet of `brew`; the role of the entry picked. */
  public async pick(brew: Brew): Promise<BREW_ACTION | undefined> {
    this.runner.trackMenu();
    const settings = this.settings();
    const preparation = brew.getPreparation();
    const groups = sheetGroupsOf(
      brewMenu(brew, {
        settings,
        ratingVisible: brewFieldVisible(
          settings.manage_parameters.rating,
          preparation.manage_parameters.rating,
          preparation.use_custom_parameters,
        ),
        archived: brew.isArchived(),
      }),
      String,
    );
    return (await ActionSheetComponent.pick(this.modalController, {
      id: 'brew-actions',
      title: this.nameOf(brew),
      subtitle: this.whenParts(brew),
      subtitleSaid: this.whenSaid(brew),
      groups: signal(groups),
      tablet: this.tabletLayout.tablet(),
    })) as BREW_ACTION | undefined;
  }

  /** Carries out `role` for `brew`; sharing opens its screen. */
  public async run(brew: Brew, role: BREW_ACTION): Promise<void> {
    await this.runner.run(role, brew);
    if (role === BREW_ACTION.SHARE) {
      await BrewShareComponent.open(this.modalController, brew);
    }
  }
}
