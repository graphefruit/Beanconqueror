import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../classes/storedOrReported';
import {
  CardViewSheet,
  injectCardViewSheet,
} from '../../components/card-view-sheet/card-view-sheet';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { BarTitleComponent } from '../../components/list-head/bar-title.component';
import { HEAD_FILTER } from '../../components/list-head/head-filter';
import { ListHeadComponent } from '../../components/list-head/list-head.component';
import { HeadSuggestion } from '../../components/list-head/list-search.component';
import { offerFilterUndo } from '../../components/list-head/offer-filter-undo';
import {
  ActiveChip,
  ActiveChipsComponent,
} from '../../components/ui/active-chips/active-chips.component';
import {
  AddButtonComponent,
  ScrollAway,
} from '../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../components/ui/archive-row/archive-row.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
  FilterStateOption,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { LongPressDirective } from '../../directive/long-press.directive';
import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { listStatusAnnouncer } from '../../services/a11y/list-status';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIToast } from '../../services/uiToast';
import {
  brewLevelLabels,
  templateIsEspresso,
} from '../../stores/brews/brew-card-rules';
import {
  BrewListRow,
  BrewSegment,
  countAboveRatingScale,
  filterAndSort,
  search,
} from '../../stores/brews/brew-list-rules';
import {
  BREW_SHOW,
  BREW_START,
  BREW_STATES,
  brewFilterCount,
  brewFilterValues,
  brewListRows,
  brewListView,
  BrewListView,
  BrewRow,
  brewStatesShown,
  defaultBrewFilter,
  fromBrewFilterState,
  toBrewFilterState,
  withoutBrewFilterValue,
  withSuggestion,
} from '../../stores/brews/brew-list-view-rules';
import { BrewListStore } from '../../stores/brews/brew-list.store';
import {
  searchCandidates,
  SearchFacet,
  searchSuggestions,
} from '../../stores/brews/brew-search-rules';
import { CardLevel } from '../../stores/core/card-level-rules';
import { countKey } from '../../stores/core/count-key';
import { filterSaid } from '../../stores/core/filter-said';
import { shownStates, stateHeadWords } from '../../stores/core/list-states';
import { numberText } from '../../stores/core/number-text';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { RecentSearches } from '../../stores/recent-searches';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { CARD_VIEWS_LINK } from '../fields/card-views-link';
import { BrewCardRowComponent } from './brew-card-row/brew-card-row.component';
import { BrewCards } from './brew-card-row/brew-cards';
import {
  BrewFilterParts,
  BrewState,
  SEGMENT_KEYS,
} from './brew-filter/brew-filter-parts';

type Row = BrewRow;
type Segments = Readonly<Record<BrewSegment, Signal<readonly BrewListRow[]>>>;

/** Each sort with its name and its two orders. */
const SORTS: readonly (readonly [BREW_SORT_AFTER, string, string, string])[] = [
  [
    BREW_SORT_AFTER.BREW_DATE,
    'BREW_LIST_SORT_DATE',
    'BREW_LIST_ORDER_NEWEST',
    'BREW_LIST_ORDER_OLDEST',
  ],
  [
    BREW_SORT_AFTER.RATING,
    'BREW_DATA_RATING',
    'BREW_LIST_ORDER_BEST',
    'BREW_LIST_ORDER_WORST',
  ],
  [
    BREW_SORT_AFTER.BEAN_NAME,
    'BREW_DATA_BEAN_TYPE',
    'PREPARATION_LIST_ORDER_AZ',
    'PREPARATION_LIST_ORDER_ZA',
  ],
  [
    BREW_SORT_AFTER.PREPARATION,
    'BREW_DATA_PREPARATION_METHOD',
    'PREPARATION_LIST_ORDER_AZ',
    'PREPARATION_LIST_ORDER_ZA',
  ],
  [
    BREW_SORT_AFTER.GRINDER,
    'BREW_DATA_MILL',
    'PREPARATION_LIST_ORDER_AZ',
    'PREPARATION_LIST_ORDER_ZA',
  ],
];

/** The sort `sort` names; the newest first for one not known. */
function sortEntry(sort: string): (typeof SORTS)[number] {
  return SORTS.find(([after]) => String(after) === sort) ?? SORTS[0];
}

/** The words of the field of a suggestion. */
const FACET_KEYS: Readonly<Record<SearchFacet, string>> = {
  bean: 'BREW_DATA_BEAN_TYPE',
  method_of_preparation: 'BREW_DATA_PREPARATION_METHOD',
  mill: 'BREW_DATA_MILL',
};

