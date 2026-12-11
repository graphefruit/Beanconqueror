import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { giftOutline, snowOutline, thermometerOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment/moment';

import { BrewInformationComponent } from '../../components/brew-information/brew-information.component';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { environment } from '../../environments/environment';
import { PluralKeyPipe } from '../../pipes/plural-key';
import { UIBrewHelper } from '../../services/uiBrewHelper';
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
import {
  showUnwrapped,
  UNWRAPPED_YEAR,
} from '../../stores/brews/unwrapped-visibility-rules';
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
    PluralKeyPipe,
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

  /**
   * Counts up on each visit, on each return of the app from the background and
   * once a minute while the page is shown, for what depends on the clock.
   */
  private readonly clock = signal(0);
  private minuteTimer: ReturnType<typeof setInterval> | undefined;
  protected readonly unwrappedYear = UNWRAPPED_YEAR;

  public readonly freezing = computed(
    () => this.settings().freeze_coffee_beans,
  );

  /** All brews and beans, whatever period the statistics show. */
  public readonly brewCount = computed(() => this.overview().count);

  public readonly beanCount = computed(() => beansExplored(this.beans()));

  public readonly withoutCoffee = computed(() => {
    this.clock();
    return timeSinceLastBrew(
      this.overview().lastBrewAt,
      moment().unix(),
      this.settings().language,
    );
  });

  public readonly beansLeft = computed(() =>
    formatWeight(
      leftOverWeight(this.beans(), this.usage(), false),
      this.settings().language,
    ),
  );

  public readonly frozenBeansLeft = computed(() =>
    formatWeight(
      leftOverWeight(this.beans(), this.usage(), true),
      this.settings().language,
    ),
  );

  /**
   * New brew instances after every change of the brews, beans, grinders and
   * preparation methods, so that each card reads their current state.
   */
  public readonly brews = computed(() => {
    this.beans();
    this.mills();
    this.preparations();
    return this.overview().recent.map(toLegacyBrew);
  });

  public readonly showUnwrappedButton = computed(() => {
    this.clock();
    return showUnwrapped({
      forced: !!environment.SHOW_UNWRAPPED,
      now: new Date(),
      hasDataInYear: (year) => this.unwrappedService.hasUnwrappedData(year),
    });
  });

  public constructor() {
    addIcons({ giftOutline, thermometerOutline, snowOutline });
    inject(Platform)
      .resume.pipe(takeUntilDestroyed())
      .subscribe(() => this.tick());
    inject(DestroyRef).onDestroy(() => this.stopMinuteTimer());
  }

  public ionViewWillEnter(): void {
    this.tick();
  }

  public ionViewDidEnter(): void {
    this.stopMinuteTimer();
    this.minuteTimer = setInterval(() => this.tick(), 60_000);
  }

  public ionViewWillLeave(): void {
    this.stopMinuteTimer();
  }

  private tick(): void {
    this.clock.update((ticks) => ticks + 1);
  }

  private stopMinuteTimer(): void {
    clearInterval(this.minuteTimer);
    this.minuteTimer = undefined;
  }

  public async openUnwrapped(year: number) {
    let stats = this.unwrappedService.getUnwrappedData(year);
    if (!stats && environment.SHOW_UNWRAPPED) {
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
