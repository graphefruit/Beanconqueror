import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonCard,
  IonCardContent,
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

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Chart, ChartDataCustomTypesPerDataset } from 'chart.js';

import { HeaderComponent } from '../../../components/header/header.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { BaristamodeBrewStore } from '../../../stores/baristamode/baristamode-brew.store';
import {
  AccuracyCounts,
  ProfileAverages,
  ProfileTimeline,
  shotTotals,
  StatsSegment,
  windowStats,
  WindowStats,
} from '../../../stores/baristamode/baristamode-stats-rules';
import { AppClock } from '../../../stores/core/app-clock';

/** The charts are drawn once their canvases are shown. */
const CHART_DELAY = 150;

@Component({
  selector: 'app-baristamode-statistics',
  templateUrl: './baristamode-statistics.page.html',
  styleUrls: ['./baristamode-statistics.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    DecimalPipe,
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
    IonCardContent,
    IonGrid,
  ],
})
export class BaristamodeStatisticsPage {
  private readonly store = inject(BaristamodeBrewStore);
  private readonly translate = inject(TranslateService);
  private readonly clock = inject(AppClock);

  private readonly accuracyChart =
    viewChild<ElementRef<HTMLCanvasElement>>('accuracyChart');
  private readonly profileTimelineChart = viewChild<
    ElementRef<HTMLCanvasElement>
  >('profileTimelineChart');
  private readonly waterBeverageChart =
    viewChild<ElementRef<HTMLCanvasElement>>('waterBeverageChart');

  public readonly segment = signal<StatsSegment>('DAILY');
  private readonly shownAt = signal(this.clock.now());
  /**
   * The time windows end when the page was shown last or the day changed, not
   * with each minute, so the charts are not drawn again while they are looked
   * at.
   */
  private readonly now = computed(() =>
    Math.max(this.shownAt(), this.clock.today()),
  );
  private readonly shown = signal(false);

  /** All shots. */
  public readonly totals = computed(() => shotTotals(this.store.entries()));
  /** The shots of the time window chosen. */
  public readonly window = computed(() =>
    windowStats(this.store.entries(), this.segment(), this.now()),
  );

  private themeObserver?: MutationObserver;
  private renderTimeout?: ReturnType<typeof setTimeout>;

  // Canvas colours must be resolved CSS values, not var() expressions.
  private readonly chartTextColor = () =>
    getComputedStyle(document.body).getPropertyValue('--ion-text-color').trim();

  // Chart instances to prevent canvas duplication/leak
  private accuracyChartInstance: Chart | null = null;
  private profileTimelineChartInstance: Chart | null = null;
  private waterBeverageChartInstance: Chart | null = null;

  public constructor() {
    effect(() => {
      if (this.shown()) {
        this.scheduleCharts(this.window());
      }
    });
    inject(DestroyRef).onDestroy(() => this.ionViewWillLeave());
  }

  public ionViewWillEnter(): void {
    this.themeObserver = new MutationObserver(() => {
      this.renderCharts(this.window());
    });
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    this.shownAt.set(this.clock.take());
    this.shown.set(true);
  }

  public ionViewWillLeave(): void {
    this.shown.set(false);
    this.themeObserver?.disconnect();
    clearTimeout(this.renderTimeout);
    this.destroyCharts();
  }

  private scheduleCharts(stats: WindowStats): void {
    clearTimeout(this.renderTimeout);
    this.renderTimeout = setTimeout(() => {
      this.renderCharts(stats);
    }, CHART_DELAY);
  }

  private destroyCharts(): void {
    if (this.accuracyChartInstance) {
      this.accuracyChartInstance.destroy();
      this.accuracyChartInstance = null;
    }
    if (this.profileTimelineChartInstance) {
      this.profileTimelineChartInstance.destroy();
      this.profileTimelineChartInstance = null;
    }
    if (this.waterBeverageChartInstance) {
      this.waterBeverageChartInstance.destroy();
      this.waterBeverageChartInstance = null;
    }
  }

  private renderCharts(stats: WindowStats): void {
    this.destroyCharts();
    this.renderAccuracyChart(stats.accuracy);
    this.renderProfileTimelineChart(stats.timeline);
    this.renderWaterBeverageChart(stats.averages);
  }