/**
 * The brews: a head with title, search with suggestions and "Sort and
 * filter", a chip for each filter value, the cards, and the archive row at
 * the end. The boxes under "Show" in the sheet add the archived brews or
 * take the open ones away; with both, the cards go by state under a head
 * each, and a search finds in both. Filter and sort stay in the settings,
 * the states for this visit. One card is open at a time; "…" and a long
 * press open the same sheet.
 */
@Component({
  selector: 'brew',
  templateUrl: './brew.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    BarTitleComponent,
    ListHeadComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    ArchiveRowComponent,
    AddButtonComponent,
    BrewCardRowComponent,
    VirtualListComponent,
    VirtualRowDirective,
    LongPressDirective,
    IonHeader,
    IonContent,
  ],
})
export class BrewPage {
  private readonly modalController = inject(ModalController);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly brewList = inject(BrewListStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settings = this.settingsStore.settings;
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly preparations = inject(PreparationStore);
  private readonly uiAlert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly t = appText();
  private readonly parts = inject(BrewFilterParts);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<Row>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  public readonly rowKey = (row: Row): string => row.key;
  /** The view of the cards, chosen in the sheet "View". */
  public readonly cardLevel: CardViewSheet = injectCardViewSheet('BREWS', {
    link: { label: 'CARD_LEVEL_EDIT', hint: 'CARD_LEVEL_EDIT_BREWS' },
    url: CARD_VIEWS_LINK,
  });
  public readonly cards = new BrewCards(
    this.cardLevel.level,
    this.content,
    this.list,
  );

  public readonly query = signal('');
  /** A search through 30,000 brews takes about 160 ms: not on every keystroke. */
  public readonly searchDebounce = 300;
  /** The states ticked under "Show", for this visit of the list. */
  private readonly chosenStates = signal<readonly BrewSegment[]>(BREW_START);
  /** The terms searched last, on this device only. */
  public readonly recent = new RecentSearches('brew');
  /** The search is used: the "+" makes room. */
  public readonly typing = signal(false);
  private readonly scroll = new ScrollAway();
  private readonly screenReader = inject(ScreenReaderState).on;
  /** The "+" stays while a screen reader runs, which finds it by order. */
  public readonly addAway = computed(
    () => !this.screenReader() && this.scroll.away(),
  );

  private readonly language = appLanguage();

  /** The archive shows only where the settings show archived brews. */
  private readonly archive = computed(
    () => !!this.settings().show_archived_brews,
  );
  private readonly maxRating = computed(() => this.settings().brew_rating);
  private readonly filter = computed(() => this.settings().brew_filter.OPEN);
  private readonly sort = computed(() => this.settings().brew_sort.OPEN);
  /** The open brews, and the archived ones where the settings show them. */
  private readonly offeredStates = computed(() =>
    this.archive() ? BREW_SHOW : BREW_START,
  );
  private readonly states = computed(() =>
    shownStates(
      this.chosenStates(),
      this.offeredStates(),
      BREW_SHOW,
      BREW_START,
    ),
  );

  /** The brews of each segment after filter and sort, and after the search. */
  private readonly sorted: Segments = {
    open: this.sortedIn('open'),
    archive: this.sortedIn('archive'),
  };
  private readonly found: Segments = {
    open: this.foundIn('open'),
    archive: this.foundIn('archive'),
  };
  private readonly view = computed(() => this.viewOf(this.found, this.query()));
  /**
   * The rows without a search, kept while the search is used: clearing it
   * shows them again instead of building them anew for all brews.
   */
  private readonly unsearchedRows = computed(() =>
    this.rowsOf(this.viewOf(this.sorted, '')),
  );
  /** Sorted by date, the list has a head for each day and month. */
  private readonly byDate = computed(
    () => sortEntry(this.sort().sort_after)[0] === BREW_SORT_AFTER.BREW_DATE,
  );
  public readonly rows = computed(() =>
    this.query().trim() === ''
      ? this.unsearchedRows()
      : this.rowsOf(this.view()),
  );
  /** No search and no sort without a brew. */
  public readonly searchable = computed(() => this.brewList.rows().length > 0);
  public readonly filters = computed(() =>
    brewFilterCount(this.filter(), this.states(), this.maxRating()),
  );
  public readonly narrowed = computed(
    () => this.filters() > 0 || this.query().trim() !== '',
  );
  /** A chip for each filter value, in the words of the sheet. */
  public readonly chips = computed((): ActiveChip[] => {
    const filter = this.filter();
    return brewFilterValues(filter, this.states(), this.maxRating()).map(
      (value) => ({
        key: value.key,
        label: this.parts.chipLabel(value, filter.rating),
      }),
    );
  });
  /** "4 of 312 brews". */
  public readonly status = computed(() => {
    const { shown, total } = this.view();
    const text = countKey('BREW_LIST_STATUS', total, this.language());
    return this.t(text.key, {
      shown: this.number(shown),
      total: this.number(total),
    });
  });
  private readonly statusSaid = listStatusAnnouncer('brew-list-status', () => {
    const shown = this.view().shown;
    const text = countKey('BREW_LIST_COUNT', shown, this.language());
    return {
      narrowed: this.narrowed(),
      status: this.status(),
      count: this.t(text.key, { count: this.number(shown) }),
    };
  });
  /** "Sort and filter, sorted by newest first, 2 filters set". */
  public readonly filterSay = computed(() => {
    const state = toBrewFilterState(
      this.filter(),
      this.sort(),
      this.states(),
      this.maxRating(),
    );
    const order = this.t('LIST_FILTER_SAY', {
      order: this.t(this.orderKey(state.sort, state.reversed)),
    });
    return filterSaid(order, this.filters(), this.language(), this.t);
  });

  /** The names the search suggests, built once per change of the brews. */
  private readonly candidates = computed(() =>
    searchCandidates(this.brewList.rows(), this.parts.names()),
  );
  private readonly suggestionsFound = computed(() =>
    this.query().trim() === ''
      ? []
      : searchSuggestions(this.candidates(), this.query()),
  );
  public readonly suggestions = computed((): HeadSuggestion[] =>
    this.suggestionsFound().map((one, index) => ({
      key: String(index),
      field: this.t(FACET_KEYS[one.facet]),
      before: one.label.slice(0, one.match.start),
      match: one.label.slice(one.match.start, one.match.end),
      after: one.label.slice(one.match.end),
      count: this.number(one.count),
    })),
  );

  /** Nothing to reset: the empty list then offers a new brew. */
  private readonly nothingToReset = computed(
    () => !this.searchable() || !this.narrowed(),
  );

  /**
   * What shows without a row: no brew yet, or nothing found with a sentence
   * about matching archived brews and "Reset filters".
   */
  public readonly empty = computed(() => {
    if (this.rows().length > 0) {
      return undefined;
    }
    if (this.nothingToReset()) {
      return {
        text: this.t('PAGE_BREWS_NO_ENTRIES'),
        note: '',
        action: this.t('ADD_BREW'),
        live: false,
      };
    }
    const query = this.query().trim();
    const archived = this.view().archived;
    const note = countKey(
      'BREW_LIST_ARCHIVE_MATCHES',
      archived,
      this.language(),
    );
    return {
      text: query
        ? this.t('PREPARATION_LIST_NO_HITS', { query })
        : this.t('BREW_LIST_NONE_SHOWN'),
      note:
        archived > 0 ? this.t(note.key, { count: this.number(archived) }) : '',
      action: this.t('LIST_FILTER_RESET_ALL'),
      live: true,
    };
  });

  /** "Archive · 12 brews", shown and said. */
  public readonly archiveTexts = computed(() => {
    const archived = this.view().archived;
    const say = (prefix: string) => {
      const text = countKey(prefix, archived, this.language());
      return this.t(text.key, { count: this.number(archived) });
    };
    return {
      row: say('BREW_LIST_ARCHIVE_ROW'),
      rowSay: say('BREW_LIST_ARCHIVE_ROW_SAY'),
    };
  });

  /** The head over the cards of each state: "Archived · 3", said "Archived, 3 brews". */
  public readonly stateHeads = computed(() => {
    return stateHeadWords(
      this.rows(),
      BREW_SHOW,
      (state) => this.t(SEGMENT_KEYS[state]),
      (count) => {
        const text = countKey('BREW_LIST_COUNT', count, this.language());
        return this.t(text.key, { count: this.number(count) });
      },
    );
  });

  public constructor() {
    const destroyRef = this.destroyRef;
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
    inject(UIBrewStorage)
      .attachOnEvent()
      .pipe(takeUntilDestroyed())
      .subscribe((change?: { uuid?: string }) => {
        // A brew added or changed, also on another tab, is brought on the
        // screen.
        if (change?.uuid) {
          this.bringOnScreen(change.uuid);
        }
      });
  }

  private sortedIn(segment: BrewSegment): Signal<readonly BrewListRow[]> {
    // Apart from the search, so that typing does not sort again.
    return computed(() =>
      filterAndSort(
        this.brewList.segments()[segment],
        this.filter(),
        this.sort(),
        this.brewList.references(),
        this.maxRating(),
      ),
    );
  }

  private foundIn(segment: BrewSegment): Signal<readonly BrewListRow[]> {
    return computed(() =>
      search(
        this.sorted[segment](),
        this.query().trim().toLowerCase(),
        this.brewList.references(),
      ),
    );
  }

  private viewOf(segments: Segments, query: string): BrewListView {
    return brewListView(
      { open: segments.open(), archive: segments.archive() },
      this.brewList.segments().count,
      query,
      this.states(),
      this.archive(),
    );
  }

  private rowsOf(view: BrewListView): BrewRow[] {
    return brewListRows(view, this.filters() > 0, this.byDate());
  }

  /** The list does so once it shows its new rows, after the next render. */
  private bringOnScreen(uuid: string): void {
    const row = this.rows().find(
      (shown) => shown.kind === 'card' && shown.item.uuid === uuid,
    );
    if (row) {
      this.list()?.scrollToKey(row.key);
    }
  }

  /**
   * Counts the suggestions as the search gets the focus, so the first letter
   * typed does not wait for a pass over all brews.
   */
  public prepareSearch(): void {
    this.candidates();
  }

  public search(query: string): void {
    this.query.set(query);
    this.cards.open.set(null);
    this.list()?.scrollToTop();
  }

  /** A suggestion becomes a filter; the field empties. */
  public async suggest(key: string): Promise<void> {
    const chosen = this.suggestionsFound()[Number(key)];
    if (!chosen) {
      return;
    }
    const filter = withSuggestion(this.filter(), chosen.facet, chosen.uuids);
    if (await this.storeFilter(filter)) {
      this.search('');
    }
  }

  public async openFilter(): Promise<void> {
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      this.filterModel(),
      toBrewFilterState(
        this.filter(),
        this.sort(),
        this.states(),
        this.maxRating(),
      ),
    );
    if (!chosen) {
      return;
    }
    const next = this.chosenIn(chosen);
    if (await this.storeFilter(next.filter, next.sort)) {
      this.chosenStates.set(next.states);
      this.cards.open.set(null);
      this.list()?.scrollToTop();
    }
  }

