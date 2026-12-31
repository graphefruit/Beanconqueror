import { computed, inject, Injectable } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { storedOrReported } from '../../../classes/storedOrReported';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../../components/ui/filter-sheet/filter-sheet.component';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import type { IBean } from '../../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import {
  beanFilterChips,
  beanFilterCounts,
  beanFilterGroups,
  beanFilterOnly,
  beanFilterRanges,
  beanFilterSaid,
  beanFilterState,
  BeanFilterWords,
  BeanListing,
  chosenBeanListing,
  chosenBeanRanges,
  roastOf,
  roastText,
  roastValues,
  storedBeanFilter,
} from '../../../stores/beans/bean-filter-sheet-rules';
import {
  BEAN_STATES,
  beanFilterValues,
  beanSheetCounts,
  START_STATES,
  withoutBeanFilterValue,
} from '../../../stores/beans/bean-list-rules';
import { dateShown } from '../../../stores/beans/bean-page-rules';
import {
  extendedBeanSorts,
  filterRatingMax,
  MAIN_BEAN_SORTS,
  noBeanFilter,
} from '../../../stores/beans/bean-sheet-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText, rangePin } from '../../../stores/core/number-text';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { chooseRoast } from './roast-filter-sheet.component';

/** What the chooser gives to be narrowed. */
export interface BeansToNarrow {
  readonly beans: readonly DeepReadonly<IBean>[];
  /** How many beans pass, with the search as it is. */
  readonly countOf: (listing: BeanListing) => number;
}

const ROAST = 'roast';

/**
 * What narrows the beans of the chooser and in which order they stand, for all its groups. It is
 * stored where the chooser of before kept that of the beans in stock.
 */
@Injectable()
export class BeanChoiceFilter {
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly commands = inject(SettingsCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly language = appLanguage();

  // Each apart, so that any other setting sorts no bean anew.
  private readonly storedFilter = computed(
    () => this.settings().bean_filter_selection,
  );
  private readonly storedSort = computed(
    () => this.settings().bean_sort_selection,
  );
  private readonly beanFields = computed(
    () => this.settings().bean_manage_parameters,
  );
  private readonly dateFormat = computed(() => this.settings().date_format);
  /** The best rating that a bean can be given. */
  public readonly ratingScale = computed(() => this.settings().bean_rating);

  private readonly none = computed(() => noBeanFilter(this.ratingScale()));
  private readonly words = computed((): BeanFilterWords => {
    const format = this.dateFormat();
    const language = this.language();
    return {
      t: this.t,
      number: (value) => numberText(value, language, { max: 2 }),
      day: (stored) => dateShown(stored, format),
      maxRating: this.ratingScale(),
    };
  });
  private readonly sorts = computed(() => [
    ...MAIN_BEAN_SORTS,
    ...extendedBeanSorts(this.beanFields()),
  ]);

  public readonly listing = computed((): BeanListing => ({
    filter: storedBeanFilter(this.storedFilter()?.OPEN, this.none()),
    sort: this.storedSort()?.OPEN ?? {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    },
  }));
  /** One for each value that is set, none for the sort. */
  public readonly chips = computed(() => {
    const { filter } = this.listing();
    return beanFilterChips(
      beanFilterValues(filter, this.none(), START_STATES),
      filter,
      this.words(),
    );
  });
  /** "Sort and filter, sorted by bean name, ascending, 2 filters set". */
  public readonly said = computed(() =>
    beanFilterSaid(this.listing(), this.chips().length, this.sorts(), {
      t: this.t,
      language: this.language(),
    }),
  );

  /** Asks for another sort and filter; false where nothing was changed. */
  public async open(given: BeansToNarrow): Promise<boolean> {
    const top = this.topRatingOf(given.beans);
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tablet(),
      this.model(given, top),
      this.state(top),
      { flat: true },
    );
    return !!chosen && (await this.store(this.chosenIn(chosen, top)));
  }

  /** The × of a chip. */
  public remove(key: string): Promise<boolean> {
    const { filter, sort } = this.listing();
    const rest = withoutBeanFilterValue(filter, this.none(), START_STATES, key);
    return this.store({ filter: rest.filter, sort });
  }

  /** The filter goes, the sort stays. */
  public reset(): Promise<boolean> {
    return this.store({ ...this.listing(), filter: this.none() });
  }

  private store({ filter, sort }: BeanListing): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.commands.change({
        bean_filter_selection: {
          // A patch keeps what it leaves out; no roaster means none filtered.
          OPEN: { ...filter, bean_roaster: filter.bean_roaster },
        },
        bean_sort_selection: { OPEN: sort },
      }),
    );
  }

  /** That of the scale, or of a bean that was rated on a larger one before. */
  private topRatingOf(beans: BeansToNarrow['beans']): number {
    const scale = this.ratingScale();
    return Math.max(
      filterRatingMax(beans, 'open', scale),
      filterRatingMax(beans, 'archive', scale),
    );
  }

  private state(top: number): FilterState {
    const listing = this.listing();
    const { rating, roast } = beanFilterRanges(
      listing.filter,
      this.none(),
      top,
    );
    return {
      ...beanFilterState(listing),
      range: rating,
      facets: { [ROAST]: roastValues(roast, this.none()) },
    };
  }

  private chosenIn(chosen: FilterState, top: number): BeanListing {
    const { filter, sort } = chosenBeanListing(chosen, this.listing());
    const none = this.none();
    const ranges = {
      rating: chosen.range ?? none.rating,
      roast: roastOf(chosen.facets?.[ROAST] ?? [], none),
    };
    return {
      sort,
      filter: { ...filter, ...chosenBeanRanges(ranges, none, top) },
    };
  }

  private model(
    { beans, countOf }: BeansToNarrow,
    max: number,
  ): FilterSheetModel {
    const counts = beanSheetCounts(beans, { query: '', states: BEAN_STATES });
    const { bean_rating_steps: step } = this.settings();
    const { number } = this.words();
    return {
      sorts: this.sorts().map(({ after, label }) => ({
        value: after,
        label: this.t(label),
      })),
      orders: () => [this.t('ASCENDING'), this.t('DESCENDING')],
      only: beanFilterOnly(
        counts,
        this.settings().show_roasting_section,
        this.t,
      ),
      groups: beanFilterGroups(beans, this.t),
      counts: () => beanFilterCounts(counts),
      ...this.roastFacet(),
      range: {
        title: this.t('BREW_DATA_RATING'),
        min: 0,
        max,
        step,
        text: ({ lower, upper }) => `${number(lower)}–${number(upper)}`,
        pin: rangePin,
      },
      result: (chosen) => {
        const count = countOf(this.chosenIn(chosen, max));
        const text = countKey('BEAN_LIST_COUNT', count, this.language());
        return this.t(text.key, text.params);
      },
    };
  }

  /** How dark and when: a row of the sheet that opens one of its own. */
  private roastFacet(): Pick<FilterSheetModel, 'facets' | 'openFacet'> {
    const none = this.none();
    return {
      facets: [
        {
          key: ROAST,
          title: this.t('BEAN_DETAIL_GROUP_ROAST'),
          options: [],
          text: (values) => roastText(values, none, this.words()),
        },
      ],
      openFacet: async (_, values) => {
        const roast = await chooseRoast(this.modalController, this.tablet(), {
          roast: roastOf(values, none),
          whole: roastOf([], none),
          format: this.dateFormat(),
        });
        return roast && roastValues(roast, none);
      },
    };
  }
}
