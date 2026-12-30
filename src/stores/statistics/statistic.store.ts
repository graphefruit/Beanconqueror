import { computed, inject, Service, Signal } from '@angular/core';

import { StatisticBeanScope } from '../../interfaces/settings/iStatisticsSettings';
import { filterBeansByRange } from '../../services/statistic/statistic-date-range';
import { isActiveBean } from '../beans/bean-list-rules';
import { BeanUsageStore } from '../beans/bean-usage.store';
import { BeanStore } from '../beans/bean.store';
import { BrewStatsStore } from '../brews/brew-stats.store';
import {
  allTimeStart,
  BrewFact,
  brewTotals,
  calendarGroups,
  chartable,
  dayChartMonth,
  equipmentByUuid,
  equipmentName,
  factsInPeriod,
  firstBeanAt,
  groupByPeriod,
  photosInPeriod,
  ratingsByBean,
  shownEquipment,
  spentOnBeans,
  usageCounts,
  usageHistory,
  usedNewestFirst,
} from '../brews/statistic-rules';
import { GreenBeanStore } from '../green-beans/green-bean.store';
import { MillStore } from '../mills/mill.store';
import { PreparationStore } from '../preparations/preparation.store';
import { RoastingMachineStore } from '../roasting-machines/roasting-machine.store';
import { SettingsStore } from '../settings/settings.store';
import {
  beanScopeOf,
  cardOrder,
  CardPlace,
  STATISTIC_CARDS,
  StatisticCardId,
  StatisticPageId,
} from './statistic-card-rules';
import {
  beanStock,
  portionsAsOne,
  byValue,
  CategoryKind,
  ChartRow,
  countByValue,
  DayCount,
  ratingsByCountry,
} from './statistic-chart-rules';
import { StatisticRangeStore } from './statistic-range.store';

/** A chart of categories: bars, the largest first. */
export interface BarsData {
  readonly kind: 'bars';
  readonly category: CategoryKind;
  readonly rows: readonly ChartRow[];
  /** The beans of the page without a value; of the charts of the beans only. */
  readonly without?: number;
}

/** What a chart over time counts or adds up. */
export type SeriesQuantity = 'brews' | 'litres' | 'grams';

/** A chart over time: a column per calendar month or day, 0 without brews. */
export interface ColumnsData {
  readonly kind: 'columns';
  readonly unit: 'month' | 'day';
  readonly quantity: SeriesQuantity;
  readonly points: readonly { readonly at: number; readonly value: number }[];
  /** What the period adds up to, as General counts it. */
  readonly total: number;
}

/** Several small charts over time, one per grinder or preparation method. */
export interface HistoryData {
  readonly kind: 'history';
  readonly category: 'preparation' | 'mill';
  readonly at: readonly number[];
  readonly series: readonly {
    readonly label: string;
    readonly values: readonly number[];
  }[];
}

export type ChartData = BarsData | ColumnsData | HistoryData;

/** The numbers of the page General, by the id of their card. */
export type GeneralCardId = (typeof STATISTIC_CARDS.general)[number];
export type ChartCardId = Exclude<StatisticCardId, GeneralCardId>;

/**
 * The numbers and charts of the statistics pages for the chosen period. Each
 * number and chart is its own computed and is worked out only when a page
 * shows it, so a card switched off costs nothing; each is worked out once per
 * change of the period, the settings or the stored data.
 */
