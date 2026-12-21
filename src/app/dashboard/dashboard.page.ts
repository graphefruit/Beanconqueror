import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import {
  AddButtonComponent,
  ScrollAway,
} from '../../components/ui/add-button/add-button.component';
import { BarTitleComponent } from '../../components/ui/bar-title/bar-title.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import { ListHeadComponent } from '../../components/ui/list-head/list-head.component';
import { LongPressDirective } from '../../directive/long-press.directive';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIMillHelper } from '../../services/uiMillHelper';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { BeanStore } from '../../stores/beans/bean.store';
import { BrewOverviewStore } from '../../stores/brews/brew-overview.store';
import { listText } from '../../stores/core/list-text';
import {
  HOME_CARDS,
  missingSetup,
  SetupStep,
} from '../../stores/home/home-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { cardOrder } from '../../stores/statistics/statistic-card-rules';
import { HomeBlocksComponent } from './home-blocks/home-blocks.component';

const STEP_NAMES: Readonly<Record<SetupStep, string>> = {
  bean: 'HOME_STEP_BEAN',
  preparation: 'HOME_STEP_PREPARATION',
  mill: 'HOME_STEP_MILL',
};

/**
 * Home (V7): the starting point for the next cup. Its blocks follow
 * "Customize Home"; without a brew the page says so and offers to set up
 * what a brew still needs, step by step, then a new brew. After a new brew
 * the page stays where it is.
 */
@Component({
  selector: 'dashboard',
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    AddButtonComponent,
    EmptyStateComponent,
    HomeBlocksComponent,
    LongPressDirective,
    IonHeader,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class DashboardPage {
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly overview = inject(BrewOverviewStore).overview;
  private readonly beans = inject(BeanStore).entries;
  private readonly mills = inject(MillStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly settings = inject(SettingsStore).settings;
  private readonly language = appLanguage();
  private readonly t = appText();
  private readonly content = viewChild(IonContent);
  private readonly scroll = new ScrollAway();
  private readonly screenReader = inject(ScreenReaderState).on;

  /** The "+" stays while a screen reader runs, which finds it by order. */
  public readonly addAway = computed(
    () => !this.screenReader() && this.scroll.away(),
  );

  /** What a brew still needs: a bean, a method and a grinder not archived. */
  private readonly missing = computed(() =>
    missingSetup({
      bean: this.beans().some((bean) => !bean.finished),
      preparation: this.preparations().some((entry) => !entry.finished),
      mill: this.mills().some((entry) => !entry.finished),
    }),
  );

  /**
   * Without a brew: "Set up" with the steps still missing, or "New brew"
   * once all is there. Undefined once there is a brew.
   */
  public readonly empty = computed(() => {
    if (this.overview().count > 0) {
      return undefined;
    }
    const missing = this.missing();
    if (missing.length === 0) {
      return { hint: '', action: this.t('ADD_BREW') };
    }
    const names = missing.map((step) => this.t(STEP_NAMES[step]));
    return {
      hint:
        missing.length === 3
          ? names.join(' · ')
          : this.t('HOME_MISSING', {
              steps: listText(names, this.language()),
            }),
      action: this.t('HOME_SET_UP'),
    };
  });

  /** "Customize Home", with "4 of 5 cards" only while one is switched off. */
  public readonly customize = computed(() => {
    const cards = cardOrder(this.settings().statistics?.cards, HOME_CARDS);
    const on = cards.filter((card) => card.on).length;
    return {
      title: this.t('STATISTIC_CUSTOMIZE', { page: this.t('NAV_HOME') }),
      count:
        on < cards.length
          ? this.t('STATISTIC_CARDS_COUNT', { count: on, total: cards.length })
          : '',
    };
  });

  public constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
  }

  /**
   * "+" and the button of the empty page: the first step still missing, or
   * the form of a new brew. Home stays after the brew is saved.
   */
  public async add(): Promise<void> {
    const [step] = this.missing();
    switch (step) {
      case 'bean':
        await this.uiBeanHelper.addBean();
        return;
      case 'preparation':
        await this.uiPreparationHelper.addPreparation();
        return;
      case 'mill':
        await this.uiMillHelper.addMill();
        return;
      default:
        await this.uiBrewHelper.addBrew();
    }
  }

  public async longPressAdd(event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    await this.uiBrewHelper.longPressAddBrew();
  }
}

export default DashboardPage;
