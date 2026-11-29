import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import {
  IonCard,
  IonCardHeader,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonIcon,
  IonRow,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { giftOutline, snowOutline, thermometerOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment/moment';

import { BrewInformationComponent } from '../../components/brew-information/brew-information.component';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { environment } from '../../environments/environment';
import { getDefaultStatisticDateRange } from '../../services/statistic/statistic-date-range';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIStatistic } from '../../services/uiStatistic';
import { UnwrappedService } from '../../services/unwrapped/unwrapped.service';
import { BeanUsageStore } from '../../stores/beans/bean-usage.store';
import { BeanStore } from '../../stores/beans/bean.store';
import {
  beansExplored,
  formatWeight,
  leftOverWeight,
  timeSinceLastBrew,
} from '../../stores/brews/brew-overview-rules';
import {
  BrewOverviewStore,
  toLegacyBrew,
} from '../../stores/brews/brew-overview.store';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { UnwrappedModalComponent } from '../unwrapped/unwrapped-modal.component';

@Component({
  selector: 'dashboard',
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    BrewInformationComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    IonHeader,
    IonContent,
    IonGrid,
    IonRow,
    IonCol,
    IonCard,
    IonCardHeader,
    IonIcon,
  ],
})
export class DashboardPage {
  private readonly uiStatistic = inject(UIStatistic);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly router = inject(Router);
  private readonly unwrappedService = inject(UnwrappedService);
  private readonly modalController = inject(ModalController);
  private readonly overview = inject(BrewOverviewStore).overview;
  private readonly beans = inject(BeanStore).entries;
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly mills = inject(MillStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly settings = inject(SettingsStore).settings;

  /** Counts up on each visit, for what depends on the clock. */
  private readonly visits = signal(0);
  /**
   * The period last chosen in the statistics, read on each visit: the counts
   * of brews and beans follow it, as they did before.
   */
  private readonly period = signal(getDefaultStatisticDateRange());

  public readonly freezing = computed(
    () => this.settings().freeze_coffee_beans,
  );

  public readonly brewCount = computed(() => {
    const { count } = this.overview();
    return this.period().mode === 'ALL'
      ? count
      : this.uiStatistic.getBrewsDrunk();
  });

  public readonly beanCount = computed(() => {
    const beans = this.beans();
    if (this.period().mode === 'ALL') {
      return beansExplored(beans);
    }
    // The statistics place a bean in the period by the date field set there.
    this.settings();
    return this.uiStatistic.getBeansCount();
  });

  public readonly withoutCoffee = computed(() => {
    this.visits();
    return timeSinceLastBrew(this.overview().lastBrewAt, moment().unix());
  });

  public readonly beansLeft = computed(() =>
    formatWeight(leftOverWeight(this.beans(), this.usage(), false)),
  );

  public readonly frozenBeansLeft = computed(() =>
    formatWeight(leftOverWeight(this.beans(), this.usage(), true)),
  );

  /**
   * New brew instances after every change of the brews, beans, grinders and
   * preparation methods, so that each card starts anew with their current
   * state.
   */
  public readonly brews = computed(() => {
    this.beans();
    this.mills();
    this.preparations();
    return this.overview().recent.map(toLegacyBrew);
  });

  public readonly showUnwrappedButton = computed(() => {
    if (
      environment.SHOW_UNWRAPPED ??
      environment.FEATURES_ACTIVE?.SHOW_UNWRAPPED
    ) {
      return true;
    }
    this.visits();
    const now = moment();
    if (
      (now.year() === 2026 && now.month() === 11) ||
      (now.year() === 2027 && now.month() === 0)
    ) {
      this.overview();
      this.beans();
      return !!this.unwrappedService.getUnwrappedData(2026);
    }
    return false;
  });

  public constructor() {
    addIcons({ giftOutline, thermometerOutline, snowOutline });
  }

  public ionViewWillEnter(): void {
    this.period.set(this.uiStatistic.getDateRange());
    this.visits.update((visits) => visits + 1);
  }

  public async openUnwrapped(year: number) {
    let stats = this.unwrappedService.getUnwrappedData(year);
    if (
      !stats &&
      (environment.SHOW_UNWRAPPED ??
        environment.FEATURES_ACTIVE?.SHOW_UNWRAPPED)
    ) {
      const availableYears = this.unwrappedService.getAvailableYears();
      if (availableYears.length > 0) {
        stats = this.unwrappedService.getUnwrappedData(availableYears[0]);
      }
    }
    if (stats) {
      const modal = await this.modalController.create({
        component: UnwrappedModalComponent,
        componentProps: { stats: stats },
      });
      await modal.present();
    }
  }

  public async addBrew() {
    if (await this.uiBrewHelper.addBrew()) {
      await this.router.navigate(['/home/brews']);
    }
  }

  public async longPressAdd(event: Event) {
    event.preventDefault();
    event.cancelBubble = true;

    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.uiBrewHelper.longPressAddBrew();
    await this.router.navigate(['/home/brews']);
  }
}

export default DashboardPage;
