import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonCard,
  IonCardHeader,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonLabel,
  IonRow,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { BaristamodeBrewStore } from '../../../stores/baristamode/baristamode-brew.store';
import {
  shotTotals,
  StatsSegment,
  windowStats,
} from '../../../stores/baristamode/baristamode-stats-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { StatisticCardComponent } from '../../statistic/cards/statistic-card.component';
import { injectStatisticTexts } from '../../statistic/statistic-texts';
import { baristaCards, shotTiles } from './baristamode-statistics-view';

@Component({
  selector: 'app-baristamode-statistics',
  templateUrl: './baristamode-statistics.page.html',
  styleUrls: ['./baristamode-statistics.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonRow,
    IonCol,
    IonCard,
    IonCardHeader,
    IonGrid,
    StatisticCardComponent,
  ],
})
export class BaristamodeStatisticsPage {
  private readonly store = inject(BaristamodeBrewStore);
  private readonly clock = inject(AppClock);
  private readonly texts = injectStatisticTexts();

  public readonly segment = signal<StatsSegment>('DAILY');
  private readonly shownAt = signal(this.clock.now());
  /**
   * The time windows end when the page was shown last or the day changed, not
   * with each minute, so the charts do not change while they are looked at.
   */
  private readonly now = computed(() =>
    Math.max(this.shownAt(), this.clock.today()),
  );

  /** All shots. */
  public readonly totals = computed(() => shotTotals(this.store.entries()));
  /** The shots of the time window chosen. */
  public readonly window = computed(() =>
    windowStats(this.store.entries(), this.segment(), this.now()),
  );
  /** The numbers of all shots and of the window, in the app's language. */
  public readonly allTiles = computed(() =>
    shotTiles(this.texts().language, this.totals()),
  );
  public readonly windowTiles = computed(() =>
    shotTiles(this.texts().language, this.window().totals),
  );
  /** The charts of the time window, in the app's language. */
  public readonly cards = computed(() =>
    baristaCards(this.texts(), this.window(), this.segment()),
  );

  public ionViewWillEnter(): void {
    this.shownAt.set(this.clock.take());
  }
}

export default BaristamodeStatisticsPage;
