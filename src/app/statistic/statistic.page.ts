import { DecimalPipe } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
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
import { Chart, ChartConfiguration } from 'chart.js';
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
import { UIGreenBeanStorage } from '../../services/uiGreenBeanStorage';
import { UIHelper } from '../../services/uiHelper';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { BrewStatsStore } from '../../stores/brews/brew-stats.store';
import {
  addedInPeriod,
  BrewGroup,
  brewTotals,
  factsInPeriod,
  groupByPeriod,
  photosInPeriod,
  ratingsByBean,
  shownGroups,
  spentOnBeans,
  usageCounts,
  usageHistory,
  usedNewestFirst,
} from '../../stores/brews/statistic-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import { StatisticRangeStore } from '../../stores/statistics/statistic-range.store';

export type StatisticTab =
  'GENERAL' | 'BREWS' | 'BEANS' | 'PREPARATIONS' | 'GRINDERS';

export type ChartName =
  | 'brewChart'
  | 'brewsPerDayChart'
  | 'drinkingChart'
  | 'beansByCountryChart'
  | 'beansByProcessingChart'
  | 'beansByRoasterChart'
  | 'beansAvgRatingByCountryChart'
  | 'preparationUsageChart'
  | 'preparationUsageTimelineChart'
  | 'grindingChart'
  | 'grinderUsageTimelineChart';

/** The charts of one tab, by the name of their canvas. */
export type ChartSet = Partial<Record<ChartName, ChartConfiguration>>;

type Canvas = ElementRef<HTMLCanvasElement>;

/** The numbers of the General tab. */
export interface GeneralNumbers {
  mills: number;
  preparations: number;
  totalGround: number;
  spentMoney: number;
  brewsDrunk: number;
  totalDrunk: number;
  brewedTime: string | number;
  photosTaken: number;
  currencySymbol: string;
}

/** The `ionChange` of a date field. */
interface DateChange {
  detail?: { value?: string | string[] | null };
}