  /** The archive row adds the archived brews below the open ones. */
  public showArchive(): void {
    this.chosenStates.set([...this.states(), 'archive']);
    this.cards.open.set(null);
    this.list()?.scrollToTop();
    this.focusOn('app-active-chips [data-key="state:archive"]');
  }

  /**
   * Back to all open brews: search, filters and states cleared, the sort
   * kept; the message after it offers to undo that.
   */
  public async resetFilters(): Promise<void> {
    const before = {
      filter: structuredClone(this.filter()) as IBrewPageFilter,
      states: this.states(),
      query: this.query(),
    };
    if (!(await this.storeFilter(defaultBrewFilter(this.maxRating())))) {
      return;
    }
    this.chosenStates.set(BREW_START);
    this.search('');
    this.focusOn(HEAD_FILTER);
    await offerFilterUndo(this.toast, this.destroyRef, async () => {
      if (!(await this.storeFilter(before.filter))) {
        return false;
      }
      this.chosenStates.set(before.states);
      this.search(before.query);
      return true;
    });
  }

  /** The × of a chip: only its value goes; with none left the focus goes to the head. */
  public async removeChip(key: string): Promise<void> {
    const label = this.chips().find((chip) => chip.key === key)?.label;
    const next = withoutBrewFilterValue(
      this.filter(),
      this.states(),
      this.maxRating(),
      key,
    );
    if (!(await this.storeFilter(next.filter))) {
      return;
    }
    this.chosenStates.set(next.states);
    this.cards.open.set(null);
    this.statusSaid.removed(label ?? '');
    if (this.chips().length === 0) {
      this.focusOn(HEAD_FILTER);
    }
  }

