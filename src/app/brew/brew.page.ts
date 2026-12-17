import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { storedOrReported } from '../../classes/storedOrReported';
import {
  CardViewSheet,
  injectCardViewSheet,
} from '../../components/card-view-sheet/card-view-sheet';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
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
  FacetWords,
  FilterFacet,
  FilterOption,
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
  FilterStateOption,
  pickFacetValues,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import {
  HeadSuggestion,
  ListHeadComponent,
} from '../../components/ui/list-head/list-head.component';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { LongPressDirective } from '../../directive/long-press.directive';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { brewCardsShownWith, BrewOfRowPipe } from '../../pipes/brew/brewOfRow';
import { Announcer } from '../../services/a11y/announcer.service';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIToast } from '../../services/uiToast';
import { BeanStore } from '../../stores/beans/bean.store';
import {
  brewLevelLabels,
  templateIsEspresso,
} from '../../stores/brews/brew-card-rules';
import {
  BrewListRow,
  BrewSegment,
  filterAndSort,
  filterPressureProfiles,
  search,
} from '../../stores/brews/brew-list-rules';
import {
  BREW_SHOW,
  BREW_START,
  BREW_STATES,
  BrewFacet,
  brewFilterCount,
  brewFilterValues,
  brewListRows,
  brewListView,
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
import { AppClock } from '../../stores/core/app-clock';
import { CardLevel } from '../../stores/core/card-level-rules';
import { countKey } from '../../stores/core/count-key';
import { ratingRangeText } from '../../stores/core/filter-value';
import { shownStates, stateHeadWords } from '../../stores/core/list-states';
import { numberText, rangePin } from '../../stores/core/number-text';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { RecentSearches } from '../../stores/recent-searches';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { WaterStore } from '../../stores/waters/water.store';
import { BeanPickSheetComponent } from '../beans/bean-pick-sheet/bean-pick-sheet.component';
import { CARD_VIEWS_LINK } from '../fields/card-views-link';
import { BrewCardComponent } from './brew-card/brew-card.component';
import { BrewDayHeadComponent } from './brew-day-head/brew-day-head.component';
import { BrewMenu } from './brew-menu';

type Row = BrewRow;
type BrewState = (typeof BREW_STATES)[number];

/** The height of a closed card in each view, before it is measured (390 pt). */
const BREW_CARD_ESTIMATE: Readonly<Record<CardLevel, number>> = {
  compact: 100,
  standard: 200,
  detailed: 300,
};

/** The heights of the heads of a state, a day and a month, and of the other rows. */
const STATE_HEAD_ESTIMATE = 52;
const DAY_HEAD_ESTIMATE = 43;
const MONTH_HEAD_ESTIMATE = 46;
const ROW_ESTIMATE = 56;

/** The count of a narrowed list is said once typing pauses. */
const STATUS_PAUSE_MS = 600;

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

const STATE_KEYS: Readonly<Record<BrewState, string>> = {
  favourite: 'BREW_LIST_ONLY_FAVOURITES',
  best_brew: 'BREW_LIST_ONLY_BEST',
  chart_data: 'BREW_LIST_ONLY_GRAPH',
};

/** The name of each state, in the sheet, on its chip and over its cards. */
const SEGMENT_KEYS: Readonly<Record<BrewSegment, string>> = {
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

/** The words of the field of a suggestion. */
const FACET_KEYS: Readonly<Record<SearchFacet, string>> = {
  bean: 'BREW_DATA_BEAN_TYPE',
  method_of_preparation: 'BREW_DATA_PREPARATION_METHOD',
  mill: 'BREW_DATA_MILL',
};

interface Named {
  readonly config: { readonly uuid: string };
  readonly name: string;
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
  styleUrls: ['./brew.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    ListHeadComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
    AddButtonComponent,
    BrewCardComponent,
    BrewDayHeadComponent,
    BrewOfRowPipe,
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
  private readonly beans = inject(BeanStore);
  private readonly mills = inject(MillStore);
  private readonly preparations = inject(PreparationStore);
  private readonly waters = inject(WaterStore);
  private readonly menu = inject(BrewMenu);
  private readonly uiAlert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly t = appText();
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<Row>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  public readonly rowKey = (row: Row): string => row.key;
  public readonly shownWith = brewCardsShownWith();
  /** The view of the cards, chosen in the sheet "View". */
  public readonly cardLevel: CardViewSheet = injectCardViewSheet('BREWS', {
    link: { label: 'CARD_LEVEL_EDIT', hint: 'CARD_LEVEL_EDIT_BREWS' },
    url: CARD_VIEWS_LINK,
  });
  /** The height of a row before it is measured: a card by the view, with its heads. */
  public readonly estimate = computed(() => {
    const card = BREW_CARD_ESTIMATE[this.cardLevel.level()];
    return (row: Row): number => {
      if (row.kind !== 'card') {
        return ROW_ESTIMATE;
      }
      const state = row.head ? STATE_HEAD_ESTIMATE : 0;
      const heads = row.heads;
      if (!heads) {
        return card + state;
      }
      const month = heads.month && !heads.month.first ? MONTH_HEAD_ESTIMATE : 0;
      return card + state + DAY_HEAD_ESTIMATE + month;
    };
  });

  public readonly query = signal('');
  /** A search through 30,000 brews takes about 160 ms: not on every keystroke. */
  public readonly searchDebounce = 300;
  /** The states ticked under "Show", for this visit of the list. */
  private readonly chosenStates = signal<readonly BrewSegment[]>(BREW_START);
  /** The key of the open card. */
  public readonly open = signal<string | null>(null);
  /** The key of the card whose sheet is open. */
  public readonly menuFor = signal<string | null>(null);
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

  /** The brews of each segment after filter, sort and search. */
  private readonly found: Record<BrewSegment, Signal<readonly BrewListRow[]>> =
    { open: this.foundIn('open'), archive: this.foundIn('archive') };
  private readonly view = computed(() =>
    brewListView(
      { open: this.found.open(), archive: this.found.archive() },
      this.brewList.segments().count,
      this.query(),
      this.states(),
      this.archive(),
    ),
  );
  /** Sorted by date, the list has a head for each day and month. */
  private readonly byDate = computed(
    () => sortEntry(this.sort().sort_after)[0] === BREW_SORT_AFTER.BREW_DATE,
  );
  public readonly rows = computed(() =>
    brewListRows(this.view(), this.filters() > 0, this.byDate()),
  );
  /** The current day, for "Today" and "Yesterday" in the heads, as the cards read it. */
  public readonly today = inject(AppClock).today;

  /** No search and no sort without a brew. */
  public readonly searchable = computed(() => this.brewList.rows().length > 0);
  public readonly filters = computed(() =>
    brewFilterCount(this.filter(), this.states(), this.maxRating()),
  );
  public readonly narrowed = computed(
    () => this.filters() > 0 || this.query().trim() !== '',
  );
  /** The names of the values of each property, by uuid. */
  private readonly facetNames = computed(
    (): Record<Exclude<BrewFacet, 'profiles'>, Map<string, string>> => ({
      bean: namesOf(this.beans.entries()),
      method_of_preparation: namesOf(this.preparations.entries()),
      method_of_preparation_tools: new Map(
        this.preparations
          .entries()
          .flatMap((preparation) =>
            preparation.tools.map(
              (tool) =>
                [
                  tool.config.uuid,
                  `${tool.name} · ${preparation.name}`,
                ] as const,
            ),
          ),
      ),
      mill: namesOf(this.mills.entries()),
      water: namesOf(this.waters.entries()),
    }),
  );
  /**
   * A chip for each filter value, in the words of the sheet; a value whose
   * entry is gone shows the name of its property.
   */
  public readonly chips = computed((): ActiveChip[] => {
    const names = this.facetNames();
    const filter = this.filter();
    return brewFilterValues(filter, this.states(), this.maxRating()).map(
      ({ key, kind, value }) => {
        let label: string;
        if (kind === 'state') {
          label = this.t(
            value in SEGMENT_KEYS
              ? SEGMENT_KEYS[value as BrewSegment]
              : STATE_KEYS[value as BrewState],
          );
        } else if (kind === 'rating') {
          const text = ratingRangeText(filter.rating, this.maxRating(), (one) =>
            this.number(one),
          );
          label = this.t(text.key, text.params);
        } else if (kind === 'profiles') {
          label = value;
        } else {
          label = names[kind].get(value) ?? this.t(FACET_TITLES[kind]);
        }
        return { key, label };
      },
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
    const filters = this.filters();
    if (filters === 0) {
      return order;
    }
    const set = countKey('LIST_FILTER_SAY_SET', filters, this.language());
    return `${order}, ${this.t(set.key, set.params)}`;
  });

  /** The names the search suggests, built once per change of the brews. */
  private readonly candidates = computed(() =>
    searchCandidates(this.brewList.rows(), {
      bean: namesOf(this.beans.entries()),
      method_of_preparation: namesOf(this.preparations.entries()),
      mill: namesOf(this.mills.entries()),
    }),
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
   * about matching archived brews and "Reset filters" (V5 T3, Jan 11.12.).
   */
  public readonly empty = computed(() => {
    if (this.rows().length > 0) {
      return undefined;
    }
    if (this.nothingToReset()) {
      return {
        text: this.t('PAGE_BREWS_NO_ENTRIES'),
        note: '',
        action: this.t('BREW_LIST_ADD_FIRST'),
        main: false,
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
      main: true,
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
    const { items } = this.view();
    return stateHeadWords(
      BREW_SHOW,
      (state) => this.t(SEGMENT_KEYS[state]),
      (state) => {
        const count = items[state].length;
        const text = countKey('BREW_LIST_COUNT', count, this.language());
        return this.t(text.key, { count: this.number(count) });
      },
    );
  });

  public constructor() {
    // All cards change their height with another view; the first view is
    // measured as the list renders, and a jump then would undo a restore.
    let measuredLevel = this.cardLevel.level();
    effect(() => {
      const level = this.cardLevel.level();
      if (level !== measuredLevel) {
        measuredLevel = level;
        untracked(() => this.list()?.measure());
      }
    });
    const destroyRef = this.destroyRef;
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const status = this.narrowed() ? this.status() : '';
      clearTimeout(timer);
      if (status) {
        timer = setTimeout(
          () => this.announcer.announce(status, 'polite', 'brew-list-status'),
          STATUS_PAUSE_MS,
        );
      }
    });
    destroyRef.onDestroy(() => clearTimeout(timer));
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

  private foundIn(segment: BrewSegment): Signal<readonly BrewListRow[]> {
    // Apart from the search, so that typing does not sort again.
    const sorted = computed(() =>
      filterAndSort(
        this.brewList.segments()[segment],
        this.filter(),
        this.sort(),
        this.brewList.references(),
      ),
    );
    return computed(() =>
      search(
        sorted(),
        this.query().trim().toLowerCase(),
        this.brewList.references(),
      ),
    );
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

  public search(query: string): void {
    this.query.set(query);
    this.open.set(null);
    this.list()?.scrollToTop();
  }

  /** A suggestion becomes a filter; the field empties (V5 T3). */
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
      this.open.set(null);
      this.list()?.scrollToTop();
    }
  }

  /** The archive row adds the archived brews below the open ones. */
  public showArchive(): void {
    this.chosenStates.set([...this.states(), 'archive']);
    this.open.set(null);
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
    this.focusOn('app-list-head .filter');
    const undone = await this.toast.showUndoToast(
      'LIST_FILTER_RESET_UNDO',
      undefined,
      { until: this.destroyRef },
    );
    if (undone && (await this.storeFilter(before.filter))) {
      this.chosenStates.set(before.states);
      this.search(before.query);
      this.toast.announceUndone();
    }
  }

  /** The × of a chip: only its value goes; with none left the focus goes to the head. */
  public async removeChip(key: string): Promise<void> {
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
    this.open.set(null);
    if (this.chips().length === 0) {
      this.focusOn('app-list-head .filter');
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

  /** A long press on "+": brew with a preset (V5 T4, a quiet shortcut). */
  public async longPressAdd(event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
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

  public toggle(key: string): void {
    const opening = this.open() !== key;
    this.open.set(opening ? key : null);
    if (opening) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-list-key="${CSS.escape(key)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /** A button of an opened card, its heart, or an entry of its sheet. */
  public async act(brew: Brew, role: string | undefined): Promise<void> {
    if (role) {
      await this.menu.run(brew, role as BREW_ACTION);
    }
  }

  /** "…" of a card or a long press on it: its sheet "More actions". */
  public async more(brew: Brew, key: string): Promise<void> {
    this.menuFor.set(key);
    const role = await this.menu.pick(brew);
    this.menuFor.set(null);
    await this.act(brew, role);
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
    const settings = this.settings();
    const max = this.maxRating();
    const tally = this.narrowTally();
    const words = {
      done: this.t('LIST_FILTER_DONE'),
      search: this.t('SEARCH'),
      archived: this.t('ARCHIVED'),
      none: (query: string) => this.t('LIST_FILTER_SEARCH_NONE', { query }),
    };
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
      facets: this.facets(),
      range: {
        title: this.t('BREW_DATA_RATING'),
        min: 0,
        max,
        step: settings.brew_rating_steps,
        text: ({ lower, upper }) =>
          `${this.number(lower)}–${this.number(upper)}`,
        pin: rangePin,
      },
      openFacet: (facet, chosen) => this.openFacet(facet, chosen, words),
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
    };
  }

  /** The method a tool belongs to. */
  private methodOfTool(tool: string): string | undefined {
    return this.preparations
      .entries()
      .find((preparation) =>
        preparation.tools.some((one) => one.config.uuid === tool),
      )?.config.uuid;
  }

  /** The properties of the sheet, each with the values it can choose. */
  private facets(): FilterFacet[] {
    const option = (value: string, label: string) => ({ value, label });
    // All by name, the archived too: their brews are filtered as well.
    const named = (
      entries: readonly (Named & { readonly finished?: unknown })[],
    ): FilterOption[] =>
      [...entries]
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        .map((entry) => ({
          ...option(entry.config.uuid, entry.name),
          archived: entry.finished === true,
        }));
    const tools = [...this.facetNames().method_of_preparation_tools].map(
      ([uuid, label]) => option(uuid, label),
    );
    const profiles = filterPressureProfiles(this.brewList.rows()).map(
      (profile) => option(profile, profile),
    );
    const facets: [BrewFacet, FilterFacet['options']][] = [
      ['bean', named(this.beans.entries())],
      ['method_of_preparation', named(this.preparations.entries())],
      ['method_of_preparation_tools', tools],
      ['mill', named(this.mills.entries())],
      [
        'water',
        this.settings().show_water_section ? named(this.waters.entries()) : [],
      ],
      ['profiles', profiles],
    ];
    return [
      ...facets
        .filter(([, options]) => options.length > 0)
        .map(([key, options]) => ({
          key,
          title: this.t(FACET_TITLES[key]),
          options,
        })),
    ];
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

  /** The beans as cards to tick, the other properties as boxes. */
  private openFacet(
    facet: FilterFacet,
    chosen: readonly string[],
    words: FacetWords,
  ): Promise<readonly string[] | undefined> {
    const tablet = this.tabletLayout.tablet();
    return facet.key === 'bean'
      ? BeanPickSheetComponent.pick(this.modalController, tablet, chosen, {
          ...words,
          title: facet.title,
        })
      : pickFacetValues(this.modalController, tablet, facet, chosen, words);
  }

  /** What the sheet chose, as filter, sort and the states offered. */
  private chosenIn(
    chosen: FilterState,
  ): ReturnType<typeof fromBrewFilterState> {
    return fromBrewFilterState(
      chosen,
      this.maxRating(),
      (tool) => this.methodOfTool(tool),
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
          ),
          query,
          references,
        ).length,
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
    return BREW_STATES.filter(
      (state) => state !== 'best_brew' || this.settings().best_brew,
    ).map((state) => ({
      value: state,
      label: this.t(STATE_KEYS[state]),
      count: states.reduce((sum, segment) => sum + tally[segment][state], 0),
    }));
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
