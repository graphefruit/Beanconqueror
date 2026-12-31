import { computed, inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import {
  FilterFacet,
  FilterOption,
  FilterSheetModel,
  FilterStateOption,
  pickFacetValues,
} from '../../../components/ui/filter-sheet/filter-sheet.component';
import { IBrewPageFilter } from '../../../interfaces/brew/iBrewPageFilter';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  BrewSegment,
  filterPressureProfiles,
} from '../../../stores/brews/brew-list-rules';
import {
  BREW_STATES,
  BrewFacet,
  BrewFilterKind,
  ratingNarrows,
} from '../../../stores/brews/brew-list-view-rules';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { countKey } from '../../../stores/core/count-key';
import {
  FilterValue,
  ratingRangeText,
} from '../../../stores/core/filter-value';
import { numberText, rangePin } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { WaterStore } from '../../../stores/waters/water.store';
import { BeanPickRowsComponent } from '../../beans/bean-pick-rows/bean-pick-rows.component';

export type BrewState = (typeof BREW_STATES)[number];

const STATE_KEYS: Readonly<Record<BrewState, string>> = {
  favourite: 'LIST_ONLY_FAVOURITES',
  best_brew: 'BREW_LIST_ONLY_BEST',
  chart_data: 'BREW_LIST_ONLY_GRAPH',
};

/** The name of each state, in the sheet, on its chip and over its cards. */
export const SEGMENT_KEYS: Readonly<Record<BrewSegment, string>> = {
  open: 'LIST_SEGMENT_OPEN',
  archive: 'ARCHIVED',
};

/** The title of each property of the sheet. */
const FACET_TITLES: Readonly<Record<BrewFacet, string>> = {
  bean: 'BREW_DATA_BEAN_TYPE',
  method_of_preparation: 'BREW_DATA_PREPARATION_METHOD',
  method_of_preparation_tools: 'BREW_DATA_PREPARATION_METHOD_TOOL',
  mill: 'BREW_DATA_MILL',
  water: 'BREW_DATA_WATER',
  profiles: 'BREW_DATA_PRESSURE_PROFILE',
};

interface Named {
  readonly config: { readonly uuid: string };
  readonly name: string;
  readonly finished?: unknown;
}

/** The names of entries by uuid; of several with one uuid, the first. */
function namesOf(entries: readonly Named[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const entry of entries) {
    if (!names.has(entry.config.uuid)) {
      names.set(entry.config.uuid, entry.name);
    }
  }
  return names;
}

/** All by name, the archived too: their brews are filtered as well. */
function optionsOf(entries: readonly Named[]): FilterOption[] {
  return [...entries]
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .map((entry) => ({
      value: entry.config.uuid,
      label: entry.name,
      archived: entry.finished === true,
    }));
}

/**
 * The parts of the sheet "Sort and filter" that filter brews, the same for
 * every list of brews: the properties with their values, the slider of the
 * rating, the boxes under "Filter" and the words of the chips.
 */