  private renderAccuracyChart(accuracy: AccuracyCounts): void {
    const canvas = this.accuracyChart()?.nativeElement;
    if (!canvas) return;

    const data = {
      labels: [
        this.translate.instant('BARISTAMODE_STATISTICS.PERFECT'),
        this.translate.instant('BARISTAMODE_STATISTICS.EXCELLENT'),
        this.translate.instant('BARISTAMODE_STATISTICS.GOOD'),
        this.translate.instant('BARISTAMODE_STATISTICS.MISS'),
      ],
      datasets: [
        {
          data: [...accuracy],
          backgroundColor: [
            'rgb(76, 175, 80)', // Perfect: Green
            'rgb(139, 195, 74)', // Excellent: Light Green
            'rgb(255, 193, 7)', // Good: Amber Yellow
            'rgb(255, 87, 34)', // Miss: Deep Orange
          ],
          borderColor: '#ffffff',
          borderWidth: 2,
        },
      ],
    };

    this.accuracyChartInstance = new Chart(canvas, {
      type: 'doughnut',
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: this.chartTextColor(),
            },
          },
        },
      },
    });
  }

  private renderProfileTimelineChart(timeline: ProfileTimeline): void {
    const canvas = this.profileTimelineChart()?.nativeElement;
    if (!canvas) return;

    // Build data arrays for each profile
    const datasets = timeline.profiles.map(({ profile, counts }, index) => {
      // Distinct curated palette for profiles
      const colors = [
        'rgb(159, 140, 111)', // P1 (Beanconqueror Classic Brown)
        'rgb(96, 125, 139)', // P2 (Blue Grey)
        'rgb(191, 101, 143)', // P3 (Rose)
        'rgb(64, 160, 144)', // M (Teal)
        'rgb(175, 140, 191)', // Custom 1 (Purple)
        'rgb(224, 162, 154)', // Custom 2 (Salmon)
      ];

      return {
        label: profile,
        data: [...counts],
        backgroundColor: colors[index % colors.length],
        borderColor: 'transparent',
      };
    });

    this.profileTimelineChartInstance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: [...timeline.labels],
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            stacked: true,
            grid: {
              display: false,
            },
            ticks: {
              color: this.chartTextColor(),
            },
          },
          y: {
            stacked: true,
            ticks: {
              color: this.chartTextColor(),
              precision: 0,
            },
          },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: this.chartTextColor(),
            },
          },
        },
      },
    });
  }

  private renderWaterBeverageChart(averages: ProfileAverages): void {
    const canvas = this.waterBeverageChart()?.nativeElement;
    if (!canvas || averages.profiles.length === 0) return;

    const data: ChartDataCustomTypesPerDataset<
      'bar' | 'line',
      number[],
      string
    > = {
      labels: [...averages.profiles],
      datasets: [
        {
          type: 'bar',
          label: this.translate.instant('BARISTAMODE_STATISTICS.AVG_WATER'),
          data: [...averages.water],
          backgroundColor: 'rgba(54, 162, 235, 0.65)',
          borderColor: 'rgb(54, 162, 235)',
          borderWidth: 1.5,
          yAxisID: 'yWeight',
        },
        {
          type: 'bar',
          label: this.translate.instant('BARISTAMODE_STATISTICS.AVG_BEVERAGE'),
          data: [...averages.beverage],
          backgroundColor: 'rgba(159, 140, 111, 0.65)',
          borderColor: 'rgb(159, 140, 111)',
          borderWidth: 1.5,
          yAxisID: 'yWeight',
        },
        {
          type: 'line',
          label: this.translate.instant('BARISTAMODE_STATISTICS.RATIO'),
          data: [...averages.ratio],
          borderColor: 'rgb(255, 99, 132)',
          backgroundColor: 'rgba(255, 99, 132, 0.1)',
          borderWidth: 3,
          tension: 0.3,
          fill: false,
          yAxisID: 'yRatio',
        },
      ],
    };

    this.waterBeverageChartInstance = new Chart(canvas, {
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            grid: {
              display: false,
            },
            ticks: {
              color: this.chartTextColor(),
            },
          },
          yWeight: {
            type: 'linear',
            position: 'left',
            ticks: {
              color: this.chartTextColor(),
            },
            title: {
              display: true,
              text: 'g / ml',
              color: this.chartTextColor(),
            },
          },
          yRatio: {
            type: 'linear',
            position: 'right',
            grid: {
              drawOnChartArea: false, // only want the grid lines for one axis
            },
            ticks: {
              color: this.chartTextColor(),
            },
            title: {
              display: true,
              text: 'Ratio (Input/Output)',
              color: this.chartTextColor(),
            },
          },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: this.chartTextColor(),
            },
          },
        },
      },
    });
  }
}

export default BaristamodeStatisticsPage;
