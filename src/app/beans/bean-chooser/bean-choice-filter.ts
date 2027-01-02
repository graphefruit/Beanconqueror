import { computed, inject, Injectable } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { storedOrReported } from '../../../classes/storedOrReported';
import {
  FilterSheetComponent,
  FilterSheetModel,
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
  beanFilterOnly,
  beanFilterSaid,
  BeanListing,
  storedBeanFilter,
} from '../../../stores/beans/bean-filter-sheet-rules';
import {
  BEAN_STATES,
  beanFilterValues,
  beanSheetCounts,
  START_STATES,
  withoutBeanFilterValue,
} from '../../../stores/beans/bean-list-rules';
import {
  extendedBeanSorts,
  MAIN_BEAN_SORTS,
} from '../../../stores/beans/bean-sheet-rules';
import { countKey } from '../../../stores/core/count-key';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanFilterParts, type NarrowingParts } from '../bean-filter-parts';

/** What the chooser gives to be narrowed. */
export interface BeansToNarrow {
  readonly beans: readonly DeepReadonly<IBean>[];
  /** How many beans pass, with the search as it is. */
  readonly countOf: (listing: BeanListing) => number;
}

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
  private readonly parts = inject(BeanFilterParts);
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
  /** The best rating that a bean can be given. */
  public readonly ratingScale = this.parts.ratingScale;
  private readonly sorts = computed(() => [
    ...MAIN_BEAN_SORTS,
    ...extendedBeanSorts(this.beanFields()),
  ]);

  public readonly listing = computed((): BeanListing => ({
    filter: storedBeanFilter(this.storedFilter()?.OPEN, this.parts.none()),
    sort: this.storedSort()?.OPEN ?? {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    },
  }));
  /** One for each value that is set, none for the sort. */
  public readonly chips = computed(() => {
    const { filter } = this.listing();
    return beanFilterChips(
      beanFilterValues(filter, this.parts.none(), START_STATES),
      filter,
      this.parts.words(),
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
    const parts = this.parts.of(given.beans, this.listing());
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tablet(),
      this.model(given, parts),
      parts.state,
    );
    return !!chosen && (await this.store(parts.listing(chosen)));
  }

  /** The × of a chip. */
  public remove(key: string): Promise<boolean> {
    const { filter, sort } = this.listing();
    const rest = withoutBeanFilterValue(
      filter,
      this.parts.none(),
      START_STATES,
      key,
    );
    return this.store({ filter: rest.filter, sort });
  }

  /** The filter goes, the sort stays. */
  public reset(): Promise<boolean> {
    return this.store({ ...this.listing(), filter: this.parts.none() });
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

  private model(
    { beans, countOf }: BeansToNarrow,
    parts: NarrowingParts,
  ): FilterSheetModel {
    const counts = beanSheetCounts(beans, { query: '', states: BEAN_STATES });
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
      counts: () => beanFilterCounts(counts),
      ...parts.sections,
      result: (chosen) => {
        const count = countOf(parts.listing(chosen));
        const text = countKey('BEAN_LIST_COUNT', count, this.language());
        return this.t(text.key, text.params);
      },
    };
  }
}