@Service()
export class StatisticStore {
  private readonly brewStats = inject(BrewStatsStore);
  private readonly beans = inject(BeanStore).entries;
  private readonly mills = inject(MillStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly greenBeans = inject(GreenBeanStore).entries;
  private readonly roastingMachines = inject(RoastingMachineStore).entries;
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly settings = inject(SettingsStore).settings;
  public readonly range = inject(StatisticRangeStore).range;
  /** Today, as the pages take it. */
  public readonly now = inject(StatisticRangeStore).now;

  private readonly statistics = computed(() => this.settings().statistics);
  public readonly beanScope = computed((): StatisticBeanScope =>
    beanScopeOf(this.statistics()),
  );
  public readonly beanDateField = computed(
    () => this.statistics().bean_date_field,
  );

  /** The cards of each page in their places, shown or not. */
  public readonly cards = computed(
    (): Readonly<
      Record<StatisticPageId, readonly CardPlace<StatisticCardId>[]>
    > => {
      const saved = this.statistics().cards;
      return {
        general: cardOrder(saved, STATISTIC_CARDS.general),
        brews: cardOrder(saved, STATISTIC_CARDS.brews),
        beans: cardOrder(saved, STATISTIC_CARDS.beans),
        preps: cardOrder(saved, STATISTIC_CARDS.preps),
        mills: cardOrder(saved, STATISTIC_CARDS.mills),
      };
    },
  );

  /** Since when all time counts, for "since March 2019": see `allTimeStart`. */
  public readonly since = computed(() =>
    allTimeStart(
      this.brewStats.facts().find((fact) => chartable(fact.at, this.now()))?.at,
      firstBeanAt(this.beans(), this.beanDateField()),
    ),
  );

  public readonly brewsInRange = computed(() =>
    factsInPeriod(this.brewStats.facts(), this.range()),
  );
  private readonly totals = computed(() => brewTotals(this.brewsInRange()));
  // Grouped apart from today, which every entering of a page takes anew.
  private readonly monthGroups = computed(() =>
    groupByPeriod(this.brewsInRange(), 'month'),
  );
  private readonly dayGroups = computed(() =>
    groupByPeriod(this.brewsInRange(), 'day'),
  );
  /** Every month of the period, also those without a brew. */
  private readonly shownMonths = computed(() =>
    calendarGroups(
      this.monthGroups(),
      'month',
      this.range(),
      this.now(),
      this.since().brews,
    ),
  );
  /** The days with brews of the period that can stand in a chart. */
  private readonly days = computed(() =>
    this.dayGroups().filter((group) => chartable(group.at, this.now())),
  );

  private readonly millsByUuid = computed(() => equipmentByUuid(this.mills()));
  private readonly preparationsByUuid = computed(() =>
    equipmentByUuid(this.preparations()),
  );
  private readonly showArchivedMills = computed(
    () => this.statistics().show_archived_mills !== false,
  );
  private readonly showArchivedPreparations = computed(
    () => this.statistics().show_archived_preparations !== false,
  );

  /** The methods with brews in the period, the one used last first. */
  private readonly preparationsUsed = computed(() =>
    shownEquipment(
      usedNewestFirst(this.brewsInRange(), 'preparation'),
      this.preparationsByUuid(),
      this.showArchivedPreparations(),
    ),
  );
  /** The grinders with brews in the period, the one used last first. */
  private readonly millsUsed = computed(() =>
    shownEquipment(
      usedNewestFirst(this.brewsInRange(), 'mill'),
      this.millsByUuid(),
      this.showArchivedMills(),
    ),
  );

  /**
   * The beans the page Beans counts: those of the period by the chosen date
   * field, or the available ones, whatever the period.
   */
  public readonly scopedBeans = computed(() =>
    this.beanScope() === 'active'
      ? this.beansInScope()
      : portionsAsOne(this.beansInScope()),
  );
  /** With every portion, as each has brews and a rating of its own. */
  private readonly beansInScope = computed(() =>
    this.beanScope() === 'active'
      ? this.beans().filter(isActiveBean)
      : filterBeansByRange(this.beans(), this.range(), this.beanDateField()),
  );
  /** The available beans and the grams left of them. */
  public readonly stock = computed(() => beanStock(this.beans(), this.usage()));

  /**
   * The grinders and methods with brews in the period, without the brews that
   * name none: counted alike by the overview and General.
   */
  private readonly preparationCount = computed(
    () => this.preparationsUsed().filter((id) => id !== '').length,
  );
  private readonly millCount = computed(
    () => this.millsUsed().filter((id) => id !== '').length,
  );

  /** The numbers the overview shows beside each page, as the page counts them. */
  public readonly overview = computed(() => ({
    general: this.cards().general.filter((card) => card.on).length,
    brews: this.brewsInRange().length,
    beans: this.scopedBeans().length,
    preps: this.preparationCount(),
    mills: this.millCount(),
  }));

  /** The numbers of the page General. */
  public readonly general: Readonly<Record<GeneralCardId, Signal<number>>> = {
    'general.mills': this.millCount,
    'general.preparations': this.preparationCount,
    'general.ground': computed(() => this.totals().ground / 1000),
    'general.money': computed(() => spentOnBeans(this.beans(), this.range())),
    'general.cups': computed(() => this.totals().brews),
    'general.quantity': computed(() => this.totals().drunk),
    'general.time': computed(() => this.totals().brewTime),
    'general.photos': computed(
      () =>
        this.totals().photos +
        photosInPeriod(
          [
            this.mills(),
            this.preparations(),
            this.beans(),
            this.greenBeans(),
            this.roastingMachines(),
          ],
          this.range(),
        ),
    ),
  };

  public readonly charts: Readonly<Record<ChartCardId, Signal<ChartData>>> = {
    'brews.total': computed(() =>
      this.months('brews', (facts) => facts.length),
    ),
    'brews.perDay': computed((): ColumnsData => ({
      kind: 'columns',
      unit: 'day',
      quantity: 'brews',
      // Of all time one month, as a period with all its days is too long.
      points: calendarGroups(
        this.days(),
        'day',
        this.range().mode === 'ALL'
          ? (dayChartMonth(this.days(), this.now()) ?? this.range())
          : this.range(),
        this.now(),
        this.since().brews,
      ).map((group) => ({ at: group.at, value: group.facts.length })),
      total: this.totals().brews,
    })),
    'brews.quantity': computed(() =>
      this.months('litres', (facts) => brewTotals(facts).drunk),
    ),
    'beans.country': computed(() =>
      this.bars(
        'country',
        countByValue(this.scopedBeans(), (bean) =>
          (bean.bean_information ?? []).map((info) => info.country),
        ),
      ),
    ),
    'beans.processing': computed(() =>
      this.bars(
        'processing',
        countByValue(this.scopedBeans(), (bean) =>
          (bean.bean_information ?? []).map((info) => info.processing),
        ),
      ),
    ),
    'beans.roaster': computed(() =>
      this.bars(
        'roaster',
        countByValue(this.scopedBeans(), (bean) => [bean.roaster]),
      ),
    ),
    'beans.ratingByCountry': computed(() =>
      this.bars('rating', { rows: this.ratingRows() }),
    ),
    'preps.usage': computed(() => this.preparationBars()),
    'preps.timeline': computed(() =>
      this.history('preparation', this.preparationsByUuid(), () =>
        this.showArchivedPreparations(),
      ),
    ),
    'mills.ground': computed(() =>
      this.months('grams', (facts) => brewTotals(facts).ground),
    ),
    'mills.timeline': computed(() =>
      this.history('mill', this.millsByUuid(), () => this.showArchivedMills()),
    ),
  };

  /** The days with brews in the period, for the table of the brews per day. */
  public readonly brewDays = computed((): DayCount[] =>
    this.days().map((group) => ({ at: group.at, count: group.facts.length })),
  );

  /** The highest rating of a bean, the scale of the rating chart. */
  public readonly beanRatingMax = computed(
    () => this.settings().bean_rating || 5,
  );

  private months(
    quantity: SeriesQuantity,
    value: (facts: readonly BrewFact[]) => number,
  ): ColumnsData {
    return {
      kind: 'columns',
      unit: 'month',
      quantity,
      points: this.shownMonths().map((group) => ({
        at: group.at,
        value: value(group.facts),
      })),
      total: value(this.brewsInRange()),
    };
  }

  private bars(
    category: CategoryKind,
    counted: Pick<BarsData, 'rows' | 'without'>,
  ): BarsData {
    return { kind: 'bars', category, ...counted };
  }

  private ratingRows(): ChartRow[] {
    const settings = this.settings();
    const maxBean = settings.bean_rating || 5;
    const maxBrew = settings.brew_rating || 5;
    // Of the available beans every brew counts, as the period does not.
    const brews: readonly BrewFact[] =
      this.beanScope() === 'active'
        ? this.brewStats.facts()
        : this.brewsInRange();
    return ratingsByCountry(
      this.beansInScope(),
      ratingsByBean(brews),
      maxBrew > 0 ? maxBean / maxBrew : 1,
    );
  }

  /** The uses of each method in the period, the most first. */
  private preparationBars(): BarsData {
    const ids = this.preparationsUsed();
    const counts = usageCounts(this.brewsInRange(), ids, 'preparation');
    const byUuid = this.preparationsByUuid();
    return this.bars('preparation', {
      rows: byValue(
        ids.map((id, index) => ({
          label: equipmentName(id, byUuid, ''),
          value: counts[index],
        })),
      ),
    });
  }

  /** Every method or grinder with a brew in the period, over its months. */
  private history(
    category: 'preparation' | 'mill',
    byUuid: ReturnType<typeof equipmentByUuid>,
    showArchived: () => boolean,
  ): HistoryData {
    const shown = this.shownMonths();
    const ids = shownEquipment(
      usedNewestFirst(this.brewStats.facts(), category),
      byUuid,
      showArchived(),
    );
    return {
      kind: 'history',
      category,
      at: shown.map((group) => group.at),
      series: usageHistory(shown, ids, category)
        .filter((usage) => usage.counts.some((count) => count > 0))
        .map((usage) => ({
          label: equipmentName(usage.id, byUuid, ''),
          values: usage.counts,
        })),
    };
  }
}