  /** The button of the empty list: add the first brew, or show all again. */
  public async emptyAction(): Promise<void> {
    if (this.nothingToReset()) {
      await this.add();
    } else {
      await this.resetFilters();
    }
  }

  public async add(): Promise<void> {
    await this.uiBrewHelper.addBrew();
  }

  /**
   * A long press on "+": brew with a preset (a quiet shortcut). Also on the card of the
   * empty list, which adds instead of the "+"; not on that of no hits.
   */
  public async longPressAdd(event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    if (this.empty()?.live) {
      return;
    }
    await this.uiBrewHelper.longPressAddBrew();
  }

  /** The sheet "View", which names the values of the template in each view. */
  public async openCardLevel(event: Event): Promise<void> {
    const espresso = templateIsEspresso(this.preparations.entries());
    await this.cardLevel.open(
      (level: CardLevel) => brewLevelLabels(this.settings(), level, espresso),
      event,
    );
  }

  private storeFilter(
    filter: IBrewPageFilter,
    sort = this.sort(),
  ): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.settingsCommands.change({
        brew_filter: { OPEN: filter },
        brew_sort: { OPEN: sort },
      }),
    );
  }

  private orderKey(sort: string, reversed: boolean): string {
    const entry = sortEntry(sort);
    return reversed ? entry[3] : entry[2];
  }

  private filterModel(): FilterSheetModel {
    const tally = this.narrowTally();
    return {
      sorts: SORTS.map(([after, label]) => ({
        value: after,
        label: this.t(label),
      })),
      orders: (sort) => {
        const entry = sortEntry(sort);
        return [this.t(entry[2]), this.t(entry[3])];
      },
      only: this.narrowing(this.offeredStates(), tally),
      ...this.showModel(),
      groups: [],
      ...this.parts.sections(),
      // The boxes under "Filter" count within the states ticked.
      counts: (chosen) =>
        new Map(
          this.narrowing(this.chosenIn(chosen).states, tally).map((state) => [
            state.value,
            state.count,
          ]),
        ),
      result: (chosen) => {
        const shown = this.countFor(this.chosenIn(chosen));
        const text = countKey('BREW_LIST_COUNT', shown, this.language());
        return this.t(text.key, { count: this.number(shown) });
      },
      note: (chosen) => {
        const next = this.chosenIn(chosen);
        return this.parts.ratingNote(next.filter, () =>
          this.aboveRatingScaleFor(next),
        );
      },
    };
  }

  /** The boxes under "Show"; with the open brews alone there is nothing to choose. */
  private showModel(): Pick<FilterSheetModel, 'show'> {
    if (!this.archive()) {
      return {};
    }
    const counts = this.brewList.segments().count;
    return {
      show: {
        options: BREW_SHOW.map((state) => ({
          value: state,
          label: this.t(SEGMENT_KEYS[state]),
          count: counts[state],
        })),
        start: BREW_START,
      },
    };
  }

  /** What the sheet chose, as filter, sort and the states offered. */
  private chosenIn(
    chosen: FilterState,
  ): ReturnType<typeof fromBrewFilterState> {
    return fromBrewFilterState(
      chosen,
      this.maxRating(),
      (tool) => this.parts.methodOfTool(tool),
      this.offeredStates(),
    );
  }

  /** The brews the sheet would show with what is chosen in it. */
  private countFor(next: ReturnType<typeof fromBrewFilterState>): number {
    const references = this.brewList.references();
    const query = this.query().trim().toLowerCase();
    return brewStatesShown(query, next.states, this.archive()).reduce(
      (sum, state) =>
        sum +
        search(
          filterAndSort(
            this.brewList.segments()[state],
            next.filter,
            next.sort,
            references,
            this.maxRating(),
          ),
          query,
          references,
        ).length,
      0,
    );
  }

  /** Brews matching everything but rating that sit above the rating scale. */
  private aboveRatingScaleFor(
    next: ReturnType<typeof fromBrewFilterState>,
  ): number {
    const references = this.brewList.references();
    const query = this.query().trim().toLowerCase();
    const max = this.maxRating();
    return brewStatesShown(query, next.states, this.archive()).reduce(
      (sum, state) =>
        sum +
        countAboveRatingScale(
          search(this.brewList.segments()[state], query, references),
          next.filter,
          max,
        ),
      0,
    );
  }

  /** The brews of each state that each box under "Filter" holds. */
  private narrowTally(): Record<BrewSegment, Record<BrewState, number>> {
    const segments = this.brewList.segments();
    const tally = (segment: BrewSegment) => {
      const counts = { favourite: 0, best_brew: 0, chart_data: 0 };
      for (const row of segments[segment]) {
        counts.favourite += Number(row.favourite === true);
        counts.best_brew += Number(row.best_brew === true);
        counts.chart_data += Number(!!row.hasFlow);
      }
      return counts;
    };
    return { open: tally('open'), archive: tally('archive') };
  }

  /** The boxes under "Filter", counted within `states`. */
  private narrowing(
    states: readonly BrewSegment[],
    tally: Record<BrewSegment, Record<BrewState, number>>,
  ): FilterStateOption[] {
    return this.parts.boxes(BREW_STATES, (state) =>
      states.reduce((sum, segment) => sum + tally[segment][state], 0),
    );
  }

  private focusOn(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }
}

export default BrewPage;