@Service()
export class BrewFilterParts {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly brewList = inject(BrewListStore);
  private readonly beans = inject(BeanStore).entries;
  private readonly mills = inject(MillStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly waters = inject(WaterStore).entries;
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly language = appLanguage();

  /** The names of the values of each property, by uuid. */
  public readonly names = computed(
    (): Record<Exclude<BrewFacet, 'profiles'>, Map<string, string>> => ({
      bean: namesOf(this.beans()),
      method_of_preparation: namesOf(this.preparations()),
      method_of_preparation_tools: new Map(
        this.preparations().flatMap((preparation) =>
          (preparation.tools ?? []).map(
            (tool) =>
              [tool.config.uuid, `${tool.name} · ${preparation.name}`] as const,
          ),
        ),
      ),
      mill: namesOf(this.mills()),
      water: namesOf(this.waters()),
    }),
  );

  /** The properties and the slider of the rating, as they are now. */
  public sections(): Pick<FilterSheetModel, 'facets' | 'range' | 'openFacet'> {
    const words = {
      done: this.t('LIST_FILTER_DONE'),
      search: this.t('SEARCH'),
      archived: this.t('ARCHIVED'),
      none: (query: string) => this.t('LIST_FILTER_SEARCH_NONE', { query }),
    };
    return {
      facets: this.facets(),
      range: {
        title: this.t('BREW_DATA_RATING'),
        min: 0,
        max: this.settings().brew_rating,
        step: this.settings().brew_rating_steps,
        text: ({ lower, upper }) =>
          `${this.rating(lower)}–${this.rating(upper)}`,
        pin: rangePin,
      },
      openFacet: (facet, chosen) =>
        pickFacetValues(
          this.modalController,
          this.tabletLayout.tablet(),
          facet,
          chosen,
          words,
        ),
    };
  }

  /**
   * The boxes of `states` under "Filter", the best brews only where the
   * settings have them.
   */
  public boxes(
    states: readonly BrewState[],
    count: (state: BrewState) => number,
  ): FilterStateOption[] {
    return states
      .filter((state) => state !== 'best_brew' || this.settings().best_brew)
      .map((state) => ({
        value: state,
        label: this.t(STATE_KEYS[state]),
        count: count(state),
      }));
  }

  /**
   * The words of the chip of a value, those of the sheet; a value whose
   * entry is gone shows the name of its property.
   */
  public chipLabel(
    { kind, value }: FilterValue<BrewFilterKind>,
    rating: IBrewPageFilter['rating'],
  ): string {
    if (kind === 'state') {
      return this.t(
        value in SEGMENT_KEYS
          ? SEGMENT_KEYS[value as BrewSegment]
          : STATE_KEYS[value as BrewState],
      );
    }
    if (kind === 'rating') {
      const max = this.settings().brew_rating;
      const text = ratingRangeText(rating, max, (one) => this.rating(one));
      return this.t(text.key, text.params);
    }
    return kind === 'profiles'
      ? value
      : (this.names()[kind].get(value) ?? this.t(FACET_TITLES[kind]));
  }

  /** How many brews (`above`) a narrowed rating hides as they lie above the scale. */
  public ratingNote(
    filter: DeepReadonly<IBrewPageFilter>,
    above: () => number,
  ): string {
    const max = this.settings().brew_rating;
    const outside = ratingNarrows(filter.rating, max) ? above() : 0;
    if (outside === 0) {
      return '';
    }
    const text = countKey(
      'BREW_LIST_RATING_ABOVE_SCALE',
      outside,
      this.language(),
    );
    return this.t(text.key, {
      count: this.number(outside),
      max: this.rating(max),
    });
  }

  /** The method a tool belongs to. */
  public methodOfTool(tool: string): string | undefined {
    return this.preparations().find((preparation) =>
      preparation.tools?.some((one) => one.config.uuid === tool),
    )?.config.uuid;
  }

  /** The properties of the sheet, each with the values it can choose. */
  private facets(): FilterFacet[] {
    const option = (value: string, label = value) => ({ value, label });
    const facets: [BrewFacet, FilterOption[]][] = [
      ['bean', optionsOf(this.beans())],
      ['method_of_preparation', optionsOf(this.preparations())],
      ['mill', optionsOf(this.mills())],
      [
        'method_of_preparation_tools',
        [...this.names().method_of_preparation_tools].map(([uuid, label]) =>
          option(uuid, label),
        ),
      ],
      [
        'water',
        this.settings().show_water_section ? optionsOf(this.waters()) : [],
      ],
      [
        'profiles',
        filterPressureProfiles(this.brewList.rows()).map((profile) =>
          option(profile),
        ),
      ],
    ];
    return facets
      .filter(([, options]) => options.length > 0)
      .map(([key, options]) => ({
        key,
        title: this.t(FACET_TITLES[key]),
        options,
        ...(key === 'bean' ? { rows: BeanPickRowsComponent } : {}),
      }));
  }

  /** With the decimals the knob of the slider shows: a scale may have half steps. */
  private rating(value: number): string {
    return numberText(value, this.language(), { max: 2 });
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }
}
