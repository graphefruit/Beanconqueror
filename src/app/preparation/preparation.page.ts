import { NgTemplateOutlet } from '@angular/common';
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
  signal,
  viewChild,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { storedOrReported } from '../../classes/storedOrReported';
import { HeaderComponent } from '../../components/header/header.component';
import { BarTitleComponent } from '../../components/list-head/bar-title.component';
import { HEAD_FILTER } from '../../components/list-head/head-filter';
import { ListHeadComponent } from '../../components/list-head/list-head.component';
import { offerFilterUndo } from '../../components/list-head/offer-filter-undo';
import { ActiveChipsComponent } from '../../components/ui/active-chips/active-chips.component';
import {
  AddButtonComponent,
  ScrollAway,
  WAY_TO_ADD,
} from '../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../components/ui/archive-row/archive-row.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import { toggled, without } from '../../components/ui/list-row/open-cards';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import { SplitViewComponent } from '../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { PREPARATION_ACTION } from '../../enums/preparations/preparationAction';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import {
  focusAfterRender,
  focusWhenShown,
} from '../../services/a11y/focus-when-shown';
import { listStatusAnnouncer } from '../../services/a11y/list-status';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { UIToast } from '../../services/uiToast';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { countKey } from '../../stores/core/count-key';
import { filterSaid } from '../../stores/core/filter-said';
import { DeepReadonly } from '../../stores/core/read-only';
import { PreparationActionRunner } from '../../stores/preparations/preparation-action-runner';
import {
  activeChips,
  afterBack,
  DEFAULT_LIST_STATE,
  filterCount,
  ListRow,
  listRows,
  ListSort,
  listSortOf,
  orderKey,
  paneChoice,
  preparationList,
  PreparationListState,
  showKey,
  showsListStatus,
  storedSortOf,
  styleKey,
  withoutChip,
} from '../../stores/preparations/preparation-list-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { RecentSearches } from '../../stores/recent-searches';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { MachineColumnComponent } from './machine/machine-column.component';
import { MachineWizardComponent } from './machine/machine-wizard.component';
import { PreparationCardComponent } from './preparation-card/preparation-card.component';
import {
  PREPARATION_PANE_TITLE,
  PreparationDetailPaneComponent,
} from './preparation-detail-page/preparation-detail-pane.component';
import { PreparationMenu } from './preparation-menu';

type PreparationEntry = DeepReadonly<IPreparation>;
type Row = ListRow<PreparationEntry>;

const SORTS: readonly ListSort[] = ['lastUsed', 'name', 'style', 'brews'];
const STYLES: readonly PREPARATION_STYLE_TYPE[] = [
  PREPARATION_STYLE_TYPE.POUR_OVER,
  PREPARATION_STYLE_TYPE.ESPRESSO,
  PREPARATION_STYLE_TYPE.FULL_IMMERSION,
  PREPARATION_STYLE_TYPE.PERCOLATION,
];

/** The card in place of an empty list. */
interface EmptyList {
  readonly text: string;
  readonly note: string;
  /** What its button does; none without. */
  readonly button: 'add' | 'search' | 'filters' | undefined;
  readonly action: string;
  /** "Show archive", or ''. */
  readonly second: string;
  readonly live: boolean;
}

/**
 * The methods: a head with title, search and "Sort and filter", the
 * cards, archived hits of a search under their own head and the archive row
 * at the end. The archive is a state of the list: Back leaves it first. Each
 * card opens on its own; More and a long press open the same menu.
 */