function dateOf(event: DateChange): string | undefined {
  const value = event?.detail?.value;
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

/**
 * Ionic gives a new card its layout only once the card has loaded; a chart
 * drawn before takes the size of the empty card.
 */
function cardLoaded(canvas: HTMLCanvasElement | undefined): Promise<unknown> {
  const card = canvas?.closest<
    HTMLElement & { componentOnReady?: () => Promise<unknown> }
  >('ion-card');
  return card?.componentOnReady?.() ?? Promise.resolve();
}

@Component({
  selector: 'statistic',
  templateUrl: './statistic.page.html',
  styleUrls: ['./statistic.page.scss'],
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
    IonDatetime,
    IonDatetimeButton,
    DatetimeButtonLabelDirective,
    IonPopover,
    DatetimeLanguageDirective,
  ],
})
export class StatisticPage implements OnInit {
  private readonly uiBrewStorage = inject(UIBrewStorage);
  // Before the subscription below, so that its facts follow a change first.
  private readonly brewStats = inject(BrewStatsStore);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  // The Home tab counts the brews and beans in this period as well.
  private readonly range = inject(StatisticRangeStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly translate = inject(TranslateService);
  private readonly currencyService = inject(CurrencyService);

  private readonly brewChart = viewChild<Canvas>('brewChart');
  private readonly brewsPerDayChart = viewChild<Canvas>('brewsPerDayChart');
  private readonly drinkingChart = viewChild<Canvas>('drinkingChart');
  private readonly preparationUsageChart = viewChild<Canvas>(
    'preparationUsageChart',
  );
  private readonly grindingChart = viewChild<Canvas>('grindingChart');
  private readonly preparationUsageTimelineChart = viewChild<Canvas>(
    'preparationUsageTimelineChart',
  );
  private readonly grinderUsageTimelineChart = viewChild<Canvas>(
    'grinderUsageTimelineChart',
  );
  private readonly beansByCountryChart = viewChild<Canvas>(
    'beansByCountryChart',
  );
  private readonly beansByProcessingChart = viewChild<Canvas>(
    'beansByProcessingChart',
  );
  private readonly beansByRoasterChart = viewChild<Canvas>(
    'beansByRoasterChart',
  );
  private readonly beansAvgRatingByCountryChart = viewChild<Canvas>(
    'beansAvgRatingByCountryChart',
  );

  public readonly segment = signal<StatisticTab>('GENERAL');

  public readonly rangeMode = signal<STATISTIC_RANGE_MODE>('ALL');
  public readonly dateRange = this.range.range;
  public readonly customStart = signal(moment().startOf('month').format());
  public readonly customEnd = signal(moment().endOf('day').format());

  /**
   * Counts the changes of the beans, grinders and preparation methods and
   * each entry of the page: their legacy storages have no signals.
   */
  private readonly changes = signal(0);

  private readonly brewsInRange = computed(() =>
    factsInPeriod(this.brewStats.facts(), this.dateRange()),
  );
  private readonly byMonth = computed(() =>
    groupByPeriod(this.brewsInRange(), 'month'),
  );

  /**
   * Worked out when the range or the stored data changes, not with every
   * change detection: each number goes through all brews.
   */
  public readonly general = computed((): GeneralNumbers => {
    this.changes();
    const range = this.dateRange();
    const shown = this.settingsStore.settings().statistics;
    const beans = this.uiBeanStorage.getAllEntries();
    const brews = brewTotals(this.brewsInRange());
    return {
      mills: addedInPeriod(
        this.uiMillStorage.getAllEntries(),
        range,
        shown.show_archived_mills !== false,
      ),
      preparations: addedInPeriod(
        this.uiPreparationStorage.getAllEntries(),
        range,
        shown.show_archived_preparations !== false,
      ),
      totalGround: brews.groundKg,
      spentMoney: spentOnBeans(beans, range),
      brewsDrunk: brews.brews,
      totalDrunk: brews.drunk,
      brewedTime: this.uiHelper.formatSeconds(brews.brewTime, 'HH:mm:ss'),
      photosTaken:
        brews.photos +
        photosInPeriod(
          [
            this.uiMillStorage.getAllEntries(),
            this.uiPreparationStorage.getAllEntries(),
            beans,
            this.uiGreenBeanStorage.getAllEntries(),
            this.uiRoastingMachineStorage.getAllEntries(),
          ],
          range,
        ),
      currencySymbol: this.currencyService.getActualCurrencySymbol(),
    };
  });

  // One computed per tab, so that going back to a tab draws the same data
  // without working it out again.
  private readonly brewCharts = computed((): ChartSet => ({
    brewChart: this.__brewChart(this.byMonth()),
    brewsPerDayChart: this.__brewPerDayChart(),
    drinkingChart: this.__drinkingChart(this.byMonth()),
  }));
  private readonly beanCharts = computed((): ChartSet => {
    this.changes();
    const beans = this.__beansInRange();
    return {
      beansByCountryChart: this.__beansByCountryChart(beans),
      beansByProcessingChart: this.__beansByProcessingChart(beans),
      beansByRoasterChart: this.__beansByRoasterChart(beans),
      beansAvgRatingByCountryChart: this.__avgBeanRatingByCountryChart(beans),
    };
  });
  private readonly preparationCharts = computed((): ChartSet => {
    this.changes();
    return {
      preparationUsageChart: this.__preparationUsageChart(),
      preparationUsageTimelineChart: this.__preparationUsageTimelineChart(),
    };
  });
  private readonly grinderCharts = computed((): ChartSet => {
    this.changes();
    return {
      grindingChart: this.__grindingChart(this.byMonth()),
      grinderUsageTimelineChart: this.__grinderUsageTimelineChart(),
    };
  });

  /** The charts of the open tab; GENERAL has none. */
  public readonly charts = computed((): ChartSet => {
    switch (this.segment()) {
      case 'BREWS':
        return this.brewCharts();
      case 'BEANS':
        return this.beanCharts();
      case 'PREPARATIONS':
        return this.preparationCharts();
      case 'GRINDERS':
        return this.grinderCharts();
      default:
        return {};
    }
  });

  private readonly canvases = computed(
    (): Partial<Record<ChartName, HTMLCanvasElement>> => ({
      brewChart: this.brewChart()?.nativeElement,
      brewsPerDayChart: this.brewsPerDayChart()?.nativeElement,
      drinkingChart: this.drinkingChart()?.nativeElement,
      beansByCountryChart: this.beansByCountryChart()?.nativeElement,
      beansByProcessingChart: this.beansByProcessingChart()?.nativeElement,
      beansByRoasterChart: this.beansByRoasterChart()?.nativeElement,
      beansAvgRatingByCountryChart:
        this.beansAvgRatingByCountryChart()?.nativeElement,
      preparationUsageChart: this.preparationUsageChart()?.nativeElement,
      preparationUsageTimelineChart:
        this.preparationUsageTimelineChart()?.nativeElement,
      grindingChart: this.grindingChart()?.nativeElement,
      grinderUsageTimelineChart:
        this.grinderUsageTimelineChart()?.nativeElement,
    }),
  );

  // Keep references so charts can be destroyed before re-render (Chart.js
  // throws "Canvas is already in use" otherwise).
  private readonly chartRegistry = new Map<ChartName, Chart>();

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
      .subscribe(() => this.__changed());

    // After the canvases of a tab are in the document, without a fixed wait.
    afterRenderEffect((onCleanup) => {
      const charts = this.charts();
      const canvases = this.canvases();
      let stale = false;
      onCleanup(() => (stale = true));
      const draw = () => {
        if (!stale) {
          this.drawCharts(charts, canvases);
        }
      };
      void Promise.all(Object.values(canvases).map(cardLoaded)).then(
        draw,
        draw,
      );
    });
    inject(DestroyRef).onDestroy(() => this.drawCharts({}, {}));
  }

