import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  OnInit,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCol,
  IonContent,
  IonDatetime,
  IonDatetimeButton,
  IonHeader,
  IonLabel,
  IonPopover,
  IonRow,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Chart } from 'chart.js';
import currencyToSymbolMap from 'currency-symbol-map/map';
import Gradient from 'javascript-color-gradient';
import moment from 'moment';
import { merge } from 'rxjs';

import { Bean } from '../../classes/bean/bean';
import { HeaderComponent } from '../../components/header/header.component';
import { DatetimeButtonLabelDirective } from '../../directive/datetime-button-label.directive';
import { DatetimeLanguageDirective } from '../../directive/datetime-language.directive';
import { TabPanelDirective } from '../../directive/tab-panel.directive';
import { CurrencyService } from '../../services/currencyService/currency.service';
import {
  filterBeansByRange,
  getDefaultStatisticDateRange,
  IStatisticDateRange,
  resolveQuickRange,
  STATISTIC_RANGE_MODE,
} from '../../services/statistic/statistic-date-range';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIHelper } from '../../services/uiHelper';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIStatistic } from '../../services/uiStatistic';
import { BrewStatsStore } from '../../stores/brews/brew-stats.store';
import {
  BrewFact,
  BrewGroup,
  brewTotals,
  factsInPeriod,
  groupByPeriod,
  ratingsByBean,
  shownGroups,
  usageCounts,
  usageHistory,
  usedNewestFirst,
} from '../../stores/brews/statistic-rules';

@Component({
  selector: 'statistic',
  templateUrl: './statistic.page.html',
  styleUrls: ['./statistic.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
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
    IonDatetime,
    IonDatetimeButton,
    DatetimeButtonLabelDirective,
    IonPopover,
    DatetimeLanguageDirective,
  ],
})
export class StatisticPage implements OnInit {
  uiStatistic = inject(UIStatistic);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  // Before the subscription below, so that its facts follow a change first.
  private readonly brewStats = inject(BrewStatsStore);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private translate = inject(TranslateService);
  private readonly currencyService = inject(CurrencyService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef, {
    optional: true,
  });

  @ViewChild('brewChart', { static: false }) public brewChart;
  @ViewChild('brewsPerDayChart', { static: false }) public brewsPerDayChart;
  @ViewChild('drinkingChart', { static: false }) public drinkingChart;
  @ViewChild('preparationUsageChart', { static: false })
  public preparationUsageChart;
  @ViewChild('grindingChart', { static: false }) public grindingChart;
  @ViewChild('preparationUsageTimelineChart', { static: false })
  public preparationUsageTimelineChart;
  @ViewChild('grinderUsageTimelineChart', { static: false })
  public grinderUsageTimelineChart;

  @ViewChild('beansByCountryChart', { static: false })
  public beansByCountryChart;
  @ViewChild('beansByProcessingChart', { static: false })
  public beansByProcessingChart;
  @ViewChild('beansByRoasterChart', { static: false })
  public beansByRoasterChart;
  @ViewChild('beansAvgRatingByCountryChart', { static: false })
  public beansAvgRatingByCountryChart;

  public currencies = currencyToSymbolMap;
  public segment: string = 'GENERAL';

  public rangeMode: STATISTIC_RANGE_MODE = 'ALL';
  public dateRange: IStatisticDateRange = getDefaultStatisticDateRange();
  public customStart: string = moment().startOf('month').format();
  public customEnd: string = moment().endOf('day').format();

  // Keep references so charts can be destroyed before re-render (Chart.js
  // throws "Canvas is already in use" otherwise).
  private chartRegistry: Record<string, Chart> = {};

  /**
   * The numbers of the General tab. Each one goes through all brews, so they
   * are worked out when the page is created or entered and when the range or
   * the stored data changes, not with every change detection.
   */
  public general: {
    mills: number;
    preparations: number;
    totalGround: number;
    spentMoney: number;
    brewsDrunk: number;
    totalDrunk: number;
    brewedTime: string | number;
    photosTaken: number;
    currencySymbol: string;
  };