@Component({
  selector: 'preparation',
  templateUrl: './preparation.page.html',
  styleUrl: './preparation.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': 'split()' },
  imports: [
    TranslatePipe,
    NgTemplateOutlet,
    SplitViewComponent,
    PreparationDetailPaneComponent,
    MachineColumnComponent,
    MachineWizardComponent,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    ActiveChipsComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
    EmptyStateComponent,
    PreparationCardComponent,
    VirtualListComponent,
    VirtualRowDirective,
    IonHeader,
    IonBackButton,
    IonContent,
    AddButtonComponent,
  ],
})
export class PreparationPage {
  private readonly preparationStore = inject(PreparationStore);
  private readonly usageStore = inject(BrewUsageStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settings = this.settingsStore.settings;
  private readonly uiAlert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly destroyRef = inject(DestroyRef);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly runner = inject(PreparationActionRunner);
  private readonly menu = inject(PreparationMenu);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<Row>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  private readonly listHead = viewChild(ListHeadComponent);
  public readonly rowKey = (row: Row): string => row.key;

  /** The search and the filters; the sort is stored in the settings. */
  private readonly state = signal<PreparationListState>(DEFAULT_LIST_STATE);
  /** The uuids of the open cards. */
  public readonly open = signal<ReadonlySet<string>>(new Set());
  /** The uuid of the card whose menu is open. */
  public readonly menuFor = signal<string | null>(null);
  /** List and detail side by side on a wide tablet. */
  public readonly split = this.tabletLayout.split;
  /** The uuid of the card chosen for the column beside the list. */
  public readonly chosen = signal<string | null>(null);
  public readonly paneTitle = PREPARATION_PANE_TITLE;
  /** The uuid of the method whose machine is being connected in the column. */
  private readonly toConnect = signal<string | null>(null);
  /** The uuid of the method whose machine pages are in the column. */
  private readonly toSetUp = signal<string | null>(null);
  /** Another tab or a page above it can lie over the list. */
  private isInSight = true;
  private readonly wizard = viewChild(MachineWizardComponent);
  /** The terms searched last, on this device only. */
  public readonly recent = new RecentSearches('preparation');
  /** The search is used: the "+" makes room. */
  public readonly typing = signal(false);
  private readonly scroll = new ScrollAway();
  private readonly screenReader = inject(ScreenReaderState).on;
  /** The "+" stays while a screen reader runs, which finds it by order. */
  public readonly addAway = computed(
    () => !this.screenReader() && this.scroll.away(),
  );

  private readonly language = appLanguage();
  private readonly t = appText();

  /** The archive shows only where the settings show archived methods. */
  public readonly archive = computed(
    () => this.settings().show_archived_preparations,
  );
  public readonly shownState = computed((): PreparationListState => {
    const state = {
      ...this.state(),
      ...listSortOf(this.settings().preparation_sort?.OPEN),
    };
    return this.archive() ? state : { ...state, show: 'active' };
  });
  private readonly entries = computed(() => {
    const hidden = this.runner.hidden();
    return this.preparationStore
      .entries()
      .filter((preparation) => !hidden.has(preparation.config.uuid));
  });
  private readonly shown = computed(() =>
    preparationList(
      this.entries(),
      this.usageStore.byPreparation(),
      this.shownState(),
    ),
  );
  public readonly rows = computed(() =>
    listRows(this.shown(), this.shownState(), this.archive()),
  );
  /** The method beside the list: the chosen card, else the first. */
  public readonly pane = computed(() => paneChoice(this.rows(), this.chosen()));
  public readonly paneKey = computed(() => this.pane()?.config.uuid ?? null);
  /** That method, while it stands in the column. */
  public readonly connecting = computed(() => {
    const pane = this.pane();
    return pane?.config.uuid === this.toConnect() ? pane : undefined;
  });
  /** The same for the pages of its machine. */
  public readonly settingUp = computed(() => {
    const pane = this.pane();
    return pane?.config.uuid === this.toSetUp() ? pane : undefined;
  });
  public readonly query = computed(() => this.state().query);
  /** No search and no sort without a method. */
  public readonly searchable = computed(() => this.shown().total > 0);
  public readonly narrowed = computed(() => showsListStatus(this.shownState()));
  public readonly filters = computed(() => filterCount(this.shownState()));
  /** Where Back goes, which names it: from the archive to the current methods. */
  public readonly backTo = computed(() =>
    afterBack(this.shownState()) ? 'PREPARATION_LIST_TITLE' : 'NAV_PROFILE',
  );

  /** "4 of 11 methods". */
  public readonly status = computed(() => {
    const { shown, total } = this.shown();
    const text = countKey('PREPARATION_LIST_STATUS', total, this.language());
    return this.t(text.key, { shown, total });
  });
  private readonly statusSaid = listStatusAnnouncer(
    'preparation-list-status',
    () => {
      const { shown } = this.shown();
      const text = countKey('PREPARATION_LIST_COUNT', shown, this.language());
      return {
        narrowed: this.narrowed(),
        status: this.status(),
        count: this.t(text.key, text.params),
      };
    },
  );
  public readonly chips = computed(() =>
    activeChips(this.shownState()).map((chip) => ({
      key: chip.key,
      label: this.t(chip.label),
    })),
  );
  /** "Sort and filter, sorted by Last used, Newest first, 2 filters set". */
  public readonly filterSay = computed(() => {
    const state = this.shownState();
    const order = this.t('LIST_FILTER_SORTED_SCREEN_READER', {
      sortName: this.t(sortKey(state.sort)),
      orderName: this.t(orderKey(state.sort, state.reversed)),
    });
    return filterSaid(order, this.filters(), this.language(), this.t);
  });
  /**
   * Nothing to reset: no method yet, or only archived ones where the
   * settings hide the archive. The empty list then offers a new method.
   */
  private readonly nothingToReset = computed(
    () => !this.searchable() || !this.narrowed(),
  );

  /**
   * What shows without a row, and what its button does: no current method, with the
   * way to the archive while there is one; nothing in the archive; or nothing found,
   * with a sentence about matching archived methods, where the button takes back the
   * search first and then the filters.
   */
  public readonly empty = computed((): EmptyList | undefined => {
    if (this.rows().length > 0) {
      return undefined;
    }
    const { show, styles } = this.shownState();
    const query = this.state().query.trim();
    if (this.nothingToReset()) {
      return {
        text: this.t('PREPARATION_LIST_EMPTY'),
        note: '',
        button: 'add',
        action: this.t('ADD_PREPARATION'),
        second:
          this.archive() && this.shown().counts.archive > 0
            ? this.t('GREEN_BEAN_LIST_SHOW_ARCHIVE')
            : '',
        live: false,
      };
    }
    if (!query && styles.length === 0) {
      return {
        text: this.t('PREPARATION_LIST_NO_ARCHIVED'),
        note: '',
        button: undefined,
        action: '',
        second: '',
        live: false,
      };
    }
    const archived =
      this.archive() && show === 'active' ? this.shown().archived : 0;
    const note = countKey(
      'PREPARATION_LIST_ARCHIVE_MATCHES',
      archived,
      this.language(),
    );
    return {
      text: query
        ? this.t('PREPARATION_LIST_NO_HITS', { query })
        : this.t('PREPARATION_LIST_NONE_SHOWN'),
      note: archived > 0 ? this.t(note.key, note.params) : '',
      button: query ? 'search' : 'filters',
      action: this.t(query ? 'LIST_SEARCH_RESET' : 'LIST_FILTER_RESET_ALL'),
      second: '',
      live: true,
    };
  });

  /** "Archive · 4 methods" and "In the archive · 1", shown and said. */
  public readonly archiveTexts = computed(() => {
    const list = this.shown();
    const say = (prefix: string, count: number) => {
      const text = countKey(prefix, count, this.language());
      return this.t(text.key, text.params);
    };
    return {
      row: say('PREPARATION_LIST_ARCHIVE_ROW', list.counts.archive),
      rowSay: say('PREPARATION_LIST_ARCHIVE_ROW_SAY', list.counts.archive),
      head: this.t('LIST_IN_ARCHIVE_HEAD'),
      headSay: say('PREPARATION_LIST_IN_ARCHIVE_SAY', list.archiveHits.length),
    };
  });

  public constructor() {
    // Without its column, or with another method in it, the wizard has ended.
    effect(() => {
      if (!this.split() || !this.connecting()) {
        this.toConnect.set(null);
      }
      const machine = this.settingUp();
      if (!this.split() || !machine) {
        this.toSetUp.set(null);
        // A tablet that is turned has no column: the page of the machine goes on alone.
        if (machine && this.isInSight) {
          void this.menu.machineSettings(machine);
        }
      }
    });
    const destroyRef = this.destroyRef;
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
  }

  public ionViewWillLeave(): void {
    this.isInSight = false;
    this.wizard()?.rest();
  }

  public ionViewWillEnter(): void {
    this.isInSight = true;
    this.wizard()?.comeBack();
  }

  public search(query: string): void {
    this.state.update((state) => ({ ...state, query }));
    this.open.set(new Set());
    this.list()?.scrollToTop();
  }

  public async openFilter(): Promise<void> {
    const state = this.shownState();
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      this.filterModel(),
      toFilterState(state),
    );
    if (!chosen) {
      return;
    }
    const sort = storedSortOf(fromFilterState(chosen));
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.settingsCommands.change({ preparation_sort: { OPEN: sort } }),
      ))
    ) {
      return;
    }
    this.state.set({ ...fromFilterState(chosen), query: state.query });
    this.open.set(new Set());
    this.list()?.scrollToTop();
  }

  /** The archive instead of the current methods; focus on its first one. */
  public showArchive(): void {
    this.state.update((state) => ({ ...state, show: 'archive' }));
    this.open.set(new Set());
    this.list()?.scrollToTop();
    const first = this.rows()[0]?.key ?? '';
    this.focusAfterRender(
      `[data-preparation="${CSS.escape(first)}"] button.head`,
    );
  }

  /** The chips move the focus to the next chip; without one it goes to the head. */
  public removeChip(key: string): void {
    const label = this.chips().find((chip) => chip.key === key)?.label;
    this.state.update((state) => withoutChip(state, key));
    this.open.set(new Set());
    this.statusSaid.removed(label ?? '');
    if (this.chips().length === 0) {
      this.focusAfterRender(HEAD_FILTER);
    }
  }

  /**
   * Back to all current methods: the search and the filters cleared, the
   * sort kept; the message after it offers to undo that.
   */
  public resetFilters(): void {
    const before = this.state();
    this.state.set(DEFAULT_LIST_STATE);
    this.focusAfterRender(HEAD_FILTER);
    void offerFilterUndo(this.toast, this.destroyRef, () =>
      this.state.set(before),
    );
  }

  /** The button of the empty list. */
  public async emptyAction(): Promise<void> {
    switch (this.empty()?.button) {
      case 'add':
        await this.add();
        break;
      case 'search':
        this.search('');
        this.listHead()?.focusSearch();
        break;
      case 'filters':
        this.resetFilters();
        break;
    }
  }

  public async add(): Promise<void> {
    await this.uiPreparationHelper.addPreparation();
  }

  public toggle(preparation: PreparationEntry): void {
    const uuid = preparation.config.uuid;
    this.open.update((open) => toggled(open, uuid));
    if (this.open().has(uuid)) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-preparation="${CSS.escape(uuid)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /**
   * The settings of the machine of a method, or for one without a machine the
   * wizard: beside the list where there is a column for it.
   */
  public async openMachine(preparation: PreparationEntry): Promise<void> {
    if (!this.split()) {
      await this.menu.machineSettings(preparation);
      return;
    }
    if (
      preparation.connectedPreparationDevice.type === PreparationDeviceType.NONE
    ) {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.CONNECT_DEVICE,
      );
      this.choose(preparation);
      this.toConnect.set(preparation.config.uuid);
      return;
    }
    this.choose(preparation);
    this.toSetUp.set(preparation.config.uuid);
  }

  /** Back from the pages of a machine, or it is disconnected. */
  public machineClosed(): void {
    this.toSetUp.set(null);
    this.focusPane();
  }

  private focusPane(): void {
    focusAfterRender(this.injector, () =>
      document.getElementById(this.paneTitle),
    );
  }

  /** The wizard in the column has ended. */
  public async machineConnected(
    { config: { uuid } }: PreparationEntry,
    isConnected: boolean,
  ): Promise<void> {
    this.toConnect.set(null);
    const stored = this.entries().find((entry) => entry.config.uuid === uuid);
    if (isConnected && stored) {
      await this.openMachine(stored);
    } else {
      this.focusPane();
    }
  }

  /** Beside the detail: a card shows its method in the column. */
  public choose(preparation: PreparationEntry): void {
    this.toConnect.set(null);
    this.toSetUp.set(null);
    this.chosen.set(preparation.config.uuid);
  }

  /** A key of an opened card, or an entry of its sheet. */
  public async act(preparation: PreparationEntry, role: string): Promise<void> {
    if (
      this.split() &&
      [
        PREPARATION_ACTION.CONNECT_DEVICE as string,
        PREPARATION_ACTION.EDIT_DEVICE_CONNECTION as string,
      ].includes(role)
    ) {
      await this.openMachine(preparation);
      return;
    }
    const uuid = preparation.config.uuid;
    const next = this.neighbour(uuid);
    await this.menu.run(preparation, role, () => {
      this.open.update((open) => without(open, uuid));
      this.moveFocus(next);
    });
  }

  /** "…" of a card or a long press on it: its sheet "More actions". */
  public async more(preparation: PreparationEntry): Promise<void> {
    const uuid = preparation.config.uuid;
    this.menuFor.set(uuid);
    const role = await this.menu.pick(preparation, this.split());
    this.menuFor.set(null);
    await this.act(preparation, role ?? '');
  }

  /**
   * The guard of the route: Back (`to`, where it goes) while the archive
   * shows goes back to the current methods first (12.1); anything else
   * leaves.
   */
  public mayLeave(to?: string): boolean {
    const back = afterBack(this.shownState());
    if (!back || to !== '/home/profile') {
      return true;
    }
    this.state.set(back);
    this.open.set(new Set());
    this.focusAfterRender(HEAD_FILTER);
    return false;
  }

  private filterModel(): FilterSheetModel {
    const counts = this.shown().counts;
    return {
      sorts: SORTS.map((sort) => ({
        value: sort,
        label: this.t(sortKey(sort)),
      })),
      orders: (sort) => [
        this.t(orderKey(sort as ListSort, false)),
        this.t(orderKey(sort as ListSort, true)),
      ],
      only: this.archive()
        ? [
            {
              value: 'archive',
              label: this.t(showKey('archive')),
              count: counts.archive,
            },
          ]
        : [],
      groups: [
        {
          title: this.t('PREPARATION_LIST_STYLES'),
          options: STYLES.map((style) => ({
            value: style,
            label: this.t(styleKey(style)),
          })),
        },
      ],
      result: (chosen) => {
        const { shown } = preparationList(
          this.entries(),
          this.usageStore.byPreparation(),
          { ...fromFilterState(chosen), query: this.state().query },
        );
        const text = countKey('PREPARATION_LIST_COUNT', shown, this.language());
        return this.t(text.key, text.params);
      },
    };
  }

  /** The card after `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const cards = this.rows().filter((row) => row.kind === 'card');
    const at = cards.findIndex((row) => row.key === uuid);
    return (cards[at + 1] ?? cards[at - 1])?.key;
  }

  /** Once a card has left the list: the card `uuid`, else the archive row, else the way to add. */
  private moveFocus(uuid: string | undefined): void {
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const target =
          (uuid &&
            root.querySelector<HTMLElement>(
              `[data-preparation="${CSS.escape(uuid)}"] button.head`,
            )) ||
          root.querySelector<HTMLElement>('app-archive-row button') ||
          root.querySelector<HTMLElement>(WAY_TO_ADD);
        focusWhenShown(target);
      },
      { injector: this.injector },
    );
  }

  private focusAfterRender(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }
}

function sortKey(sort: ListSort): string {
  return `PREPARATION_LIST_SORT_${sort.toUpperCase()}`;
}

function toFilterState(state: PreparationListState): FilterState {
  return {
    sort: state.sort,
    reversed: state.reversed,
    only: state.show === 'archive' ? ['archive'] : [],
    picked: state.styles,
  };
}

/** The sheet sets only the values the list offered it. */
function fromFilterState(state: FilterState): PreparationListState {
  return {
    ...DEFAULT_LIST_STATE,
    sort: state.sort as ListSort,
    reversed: state.reversed,
    show: state.only.includes('archive') ? 'archive' : 'active',
    styles: state.picked as PREPARATION_STYLE_TYPE[],
  };
}

export default PreparationPage;
