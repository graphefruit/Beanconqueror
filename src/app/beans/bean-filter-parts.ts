import { computed, inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import type {
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import type { IBean } from '../../interfaces/bean/iBean';
import type { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import {
  beanFilterGroups,
  beanFilterRanges,
  beanFilterState,
  BeanFilterWords,
  BeanListing,
  chosenBeanListing,
  chosenBeanRanges,
  roastOf,
  roastText,
  roastValues,
  storedBeanFilter,
} from '../../stores/beans/bean-filter-sheet-rules';
import { dateShown } from '../../stores/beans/bean-page-rules';
import {
  filterRatingMax,
  noBeanFilter,
} from '../../stores/beans/bean-sheet-rules';
import { BeanStore } from '../../stores/beans/bean.store';
import { numberText } from '../../stores/core/number-text';
import type { DeepReadonly } from '../../stores/core/read-only';
import { SettingsStore } from '../../stores/settings/settings.store';
import { chooseRoast } from './bean-chooser/roast-filter-sheet.component';

const ROAST = 'roast';

/** What narrows some beans by their properties, for one opening of the sheet. */
export interface NarrowingParts {
  /** Sort and filter as the sheet begins with them. */
  readonly state: FilterState;
  readonly sections: Pick<
    FilterSheetModel,
    'groups' | 'facets' | 'openFacet' | 'range'
  >;
  /** Sort and filter as they were chosen in the sheet. */
  readonly listing: (chosen: FilterState) => BeanListing;
}

/**
 * The parts of the sheet "Sort and filter" that narrow beans by their properties, the same for
 * the list and for the chooser of a brew: roasting types and roasters, the roast with its degree
 * and its days, and the slider of the rating.
 */
@Service()
export class BeanFilterParts {
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly settings = inject(SettingsStore).settings;
  private readonly stored = inject(BeanStore).entries;
  private readonly t = appText();
  private readonly language = appLanguage();

  // Each apart, so that any other setting sorts no bean anew.
  private readonly dateFormat = computed(() => this.settings().date_format);
  /** The best rating that a bean can be given. */
  public readonly ratingScale = computed(() => this.settings().bean_rating);
  /** That of the scale, or of a bean that was rated on a larger one before. */
  private readonly topRating = computed(() => {
    const beans = this.stored();
    const scale = this.ratingScale();
    return Math.max(
      filterRatingMax(beans, 'open', scale),
      filterRatingMax(beans, 'archive', scale),
    );
  });

  /** The filter that lets every bean pass. */
  public readonly none = computed(() => noBeanFilter(this.ratingScale()));
  /** For the chips of a filter and for the sheet. */
  public readonly words = computed((): BeanFilterWords => {
    const format = this.dateFormat();
    const language = this.language();
    return {
      t: this.t,
      number: (value) => numberText(value, language, { max: 2 }),
      day: (stored) => dateShown(stored, format),
      maxRating: this.topRating(),
    };
  });

  /** A filter as it is stored, by any version of the app. */
  public read(
    filter: DeepReadonly<IBeanPageFilter> | undefined,
  ): IBeanPageFilter {
    return storedBeanFilter(filter, this.none(), this.topRating());
  }

  /** For `beans`, which `before` narrows as the sheet opens. */
  public of(
    beans: readonly DeepReadonly<IBean>[],
    before: BeanListing,
  ): NarrowingParts {
    const none = this.none();
    const top = this.topRating();
    const { rating, roast } = beanFilterRanges(before.filter, none, top);
    return {
      state: {
        ...beanFilterState(before),
        range: rating,
        facets: { [ROAST]: roastValues(roast, none) },
      },
      sections: {
        groups: beanFilterGroups(beans, before.filter, this.t),
        ...this.roastFacet(),
        range: this.ratingRange(top),
      },
      listing: (chosen) => {
        const { filter, sort } = chosenBeanListing(chosen, before);
        const ranges = {
          rating: chosen.range ?? rating,
          roast: roastOf(chosen.facets?.[ROAST] ?? [], none),
        };
        return {
          sort,
          filter: { ...filter, ...chosenBeanRanges(ranges, none, top) },
        };
      },
    };
  }

  private ratingRange(max: number): FilterSheetModel['range'] {
    const { number } = this.words();
    return {
      title: this.t('BREW_DATA_RATING'),
      min: 0,
      max,
      step: this.settings().bean_rating_steps,
      text: ({ lower, upper }) => `${number(lower)}–${number(upper)}`,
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