  /** Ionic enters a new page right after creating it. */
  private enteredOnInit = false;

  public ngOnInit() {
    // The first render comes before the page is entered and shows the numbers.
    this.__resetRange();
    this.enteredOnInit = true;
  }

  public ionViewWillEnter(): void {
    // On the first entry the numbers are fresh; working them out again
    // would lengthen the opening of the page.
    if (this.enteredOnInit) {
      this.enteredOnInit = false;
      return;
    }
    this.__resetRange();
    this.__changed();
  }

  private __resetRange(): void {
    this.rangeMode.set('ALL');
    this.__setDateRange(getDefaultStatisticDateRange());
  }

  public onRangeModeChange(mode: STATISTIC_RANGE_MODE): void {
    this.rangeMode.set(mode);
    if (mode !== 'CUSTOM') {
      this.__setDateRange(
        resolveQuickRange(mode, this.uiHelper.getUnixTimestamp()),
      );
    } else {
      this.__applyCustomRange();
    }
  }

  public __applyCustomRange(): void {
    const customStart = this.customStart();
    const customEnd = this.customEnd();
    if (customStart && customEnd) {
      let start = moment(customStart).startOf('day').unix();
      let end = moment(customEnd).endOf('day').unix();
      if (start > end) {
        start = moment(customEnd).startOf('day').unix();
        end = moment(customStart).endOf('day').unix();
      }
      this.__setDateRange({ mode: 'CUSTOM', start, end });
    }
  }

  public onCustomStartChanged(event: DateChange, popover?: IonPopover): void {
    const value = dateOf(event);
    if (value) {
      this.customStart.set(value);
    }
    this.__applyCustomRange();
    void popover?.dismiss();
  }

  public onCustomEndChanged(event: DateChange, popover?: IonPopover): void {
    const value = dateOf(event);
    if (value) {
      this.customEnd.set(value);
    }
    this.__applyCustomRange();
    void popover?.dismiss();
  }

  /**
   * Draws `configs` on their canvases and destroys every chart of another
   * tab, whose canvas has left the document.
   */
  public drawCharts(
    configs: ChartSet,
    canvases: Partial<Record<ChartName, HTMLCanvasElement>>,
  ): void {
    for (const [name, chart] of this.chartRegistry) {
      if (!configs[name]) {
        chart.destroy();
        this.chartRegistry.delete(name);
      }
    }
    for (const name of Object.keys(configs) as ChartName[]) {
      const canvas = canvases[name];
      if (canvas) {
        this.__renderChart(name, canvas, configs[name]);
      }
    }
  }

