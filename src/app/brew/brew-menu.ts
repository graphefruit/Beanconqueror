import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analyticsOutline,
  cutOutline,
  downloadOutline,
  listOutline,
  pencilOutline,
  trashOutline,
  trophy,
  trophyOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../classes/brew/brew';
import { BrewShareComponent } from '../../components/brew-share/brew-share.component';
import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { addShareIcon } from '../../components/ui/share-icon';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { BrewBeanNames } from '../../services/brewBeanNames/brew-bean-names';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { brewMenu } from '../../stores/brews/brew-action-rules';
import { BrewActionRunner } from '../../stores/brews/brew-action-runner';
import { brewWhen } from '../../stores/brews/brew-card-rules';
import { brewFieldVisible } from '../../stores/brews/brew-visibility-rules';
import { AppClock } from '../../stores/core/app-clock';
import { SettingsStore } from '../../stores/settings/settings.store';

/**
 * The sheet "More actions" of a brew card, of "…" and of a long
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
  private readonly today = inject(AppClock).today;

  public constructor() {
    // The icons of the sheet not drawn by the app's own set (brew-action-rules).
    addShareIcon();
    addIcons({
      analyticsOutline,
      cutOutline,
      downloadOutline,
      listOutline,
      pencilOutline,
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

  /** "Today · 08:14", "04.12.2026 · 17:05". */
  public whenOf(brew: Brew): string {
    return this.whenParts(brew).join(' · ');
  }

  /** Date and time of `brew`, apart: ["Today", "08:14"]; none without a time. */
  public whenParts(brew: Brew): readonly string[] {
    const { date, time } = brewWhen(
      brew.config.unix_timestamp,
      this.settings().date_format,
      (key) => this.translate.instant(key) as string,
      this.translate.getCurrentLang() ?? 'en',
      moment(this.today()),
    );
    return time ? [date, time] : [];
  }

  /**
   * Shows the sheet of `brew`; the role of the entry picked. `inDetail`:
   * opened in the details, which edit in their head and show the graph.
   */
  public async pick(
    brew: Brew,
    { inDetail = false } = {},
  ): Promise<BREW_ACTION | undefined> {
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
        inDetail,
      }),
      String,
    );
    return (await ActionSheetComponent.pick(this.modalController, {
      id: 'brew-actions',
      title: this.nameOf(brew),
      subtitle: this.whenParts(brew),
      subtitleSaid: this.whenOf(brew),
      groups: signal(groups),
      tablet: this.tabletLayout.tablet(),
    })) as BREW_ACTION | undefined;
  }

  /** Carries out `role` for `brew`; sharing opens its screen. */
  public async run(brew: Brew, role: BREW_ACTION): Promise<void> {
    await this.runner.run(role, brew);
    if (role === BREW_ACTION.SHARE) {
      await BrewShareComponent.open(
        this.modalController,
        brew,
        this.tabletLayout.tablet(),
      );
    }
  }
}