  private __loadGeneralNumbers(): void {
    const brews = brewTotals(this.__brewsInRange());
    this.general = {
      mills: this.uiStatistic.getMillsCount(),
      preparations: this.uiStatistic.getPreparationsCount(),
      totalGround: brews.groundKg,
      spentMoney: this.uiStatistic.getSpentMoneyForCoffeeBeans(),
      brewsDrunk: brews.brews,
      totalDrunk: brews.drunk,
      brewedTime: this.uiHelper.formatSeconds(brews.brewTime, 'HH:mm:ss'),
      photosTaken: brews.photos + this.uiStatistic.photosTakenOutsideBrews(),
      currencySymbol: this.currencyService.getActualCurrencySymbol(),
    };
  }

  private __brewsInRange(): readonly BrewFact[] {
    return factsInPeriod(this.brewStats.facts(), this.dateRange);
  }

  public constructor() {
    // A brew saved from a form above the page (NFC tag, link) does not enter
    // the page again.
    merge(
      this.uiBrewStorage.attachOnEvent(),
      this.uiBeanStorage.attachOnEvent(),
      this.uiMillStorage.attachOnEvent(),
      this.uiPreparationStorage.attachOnEvent(),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.__loadGeneralNumbers();
        this.changeDetectorRef?.markForCheck();
      });
  }

  public ionViewDidEnter(): void {}

  public ionViewWillEnter(): void {
    this.rangeMode = 'ALL';
    this.dateRange = getDefaultStatisticDateRange();
    this.uiStatistic.setDateRange(this.dateRange);
    this.__loadGeneralNumbers();
  }

  public onRangeModeChange(mode: STATISTIC_RANGE_MODE): void {
    this.rangeMode = mode;
    if (mode !== 'CUSTOM') {
      this.dateRange = resolveQuickRange(
        mode,
        this.uiHelper.getUnixTimestamp(),
      );
      this.__applyDateRange();
    } else {
      this.__applyCustomRange();
    }
  }

  public __applyCustomRange(): void {
    if (this.customStart && this.customEnd) {
      let start = moment(this.customStart).startOf('day').unix();
      let end = moment(this.customEnd).endOf('day').unix();
      if (start > end) {
        const tmp = start;
        start = moment(this.customEnd).startOf('day').unix();
        end = moment(this.customStart).endOf('day').unix();
      }
      this.dateRange = {
        mode: 'CUSTOM',
        start,
        end,
      };
      this.__applyDateRange();
    }
  }

  public onCustomStartChanged(event: any, popover?: IonPopover): void {
    const val = event?.detail?.value;
    if (val) {
      this.customStart = Array.isArray(val) ? val[0] : val;
    }
    this.__applyCustomRange();
    if (popover) {
      popover.dismiss();
    }
  }

  public onCustomEndChanged(event: any, popover?: IonPopover): void {
    const val = event?.detail?.value;
    if (val) {
      this.customEnd = Array.isArray(val) ? val[0] : val;
    }
    this.__applyCustomRange();
    if (popover) {
      popover.dismiss();
    }
  }

  private __applyDateRange(): void {
    this.uiStatistic.setDateRange(this.dateRange);
    this.__loadGeneralNumbers();
    this.reloadActiveSegmentCharts();
    this.changeDetectorRef?.markForCheck();
  }

  /** On every change of tab: Ionic selects a tab by keyboard without a click. */
  public reloadActiveSegmentCharts(): void {
    switch (this.segment) {
      case 'BREWS':
        this.loadBrewCharts();
        break;
      case 'BEANS':
        this.loadBeanCharts();
        break;
      case 'PREPARATIONS':
        this.loadPreparationCharts();
        break;
      case 'GRINDERS':
        this.loadGrinderCharts();
        break;
      default:
        // GENERAL has no charts.
        break;
    }
  }

  private __renderChart(key: string, nativeElement: any, config: any): void {
    if (!nativeElement) {
      return;
    }
    const existing = Chart.getChart(nativeElement);
    if (existing) {
      existing.destroy();
    }
    if (this.chartRegistry[key]) {
      this.chartRegistry[key].destroy();
    }
    // Drawn at once, without the 1 s entry animation: with thousands of brews the charts
    // otherwise keep the main thread busy for a second after they appear.
    this.chartRegistry[key] = new Chart(nativeElement, {
      ...config,
      options: { ...config.options, animation: false },
    });
  }

  private __getBeansInRange(): Array<Bean> {
    const field =
      this.uiSettingsStorage.getSettings().statistics.bean_date_field;
    return filterBeansByRange(
      this.uiBeanStorage.getAllEntries(),
      this.dateRange,
      field,
    );
  }

  public loadBrewCharts() {
    setTimeout(() => {
      const byMonth = this.__getBrewsSortedForMonth();
      this.__loadDrinkingChart(byMonth);
      this.__loadBrewChart(byMonth);
      this.__loadBrewPerDayChart();
    }, 250);
  }

  public loadBeanCharts() {
    setTimeout(() => {
      this.__loadBeansByCountryChart();
      this.__loadBeansByProcessingChart();
      this.__loadBeansByRoasterChart();
      this.__loadAvgBeanRatingByCountryChart();
    }, 250);
  }

  private __loadAvgBeanRatingByCountryChart(): void {
    if (!this.beansAvgRatingByCountryChart?.nativeElement) {
      return;
    }

    const beans = this.__getBeansInRange();
    const brewRatings = ratingsByBean(this.__brewsInRange());
    const settings = this.uiSettingsStorage.getSettings();
    const maxBeanRating = settings?.bean_rating || 5;
    const maxBrewRating = settings?.brew_rating || 5;
    const ratingRatio = maxBrewRating > 0 ? maxBeanRating / maxBrewRating : 1;

    const countries = Array.from(
      new Set(
        beans
          .map((b) => (b.bean_information || []).map((info) => info.country))
          .reduce((acc, val) => acc.concat(val), [])
          .filter((c) => c && c.trim() !== ''),
      ),
    );
    const data = {
      labels: [],
      datasets: [
        {
          label: this.translate.instant('PAGE_STATISTICS_AVG_RATING'),
          data: [],
          borderColor: 'rgb(159,140,111)',
          backgroundColor: 'rgba(205,194,172,0.4)',
          pointBackgroundColor: 'rgb(159,140,111)',
          pointBorderColor: '#fff',
          pointHoverBackgroundColor: '#fff',
          pointHoverBorderColor: 'rgb(159,140,111)',
        },
      ],
    };
    for (const country of countries) {
      const beansForCountry = beans.filter((b) =>
        b.bean_information?.some((info) => info.country === country),
      );

      const beanRatings: number[] = [];

      for (const bean of beansForCountry) {
        if (bean.rating && bean.rating > 0) {
          beanRatings.push(bean.rating);
        } else {
          const rated = brewRatings.get(bean.config?.uuid);
          if (rated) {
            beanRatings.push((rated.sum / rated.count) * ratingRatio);
          }
        }
      }

      if (beanRatings.length > 0) {
        const avgRating =
          beanRatings.reduce((acc, r) => acc + r, 0) / beanRatings.length;
        data.labels.push(country);
        data.datasets[0].data.push(
          this.uiHelper.toFixedIfNecessary(avgRating, 2),
        );
      }
    }

    this.__renderChart(
      'beansAvgRatingByCountryChart',
      this.beansAvgRatingByCountryChart.nativeElement,
      {
        type: 'radar',
        data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            r: {
              beginAtZero: true,
              min: 0,
              suggestedMax: maxBeanRating,
              ticks: {
                stepSize: maxBeanRating <= 5 ? 1 : 2,
              },
            },
          },
          plugins: {
            legend: {
              position: 'top',
            },
          },
        },
      } as any,
    );
  }

  private __loadBeansByRoasterChart(): void {
    if (!this.beansByRoasterChart?.nativeElement) {
      return;
    }

    const beans = this.__getBeansInRange();
    const roasters = Array.from(
      new Set(beans.map((b) => b.roaster).filter((r) => r)),
    );

    const data = {
      labels: [],
      datasets: [
        {
          data: [],
          backgroundColor: [],
          borderColor: '#fff',
        },
      ],
    };

    for (const roaster of roasters) {
      if (!roaster) continue;
      data.labels.push(roaster);
      data.datasets[0].data.push(
        beans.filter((b) => b.roaster === roaster).length,
      );
    }

    const colorGradient = new Gradient()
      .setColorGradient('#CDC2AC', '#607D8B', '#BF658F', '#E0A29A')
      .setMidpoint(Math.max(4, data.labels.length))
      .getColors();
    data.datasets[0].backgroundColor = colorGradient;

    this.__renderChart(
      'beansByRoasterChart',
      this.beansByRoasterChart.nativeElement,
      {
        type: 'pie',
        data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'top',
            },
          },
        },
      } as any,
    );
  }

  private __loadBeansByProcessingChart(): void {
    if (!this.beansByProcessingChart?.nativeElement) {
      return;
    }

    const beans = this.__getBeansInRange();
    const processings = Array.from(
      new Set(
        beans
          .map((b) => (b.bean_information || []).map((info) => info.processing))
          .reduce((acc, val) => acc.concat(val), [])
          .filter((p) => p),
      ),
    );

    const data = {
      labels: [],
      datasets: [
        {
          data: [],
          backgroundColor: [],
          borderColor: '#fff',
        },
      ],
    };

    for (const processing of processings) {
      if (!processing) continue;
      data.labels.push(processing);
      data.datasets[0].data.push(
        beans.filter((b) =>
          b.bean_information?.some((info) => info.processing === processing),
        ).length,
      );
    }

    const colorGradient = new Gradient()
      .setColorGradient('#CDC2AC', '#607D8B', '#BF658F', '#E0A29A')
      .setMidpoint(Math.max(4, data.labels.length))
      .getColors();
    data.datasets[0].backgroundColor = colorGradient;

    this.__renderChart(
      'beansByProcessingChart',
      this.beansByProcessingChart.nativeElement,
      {
        type: 'pie',
        data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'top',
            },
          },
        },
      } as any,
    );
  }

  private __loadBeansByCountryChart(): void {
    if (!this.beansByCountryChart?.nativeElement) {
      return;
    }

    const beans = this.__getBeansInRange();
    const countries = Array.from(
      new Set(
        beans
          .map((b) => (b.bean_information || []).map((info) => info.country))
          .reduce((acc, val) => acc.concat(val), [])
          .filter((c) => c),
      ),
    );

    const data = {
      labels: [],
      datasets: [
        {
          data: [],
          backgroundColor: [],
          borderColor: '#fff',
        },
      ],
    };

    for (const country of countries) {
      if (!country) continue;
      data.labels.push(country);
      data.datasets[0].data.push(
        beans.filter((b) =>
          b.bean_information?.some((info) => info.country === country),
        ).length,
      );
    }

    const colorGradient = new Gradient()
      .setColorGradient('#CDC2AC', '#607D8B', '#BF658F', '#E0A29A')
      .setMidpoint(Math.max(4, data.labels.length))
      .getColors();
    data.datasets[0].backgroundColor = colorGradient;

    this.__renderChart(
      'beansByCountryChart',
      this.beansByCountryChart.nativeElement,
      {
        type: 'pie',
        data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'top',
            },
          },
        },
      } as any,
    );
  }

  public loadPreparationCharts() {
    setTimeout(() => {
      this.__loadPreparationUsageChart();
      this.__loadPreparationUsageTimelineChart();
    }, 250);
  }

  public loadGrinderCharts() {
    setTimeout(() => {
      const byMonth = this.__getBrewsSortedForMonth();
      this.__loadGrindingChart(byMonth);
      this.__loadGrinderUsageTimelineChart(byMonth);
    }, 250);
  }

  public ngOnInit() {
    // The first render comes before the page is entered and shows the numbers.
    this.ionViewWillEnter();
  }

  private __getBrewsSortedForMonth(): readonly BrewGroup[] {
    return groupByPeriod(this.__brewsInRange(), 'month');
  }

  private __groupTitles(
    groups: readonly BrewGroup[],
    format: 'MMMM - YYYY' | 'DD.MM.YY' = 'MMMM - YYYY',
  ): string[] {
    return groups.map((group) => this.uiHelper.formateDate(group.at, format));
  }

  private __loadGrinderUsageTimelineChart(
    byMonth: readonly BrewGroup[] = this.__getBrewsSortedForMonth(),
  ): void {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange, 12);

    // Every grinder with a brew at all, not only in the range.
    let grinderIds = usedNewestFirst(this.brewStats.facts(), 'mill');

    if (
      this.uiSettingsStorage.getSettings()?.statistics?.show_archived_mills ===
      false
    ) {
      grinderIds = grinderIds.filter((id) => {
        const mill = this.uiMillStorage
          .getAllEntries()
          .find((m) => m.config.uuid === id);
        return mill ? !mill.finished : true;
      });
    }

    const data = {
      labels: this.__groupTitles(shown),
      datasets: [],
    };

    const datasets = usageHistory(shown, grinderIds, 'mill').map((usage) => ({
      DATA: usage.counts,
      LABEL: this.uiMillStorage.getMillNameByUUID(usage.id),
    }));

    const colorGradient = new Gradient()
      .setColorGradient('#CDC2AC', '#607D8B', '#BF658F', '#E0A29A')
      .setMidpoint(Math.max(4, datasets.length))
      .getColors();

    const colorArray = colorGradient;
    for (let i = 0; i < datasets.length; i++) {
      const prepObj: any = {
        label: datasets[i].LABEL,
        data: datasets[i].DATA,
        borderColor: colorArray[i],
        backgroundColor: 'transparent',
      };
      data.datasets.push(prepObj);
    }

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
        },
        title: {
          display: true,
          text: '',
        },
      },
    };

    this.__renderChart(
      'grinderUsageTimelineChart',
      this.grinderUsageTimelineChart.nativeElement,
      {
        type: 'line',
        data: data,
        options: chartOptions,
      } as any,
    );
  }
  private __loadPreparationUsageTimelineChart(): void {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(
      this.__getBrewsSortedForMonth(),
      this.dateRange,
      12,
    );

    // Every preparation method with a brew at all, not only in the range.
    let preparationMethodIds = usedNewestFirst(
      this.brewStats.facts(),
      'preparation',
    );

    if (
      this.uiSettingsStorage.getSettings()?.statistics
        ?.show_archived_preparations === false
    ) {
      preparationMethodIds = preparationMethodIds.filter((id) => {
        const prep = this.uiPreparationStorage
          .getAllEntries()
          .find((p) => p.config.uuid === id);
        return prep ? !prep.finished : true;
      });
    }

    const data = {
      labels: this.__groupTitles(shown),
      datasets: [],
    };

    const datasets = usageHistory(
      shown,
      preparationMethodIds,
      'preparation',
    ).map((usage) => ({
      DATA: usage.counts,
      LABEL: this.uiPreparationStorage.getPreparationNameByUUID(usage.id),
    }));

    const colorGradient = new Gradient()
      .setColorGradient('#CDC2AC', '#607D8B', '#BF658F', '#E0A29A')
      .setMidpoint(Math.max(4, datasets.length))
      .getColors();
    const colorArray = colorGradient;
    for (let i = 0; i < datasets.length; i++) {
      const prepObj: any = {
        label: datasets[i].LABEL,
        data: datasets[i].DATA,
        borderColor: colorArray[i],
        backgroundColor: 'transparent',
      };
      data.datasets.push(prepObj);
    }

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
        },
        title: {
          display: true,
          text: '',
        },
      },
    };

    this.__renderChart(
      'preparationUsageTimelineChart',
      this.preparationUsageTimelineChart.nativeElement,
      {
        type: 'line',
        data: data,
        options: chartOptions,
      } as any,
    );
  }
  private __loadDrinkingChart(
    byMonth: readonly BrewGroup[] = this.__getBrewsSortedForMonth(),
  ): void {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange, 12);

    const drinkingData = {
      labels: this.__groupTitles(shown),
      datasets: [
        {
          label:
            this.translate.instant('PAGE_STATISTICS_DRUNKEN_QUANTITY') +
            ' (kg/l)',
          data: shown.map((group) => brewTotals(group.facts).drunk),
          borderColor: 'rgb(159,140,111)',
          backgroundColor: 'rgb(205,194,172)',
        },
      ],
    };
    const chartOptions = {
      legend: {
        display: false,
        position: 'top',
      },
    };

    this.__renderChart('drinkingChart', this.drinkingChart.nativeElement, {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as any);
  }
  private __loadBrewPerDayChart(): void {
    // Take the last 30 days when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(
      groupByPeriod(this.__brewsInRange(), 'day'),
      this.dateRange,
      30,
    );

    const drinkingData = {
      labels: this.__groupTitles(shown, 'DD.MM.YY'),
      datasets: [
        {
          label: this.translate.instant('PAGE_STATISTICS_BREW_PROCESSES'),
          data: shown.map((group) => group.facts.length),
          borderColor: 'rgb(159,140,111)',
          backgroundColor: 'rgb(205,194,172)',
        },
      ],
    };
    const chartOptions = {
      legend: {
        display: false,
        position: 'top',
      },
    };

    this.__renderChart(
      'brewsPerDayChart',
      this.brewsPerDayChart.nativeElement,
      {
        type: 'line',
        data: drinkingData,
        options: chartOptions,
      } as any,
    );
  }
  private __loadBrewChart(
    byMonth: readonly BrewGroup[] = this.__getBrewsSortedForMonth(),
  ): void {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange, 12);

    const drinkingData = {
      labels: this.__groupTitles(shown),
      datasets: [
        {
          label: this.translate.instant('PAGE_STATISTICS_BREW_PROCESSES'),
          data: shown.map((group) => group.facts.length),
          borderColor: 'rgb(159,140,111)',
          backgroundColor: 'rgb(205,194,172)',
        },
      ],
    };
    const chartOptions = {
      legend: {
        display: false,
        position: 'top',
      },
    };

    this.__renderChart('brewChart', this.brewChart.nativeElement, {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as any);
  }

  private __loadGrindingChart(
    byMonth: readonly BrewGroup[] = this.__getBrewsSortedForMonth(),
  ): void {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange, 12);

    const drinkingData = {
      labels: this.__groupTitles(shown),
      datasets: [
        {
          label: this.translate.instant('PAGE_STATISTICS_BEAN_WEIGHT_USED'),
          data: shown.map((group) => brewTotals(group.facts).grindWeight),
          borderColor: 'rgb(159,140,111)',
          backgroundColor: 'rgb(205,194,172)',
        },
      ],
    };
    const chartOptions = {
      legend: {
        display: false,
        position: 'top',
      },
    };

    this.__renderChart('grindingChart', this.grindingChart.nativeElement, {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as any);
  }
  private __loadPreparationUsageChart(): void {
    const brews = this.__brewsInRange();
    let preparationMethodIds = usedNewestFirst(brews, 'preparation');

    if (
      this.uiSettingsStorage.getSettings()?.statistics
        ?.show_archived_preparations === false
    ) {
      preparationMethodIds = preparationMethodIds.filter((id) => {
        const prep = this.uiPreparationStorage
          .getAllEntries()
          .find((p) => p.config.uuid === id);
        return prep ? !prep.finished : true;
      });
    }

    const data = [
      {
        data: [],
        labels: [],
        backgroundColor: [],
        borderColor: '#fff',
      },
    ];
    data[0].data = usageCounts(brews, preparationMethodIds, 'preparation');
    const labels = preparationMethodIds.map((id) =>
      this.uiPreparationStorage.getPreparationNameByUUID(id),
    );
    data[0].labels = [...labels];

    const colorGradient = new Gradient()
      .setColorGradient('#CDC2AC', '#607D8B', '#BF658F', '#E0A29A')
      .setMidpoint(Math.max(4, data[0].labels.length))
      .getColors();

    data[0].backgroundColor = colorGradient;

    const drinkingData = {
      labels: labels,
      datasets: data,
      titel: '',
    };

    const chartOptions = {
      legend: {
        display: true,
        position: 'top',
      },
      plugins: {
        labels: {
          render: 'value',
        },
      },
      tooltips: {
        callbacks: {
          label: (tooltipItem, mapData) => {
            try {
              let label = ' ' + mapData.labels[tooltipItem.index] || '';

              if (label) {
                label += ': ';
              }

              const sum = mapData.datasets[0].data.reduce(
                (accumulator, curValue) => {
                  return accumulator + curValue;
                },
                0,
              );
              const value =
                mapData.datasets[tooltipItem.datasetIndex].data[
                  tooltipItem.index
                ];

              label +=
                sum > 0 ? Number((value / sum) * 100).toFixed(2) + '%' : '0%';
              return label;
            } catch (error) {}
          },
        },
      },
    };

    this.__renderChart(
      'preparationUsageChart',
      this.preparationUsageChart.nativeElement,
      {
        type: 'pie',
        data: drinkingData,
        options: chartOptions,
      } as any,
    );
  }
}

export default StatisticPage;