  private __setDateRange(range: IStatisticDateRange): void {
    this.range.set(range);
  }

  private __changed(): void {
    this.changes.update((count) => count + 1);
  }

  private __renderChart(
    key: ChartName,
    nativeElement: HTMLCanvasElement,
    config: ChartConfiguration,
  ): void {
    Chart.getChart(nativeElement)?.destroy();
    this.chartRegistry.get(key)?.destroy();
    // Drawn at once, without the 1 s entry animation: with thousands of brews the charts
    // otherwise keep the main thread busy for a second after they appear.
    this.chartRegistry.set(
      key,
      new Chart(nativeElement, {
        ...config,
        options: { ...config.options, animation: false },
      }),
    );
  }

  private __beansInRange(): Bean[] {
    const field = this.settingsStore.settings().statistics.bean_date_field;
    return filterBeansByRange(
      this.uiBeanStorage.getAllEntries(),
      this.dateRange(),
      field,
    );
  }

  private __avgBeanRatingByCountryChart(beans: Bean[]): ChartConfiguration {
    const brewRatings = ratingsByBean(this.brewsInRange());
    const settings = this.settingsStore.settings();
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

    return {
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
    } as unknown as ChartConfiguration;
  }

  private __beansByRoasterChart(beans: Bean[]): ChartConfiguration {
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

    return {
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
    } as unknown as ChartConfiguration;
  }

  private __beansByProcessingChart(beans: Bean[]): ChartConfiguration {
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

    return {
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
    } as unknown as ChartConfiguration;
  }

  private __beansByCountryChart(beans: Bean[]): ChartConfiguration {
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

    return {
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
    } as unknown as ChartConfiguration;
  }

  private __groupTitles(
    groups: readonly BrewGroup[],
    format: 'MMMM - YYYY' | 'DD.MM.YY' = 'MMMM - YYYY',
  ): string[] {
    return groups.map((group) => this.uiHelper.formateDate(group.at, format));
  }

  private __grinderUsageTimelineChart(): ChartConfiguration {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(this.byMonth(), this.dateRange(), 12);

    // Every grinder with a brew at all, not only in the range.
    let grinderIds = usedNewestFirst(this.brewStats.facts(), 'mill');

    if (
      this.settingsStore.settings()?.statistics?.show_archived_mills === false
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

    return {
      type: 'line',
      data: data,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }

  private __preparationUsageTimelineChart(): ChartConfiguration {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(this.byMonth(), this.dateRange(), 12);

    // Every preparation method with a brew at all, not only in the range.
    let preparationMethodIds = usedNewestFirst(
      this.brewStats.facts(),
      'preparation',
    );

    if (
      this.settingsStore.settings()?.statistics?.show_archived_preparations ===
      false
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

    return {
      type: 'line',
      data: data,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }

  private __drinkingChart(byMonth: readonly BrewGroup[]): ChartConfiguration {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange(), 12);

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

    return {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }

  private __brewPerDayChart(): ChartConfiguration {
    // Take the last 30 days when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(
      groupByPeriod(this.brewsInRange(), 'day'),
      this.dateRange(),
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

    return {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }

  private __brewChart(byMonth: readonly BrewGroup[]): ChartConfiguration {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange(), 12);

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

    return {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }

  private __grindingChart(byMonth: readonly BrewGroup[]): ChartConfiguration {
    // Take the last 12 Months when showing all-time data; otherwise show
    // every bucket within the selected range.
    const shown = shownGroups(byMonth, this.dateRange(), 12);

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

    return {
      type: 'line',
      data: drinkingData,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }

  private __preparationUsageChart(): ChartConfiguration {
    const brews = this.brewsInRange();
    let preparationMethodIds = usedNewestFirst(brews, 'preparation');

    if (
      this.settingsStore.settings()?.statistics?.show_archived_preparations ===
      false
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

    return {
      type: 'pie',
      data: drinkingData,
      options: chartOptions,
    } as unknown as ChartConfiguration;
  }
}

export default StatisticPage;
