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
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

import {
  IonContent,
  IonHeader,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { scanOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { leadUpWithHardwareBack } from '../../classes/angular/lead-one-level-up';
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
import { offerFilterUndo } from '../../components/list-head/offer-filter-undo';
import {
  ActiveChip,
  ActiveChipsComponent,
} from '../../components/ui/active-chips/active-chips.component';
import {
  AddButtonComponent,
  ScrollAway,
  WAY_TO_ADD,
} from '../../components/ui/add-button/add-button.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import {
  bringIntoView,
  revealCard,
} from '../../components/ui/list-row/reveal-card';
import {
  SplitShown,
  SplitViewComponent,
} from '../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import QR_TRACKING from '../../data/tracking/qrTracking';
import { BEAN_ACTION } from '../../enums/beans/beanAction';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import {
  focusAfterRender,
  focusWhenShown,
} from '../../services/a11y/focus-when-shown';
import { listStatusAnnouncer } from '../../services/a11y/list-status';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { OnDeviceAiCapability } from '../../services/aiBeanImport/on-device-ai-capability';
import { BeanSortFilterHelperService } from '../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { IntentHandlerService } from '../../services/intentHandler/intent-handler.service';
import { NFC_PORT, NfcState } from '../../services/ports/nfc-port';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { BeanRole, ShowBean } from '../../stores/beans/bean-action-rules';
import {
  beanBeside,
  BesideList,
  rowHolds,
} from '../../stores/beans/bean-beside-rules';
import { beanLevelLabels } from '../../stores/beans/bean-card-rules';
import {
  beanFilterChips,
  beanFilterCounts,
  beanFilterOnly,
  beanFilterSaid,
} from '../../stores/beans/bean-filter-sheet-rules';
import {
  BEAN_STATE_NAMES,
  BEAN_STATES,
  beanFilterCount,
  beanFilterValues,
  BeanListResult,
  beanListRows,
  BeanRow,
  beansByName,
  BeanSegment,
  beanSheetCounts,
  offeredStates,
  segmentOf,
  START_STATES,
  withoutBeanFilterValue,
} from '../../stores/beans/bean-list-rules';
import {
  reportedCode,
  scanButtonLabel,
} from '../../stores/beans/bean-scan-rules';
import {
  extendedBeanSorts,
  MAIN_BEAN_SORTS,
} from '../../stores/beans/bean-sheet-rules';
import { BeanUsageStore, NO_USAGE } from '../../stores/beans/bean-usage.store';
import { BeanStore } from '../../stores/beans/bean.store';
import { PackGroupStore } from '../../stores/beans/pack-group.store';
import { PackJoinStore } from '../../stores/beans/pack-join.store';
import { PackPart } from '../../stores/beans/pack-page-rules';
import { CardLevel } from '../../stores/core/card-level-rules';
import { countKey } from '../../stores/core/count-key';
import { stateHeadWords } from '../../stores/core/list-states';
import { DeepReadonly } from '../../stores/core/read-only';
import { RecentSearches } from '../../stores/recent-searches';
import { portionNumbers } from '../../stores/roasts/roast-rules';
import { isAiImportOffered } from '../../stores/settings/ai-provider-rules';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import {
  settingEntry,
  settingPath,
  SETTINGS_PATH,
} from '../../stores/settings/settings-registry';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BEAN_CARD_VIEWS_LINK } from '../fields/card-views-link';
import { SubordinateHeadingsDirective } from '../profile/subordinate-headings.directive';
import { AiImportFlow } from './ai-import/ai-import-flow';
import type { AiImportOutcome } from './ai-import/ai-import.page';
import { BeanCardComponent } from './bean-card/bean-card.component';
import { BeanFilterParts, type NarrowingParts } from './bean-filter-parts';
import { BeanFormComponent } from './bean-form/bean-form.component';
import {
  BEAN_FORM_AI_ROLE,
  BEAN_FORM_SCAN_ROLE,
} from './bean-form/bean-quick-start.component';
import { BeanJoinFlow } from './bean-join/bean-join-flow';
import { BeanSameHintComponent } from './bean-join/bean-same-hint.component';
import { BeanMenu } from './bean-menu';
import {
  BeanPacksComponent,
  PackTarget,
} from './bean-packs/bean-packs.component';
import {
  BeanScanComponent,
  BeanScanResult,
} from './bean-scan/bean-scan.component';
import { BeansDetailComponent } from './beans-detail/beans-detail.component';

type BeanEntry = DeepReadonly<IBean>;
type Row = BeanRow<BeanEntry>;

/**
 * A form in the right column: of `bean` as it was when Edit was chosen, as a copy the store
 * hands later would reset it, or of a new one.
 */
interface PaneForm {
  readonly bean?: BeanEntry;
  readonly aiImport: boolean;
  /** The uuids stored when it opened, which tell the new bean. */
  readonly before: ReadonlySet<string>;
}

/** What changes neither the values of a bean nor the right column: a form there stays. */
const KEEPS_FORM: ReadonlySet<BeanRole> = new Set<BeanRole>([
  'BREW',
  BEAN_ACTION.TOGGLE_FAVOURITE,
  BEAN_ACTION.SHOW_BREWS,
  BEAN_ACTION.PHOTO_GALLERY,
  BEAN_ACTION.SHARE,
  BEAN_ACTION.SHARE_IMAGE,
  BEAN_ACTION.GENERATE_INTERNAL_SHARE_CODE,
  BEAN_ACTION.COPY_FROZEN_ID,
  BEAN_ACTION.REPEAT_LAST_OR_BEST_BREW,
]);

/** The card stands for several beans. */
function isShared(row: Row | undefined): boolean {
  return !!row && (!!row.packs || row.portions.length > 1);
}

/** The height of a closed card in each view, before it is measured. */
const BEAN_CARD_ESTIMATE: Readonly<Record<CardLevel, number>> = {
  compact: 74,
  standard: 148,
  detailed: 300,
};

/**
 * The beans: a head with title, search and "Sort and filter",
 * a chip for each filter value, the cards of the beans in stock. The boxes
 * under "Show" in the sheet add frozen and archived beans or take the
 * stock away, "Only favourites" narrows them; a search finds over all
 * states. With several states the cards go by state under a head each.
 * One card is open at a time; "…" and a long press open the sheet "More
 * actions". On a wide screen a card chooses the bean shown in a column beside
 * the list, where it is edited and a new one added, too; a second tap opens
 * the card. Changes in a form there are asked about before it goes
 * (`mayLeave`). The sort and the filters are stored as those of the beans in
 * stock were, the states are not.
 */
@Component({
  selector: 'beans',
  templateUrl: './beans.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Two columns as in the lists of the equipment.
  styleUrls: ['../equipment/equipment-list.page.scss', './beans.page.scss'],
  host: { class: 'bq-page', '[class.bq-split-page]': "layout() !== 'list'" },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    BeanCardComponent,
    BeanSameHintComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    BarTitleComponent,
    ListHeadComponent,
    GroupHeadComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    AddButtonComponent,
    SplitViewComponent,
    BeansDetailComponent,
    BeanPacksComponent,
    BeanFormComponent,
    SubordinateHeadingsDirective,
    IonHeader,
    IonContent,
  ],
})
export class BeansPage {
  private readonly uiLog = inject(UILog);
  private readonly beanStore = inject(BeanStore);
  private readonly packGroups = inject(PackGroupStore);
  private readonly packJoin = inject(PackJoinStore);
  private readonly joinFlow = inject(BeanJoinFlow);
  private readonly usageStore = inject(BeanUsageStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settings = this.settingsStore.settings;
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly intenthandler = inject(IntentHandlerService);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly platform = inject(Platform);
  private readonly modalController = inject(ModalController);
  private readonly beanSortFilterHelper = inject(BeanSortFilterHelperService);
  private readonly onDeviceAi = inject(OnDeviceAiCapability);
  private readonly aiImportFlow = inject(AiImportFlow);
  private readonly router = inject(Router);
  private readonly uiAlert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  public readonly menu = inject(BeanMenu);
  private readonly t = appText();
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<Row>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  private readonly listHead = viewChild(ListHeadComponent);
  public readonly rowKey = (row: Row): string => row.key;
  /** The view of the cards, chosen in the sheet "View". */
  public readonly cardLevel: CardViewSheet = injectCardViewSheet('BEANS', {
    link: { label: 'CARD_LEVEL_EDIT', hint: 'CARD_LEVEL_EDIT_BEANS' },
    url: BEAN_CARD_VIEWS_LINK,
  });
  /** The height of a card before it is measured, by the view. */
  public readonly estimate = computed(
    () => BEAN_CARD_ESTIMATE[this.cardLevel.level()],
  );

  public readonly query = signal('');
  /** The states ticked under "Show", of those the settings offer. */
  private readonly chosenStates = signal<readonly BeanSegment[]>(START_STATES);
  private readonly states = computed(() =>
    offeredStates(this.chosenStates(), this.offeredStates()),
  );
  /** The key of the open card. */
  public readonly open = signal<string | null>(null);
  /** The uuid of a bag just bought, until another card is opened. */
  public readonly bought = signal<string | undefined>(undefined);
  /** That bag keeps its row where the card does not list all. */
  public readonly kept = signal<string | undefined>(undefined);
  /** The uuid of the bean whose sheet is open. */
  public readonly menuFor = signal<string | null>(null);
  /** The terms searched last, on this device only. */
  public readonly recent = new RecentSearches('bean');
  /** The search is used: the "+" makes room. */
  public readonly typing = signal(false);
  private readonly scroll = new ScrollAway();
  private readonly screenReader = inject(ScreenReaderState).on;
  /** The "+" stays while a screen reader runs, which finds it by order. */
  public readonly addAway = computed(
    () => !this.screenReader() && this.scroll.away(),
  );

  private readonly language = appLanguage();

  private readonly filterParts = inject(BeanFilterParts);
  /** The filter that lets every bean pass. */
  private readonly none = this.filterParts.none;
  /** As the beans in stock stored it before the states became filters. */
  private readonly filter = computed((): IBeanPageFilter =>
    this.filterParts.read(this.settings().bean_filter?.OPEN),
  );
  private readonly sort = computed(
    (): IBeanPageSort =>
      (this.settings().bean_sort?.OPEN as IBeanPageSort | undefined) ?? {
        sort_after: BEAN_SORT_AFTER.UNKOWN,
        sort_order: BEAN_SORT_ORDER.UNKOWN,
      },
  );

  /** The stored beans the list can show: archived ones only where the settings show the archive. */
  private readonly entries = computed(() => {
    const archive = this.settings().show_archived_beans === true;
    return this.beanStore
      .entries()
      .filter((bean) => archive || segmentOf(bean) !== 'archive');
  });

  /**
   * The beans in stock, the archive where the settings show it, and the frozen ones while
   * freezing is on or there still are some: switched off, it must not hide coffee.
   */
  private readonly offeredStates = computed((): BeanSegment[] => {
    const settings = this.settings();
    const frozen =
      settings.freeze_coffee_beans === true ||
      this.entries().some((bean) => segmentOf(bean) === 'frozen');
    return [
      'open',
      ...(frozen ? ['frozen' as const] : []),
      ...(settings.show_archived_beans === true ? ['archive' as const] : []),
    ];
  });

  private readonly named = computed(() => beansByName(this.entries()));

  public readonly rows = computed(() =>
    this.listOf(this.filter(), this.sort(), this.states()),
  );
  /** List and bean side by side. */
  public readonly split = this.tabletLayout.split;
  /** The uuid of the bean beside the list. */
  public readonly chosen = linkedSignal<
    BesideList<BeanEntry>,
    string | undefined
  >({
    source: () => ({
      rows: this.rows().rows,
      stored: this.beanStore.byUuid(),
    }),
    computation: (list, previous) =>
      beanBeside(
        list,
        previous?.value === undefined
          ? undefined
          : { uuid: previous.value, list: previous.source },
      ),
  });
  /**
   * The bags beside the list, of a card for several of them, until a single bean is chosen;
   * kept while another one of them is the chosen bean, also where its card is hidden.
   */
  private readonly packsOfChosen = linkedSignal<
    string | undefined,
    { readonly uuid?: string; readonly key?: string }
  >({
    source: this.chosen,
    computation: (uuid, previous) => {
      const before = previous?.value;
      if (before && before.uuid === uuid) {
        return before;
      }
      const own = uuid && this.packGroups.keyOf(uuid);
      const row = this.rowOf(uuid);
      return own && (own === before?.key || isShared(row))
        ? { uuid, key: own }
        : { uuid };
    },
  });
  public readonly packsBeside = computed((): readonly string[] => {
    const { key } = this.packsOfChosen();
    return key && this.packGroups.place(key) ? [key] : [];
  });
  /** The part of them asked for from a card, until they have gone there. */
  public readonly packTarget = signal<PackTarget | undefined>(undefined);
  /** The form in the right column, one at most; it stays when the tablet is turned. */
  public readonly forms = signal<readonly PaneForm[]>([]);
  public readonly forming = computed(() => this.forms().length > 0);
  private readonly paneForm = viewChild<BeanFormComponent>('paneForm');
  /** Beside each other, or on a tablet turned upright the form alone. */
  public readonly layout = computed((): SplitShown =>
    this.split() ? 'both' : this.forming() ? 'detail' : 'list',
  );
  /** The bean beside the list, none without one to show. */
  public readonly beside = computed((): readonly BeanEntry[] => {
    const bean = this.beanStore.byUuid().get(this.chosen() ?? '');
    return bean ? [bean] : [];
  });
  /** The card marked in the list: the one of the bean shown or edited beside it. */
  public readonly currentKey = computed(() => {
    const [form] = this.forms();
    // Archived by a brew from its card, the bean in the form is no longer the chosen one.
    const uuid = form ? form.bean?.config.uuid : this.chosen();
    return this.rowOf(uuid)?.key;
  });
  /** The heading that names the right column, which is no region without a bean or a form. */
  public readonly paneTitle = computed(() =>
    this.forming()
      ? 'bean-form-title'
      : this.beside().length > 0
        ? 'bean-pane-title'
        : undefined,
  );
  /** Counted over all stored beans, so thawed portions keep their place. */
  public readonly portionNumbers = computed(() =>
    portionNumbers(this.beanStore.entries()),
  );
  /** The cards go by state, each under a head that names it. */
  public readonly grouped = computed(
    () => this.rows().rows[0]?.head !== undefined,
  );
  public readonly searchable = computed(() => this.entries().length > 0);
  public readonly filters = computed(() =>
    beanFilterCount(this.filter(), this.none(), this.states()),
  );
  public readonly narrowed = computed(
    () => this.filters() > 0 || this.query().trim() !== '',
  );

  /** How many coffees are there more than once, while that is suggested: 0 among hits and filters. */
  public readonly sameNamed = computed(() =>
    this.packJoin.suggests() && !this.narrowed()
      ? this.packJoin.suggestions().length
      : 0,
  );

  /** "4 of 312 beans". */
  public readonly status = computed(() => {
    const text = countKey(
      'BEAN_LIST_STATUS',
      this.entries().length,
      this.language(),
    );
    return this.t(text.key, {
      shown: this.rows().shown,
      total: this.entries().length,
    });
  });
  private readonly statusSaid = listStatusAnnouncer('bean-list-status', () => {
    const text = countKey(
      'BEAN_LIST_COUNT',
      this.rows().shown,
      this.language(),
    );
    return {
      narrowed: this.narrowed(),
      status: this.status(),
      count: this.t(text.key, text.params),
    };
  });
  /** A chip for each filter value, in the words of the sheet. */
  public readonly chips = computed((): ActiveChip[] => {
    const filter = this.filter();
    return beanFilterChips(
      beanFilterValues(filter, this.none(), this.states()),
      filter,
      this.filterParts.words(),
    );
  });
  /** The head over the cards of each state: "Frozen · 3", said "Frozen, 3 beans". */
  public readonly stateHeads = computed(() => {
    return stateHeadWords(
      this.rows().rows,
      BEAN_STATES,
      (state) => this.t(BEAN_STATE_NAMES[state]),
      (count) => {
        const text = countKey('BEAN_LIST_COUNT', count, this.language());
        return this.t(text.key, text.params);
      },
    );
  });
  /** "Sort and filter, sorted by bean name, ascending, 2 filters set". */
  public readonly filterSay = computed(() =>
    beanFilterSaid({ sort: this.sort() }, this.filters(), this.sortChoices(), {
      t: (key, params) => this.t(key, params),
      language: this.language(),
    }),
  );

  /**
   * What shows without a card: no bean yet; none in stock, with what the archive holds
   * and a way there; or nothing found, where the button takes back the search first and
   * then the filters.
   */
  public readonly empty = computed(() => {
    const { rows, archived } = this.rows();
    if (rows.length > 0) {
      return undefined;
    }
    const inArchive = (prefix: string) => {
      const text = countKey(prefix, archived, this.language());
      return archived > 0 ? this.t(text.key, text.params) : '';
    };
    // Without a bean to find, search and filters stored from before hide none.
    if (!this.narrowed() || !this.searchable()) {
      return {
        text: this.t(
          this.beanStore.entries().length > 0
            ? 'PAGE_BEANS_LIST_YOU_GOT_NO_FRESH_BEANS'
            : 'BEAN_LIST_EMPTY',
        ),
        note: inArchive('BEAN_LIST_IN_ARCHIVE'),
        action: this.t('ADD_BEAN'),
        second: archived > 0 ? this.t('GREEN_BEAN_LIST_SHOW_ARCHIVE') : '',
        live: false,
      };
    }
    const query = this.query().trim();
    return {
      text: query
        ? this.t('BEAN_LIST_NO_HITS', { query })
        : this.t('BEAN_LIST_NONE_SHOWN'),
      note: inArchive('BEAN_LIST_ARCHIVE_MATCHES'),
      action: this.t(query ? 'LIST_SEARCH_RESET' : 'LIST_FILTER_RESET_ALL'),
      second: '',
      live: true,
    };
  });

  /** The empty list itself has the button "Reset filters", so the chips need none. */
  public readonly emptyResetsFilters = computed(
    () => this.empty()?.live === true && this.query().trim() === '',
  );

  private readonly sortChoices = computed(() => [
    ...MAIN_BEAN_SORTS,
    ...extendedBeanSorts(this.settings().bean_manage_parameters),
  ]);

  /** Whether this device reads NFC tags, for the name of "Scan pack". */
  private readonly nfcState = signal<NfcState>('none');
  public readonly scanLabel = computed(() => scanButtonLabel(this.nfcState()));

  public constructor() {
    addIcons({ scanOutline });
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
    void inject(NFC_PORT)
      .state()
      .then((state) => this.nfcState.set(state));
    leadUpWithHardwareBack(this.forming, () => void this.leaveForm());
    const destroyRef = this.destroyRef;
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
  }

  public search(query: string): void {
    this.query.set(query);
    this.open.set(null);
    this.list()?.scrollToTop();
  }

  public async openFilter(): Promise<void> {
    const parts = this.filterParts.of(this.entries(), {
      filter: this.filter(),
      sort: this.sort(),
    });
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      this.filterModel(parts),
      { ...parts.state, show: this.states() },
    );
    if (!chosen) {
      return;
    }
    const { filter, sort } = parts.listing(chosen);
    const states = this.statesOf(chosen);
    if (!(await this.store(filter, sort))) {
      return;
    }
    this.chosenStates.set(states);
    this.open.set(null);
    this.list()?.scrollToTop();
  }

  /**
   * Back to all beans in stock: search, filters and states cleared, the sort
   * kept; the message after it offers to undo that.
   */
  public async resetFilters(): Promise<void> {
    const before = {
      filter: this.filter(),
      states: this.states(),
      query: this.query(),
    };
    if (!(await this.store(this.none(), this.sort()))) {
      return;
    }
    this.chosenStates.set(START_STATES);
    this.query.set('');
    this.focusOn(HEAD_FILTER);
    void offerFilterUndo(this.toast, this.destroyRef, async () => {
      if (!(await this.store(before.filter, this.sort()))) {
        return false;
      }
      this.chosenStates.set(before.states);
      this.query.set(before.query);
      return true;
    });
  }

  /** The × of a chip: only its value goes; with none left the focus goes to the head. */
  public async removeChip(key: string): Promise<void> {
    const label = this.chips().find((chip) => chip.key === key)?.label;
    const next = withoutBeanFilterValue(
      this.filter(),
      this.none(),
      this.states(),
      key,
    );
    if (!(await this.store(next.filter, this.sort()))) {
      return;
    }
    this.chosenStates.set(next.states);
    this.open.set(null);
    this.statusSaid.removed(label ?? '');
    if (this.chips().length === 0) {
      this.focusOn(HEAD_FILTER);
    }
  }

  /** The button of the empty list: add a bean, or take back the search, else the filters. */
  public async emptyAction(): Promise<void> {
    if (!this.empty()?.live) {
      await this.add();
    } else if (this.emptyResetsFilters()) {
      await this.resetFilters();
    } else {
      this.search('');
      this.listHead()?.focusSearch();
    }
  }

  /** "Show archive" of the list without a bean in stock: the archived beans alone. */
  public showArchive(): void {
    this.chosenStates.set(['archive']);
    this.open.set(null);
    this.list()?.scrollToTop();
    this.focusOn('[data-bean] button.head');
  }

  /** A new bean; its page may hand over to the scan or the import from photos. */
  public async add(): Promise<void> {
    const aiImport = this.isAiImportAvailable();
    if (this.split()) {
      await this.openForm({ aiImport, before: this.storedUuids() });
      return;
    }
    const before = this.storedUuids();
    const role = await this.uiBeanHelper.openBeanForm({
      quickStart: true,
      aiImport,
    });
    // The tablet may have been turned or unfolded meanwhile.
    this.showAdded(before);
    await this.handOver(role);
  }

  /** From a new bean to the scan or the import from photos. */
  public async handOver(role: string | undefined): Promise<void> {
    if (role === BEAN_FORM_SCAN_ROLE) {
      await this.scan();
    } else if (role === BEAN_FORM_AI_ROLE) {
      await this.aiImport();
    }
  }

  /**
   * A tap on a card: opens or closes it; beside the details it chooses the bean they show,
   * and only the card of that one opens and closes.
   */
  public async tap(row: Row): Promise<void> {
    if (!this.split() || (row.key === this.currentKey() && !this.forming())) {
      this.toggle(row);
    } else if (await this.mayLeave()) {
      this.show(row.bean);
    }
  }

  /**
   * The bean in the right column, in place of a form there; `alone`, from its own sheet, also
   * one of several bags, else its card tells.
   */
  private show(bean: BeanEntry, alone = false): void {
    const formed = this.forming();
    const { uuid } = bean.config;
    const key = alone ? undefined : this.packGroups.keyOf(uuid);
    this.forms.set([]);
    this.packTarget.set(undefined);
    this.chosen.set(uuid);
    this.packsOfChosen.set(
      key && isShared(this.rowOf(uuid)) ? { uuid, key } : { uuid },
    );
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.DETAIL,
    );
    // The question before took the focus from the card.
    if (formed) {
      this.focusCard(this.currentKey());
    }
  }

  private async openForm(form: PaneForm): Promise<void> {
    if (!(await this.mayLeave())) {
      return;
    }
    if (form.bean) {
      this.chosen.set(form.bean.config.uuid);
    }
    this.forms.set([form]);
    this.focusOn('#bean-form-title');
  }

  /**
   * The form in the right column is done: back to the bean, after adding to the new one,
   * with the focus on Edit; without a column on its card.
   */
  public formClosed(form: PaneForm, saved: boolean): void {
    this.forms.set([]);
    if (saved && !form.bean) {
      this.showAdded(form.before);
    }
    if (!this.split()) {
      const key = this.currentKey();
      if (key !== undefined) {
        // The list draws only the cards near the screen.
        this.list()?.scrollToKey(key);
        this.focusCard(key);
      }
      return;
    }
    focusAfterRender(this.injector, () => {
      const edit = this.host.nativeElement.querySelector<HTMLElement>(
        ':is(app-detail-bar .edit, app-bean-packs app-bean-pack-rows .open)',
      );
      return edit ?? this.host.nativeElement.querySelector(WAY_TO_ADD);
    });
  }

  /** Android back: the form first, asked about its changes, before the page is left. */
  private async leaveForm(): Promise<void> {
    const [form] = this.forms();
    if (form && (await this.mayLeave())) {
      this.formClosed(form, false);
    }
  }

  /**
   * Whether the right column may show something else, or the page be left
   * (the guard of its route): at once without a form or its changes.
   */
  public mayLeave(): Promise<boolean> {
    const form = this.forming() ? this.paneForm() : undefined;
    return form ? form.confirmLeave() : Promise.resolve(true);
  }

  private storedUuids(): ReadonlySet<string> {
    return new Set(this.beanStore.byUuid().keys());
  }

  /** The bean added since `before` beside the list, which scrolls to its card. */
  private showAdded(before: ReadonlySet<string>): void {
    const added = [...this.storedUuids()].find((uuid) => !before.has(uuid));
    if (added === undefined || this.forming()) {
      return;
    }
    this.chosen.set(added);
    const key = this.currentKey();
    if (key !== undefined && this.split()) {
      this.list()?.scrollToKey(key);
    }
  }

  private rowOf(uuid: string | undefined): Row | undefined {
    return uuid === undefined
      ? undefined
      : this.rows().rows.find((row) => rowHolds(row, uuid));
  }

  public toggle(row: Row): void {
    const opening = this.open() !== row.key;
    this.bought.set(undefined);
    this.kept.set(undefined);
    this.open.set(opening ? row.key : null);
    if (opening) {
      const uuid = row.bean.config.uuid;
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-bean="${CSS.escape(uuid)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /**
   * A button of an opened card or of the right column, or an entry of the sheet. What would
   * change or replace a form in the column asks about its changes first. Beside the list
   * the details show and edit in the column.
   */
  public async act(bean: BeanEntry, picked: string | undefined): Promise<void> {
    const role = picked as BeanRole | undefined;
    if (role !== undefined && this.forming() && !KEEPS_FORM.has(role)) {
      if (!(await this.mayLeave())) {
        return;
      }
      this.forms.set([]);
    }
    if (role === 'PACKS') {
      await this.showPacks(bean);
    } else if (this.split() && role === BEAN_ACTION.EDIT) {
      await this.openForm({ bean, aiImport: false, before: new Set() });
    } else if (this.split() && role === BEAN_ACTION.DETAIL) {
      this.show(bean, true);
    } else {
      await this.carryOut(bean, role);
    }
  }

  /** The first of the bags with the same name, to join them or never to be asked again. */
  public async answerSuggestion(): Promise<void> {
    const [suggestion] = this.packJoin.suggestions();
    if (!suggestion || !(await this.mayLeave())) {
      return;
    }
    this.forms.set([]);
    await this.joinFlow.answer(suggestion, {
      show: (uuid) => this.showJoined(uuid),
      declined: () => this.focusSuggestion(),
      undone: this.undoneInList,
    });
  }

  public putSuggestionsAside(): void {
    this.packJoin.putSuggestionsAside();
    this.focusSuggestion();
  }

  /** The next suggestion, else the title. */
  private focusSuggestion(): void {
    this.focusOn(
      this.sameNamed() > 0 ? 'app-bean-same-hint .open' : '#bean-list-title',
    );
  }

  /** All bags of the coffee of `bean`, or all portions of its bag: in the column, else over the list. */
  public async showPacks(bean: BeanEntry, part?: PackPart): Promise<void> {
    if (!(await this.mayLeave())) {
      return;
    }
    const { uuid } = bean.config;
    const key = this.packGroups.keyOf(uuid);
    if (!key) {
      return;
    }
    if (this.split()) {
      this.forms.set([]);
      this.chosen.set(uuid);
      this.packsOfChosen.set({ uuid, key });
      this.packTarget.set(part && { part });
      return;
    }
    await this.uiBeanHelper.showPacks(key, this.menu, {
      part,
      show: this.showInList,
      undone: this.undoneInList,
    });
  }

  /** The page of the bags shows a bean that is not among them. */
  public readonly showInList: ShowBean = (uuid, isBought) => {
    this.chosen.set(uuid);
    return isBought
      ? this.showBought(uuid, uuid, undefined)
      : this.reveal(uuid, undefined);
  };
  public readonly undoneInList = (): void => this.focusOn('#bean-list-title');

  /** "All details" of the card of a bag in portions: among the other bags of its group, where it has one. */
  public partOf(row: Row): PackPart | undefined {
    return !row.packs &&
      segmentOf(row.bean) === 'frozen' &&
      this.packGroups.groupOf().has(row.bean.config.uuid)
      ? 'frozen'
      : undefined;
  }

  private async carryOut(
    bean: BeanEntry,
    role: BeanRole | undefined,
  ): Promise<void> {
    const uuid = bean.config.uuid;
    const before = this.storedUuids();
    const listed = this.rowOf(uuid) !== undefined;
    const next = this.neighbour(uuid);
    const sibling = this.sibling(uuid);
    let moved = false;
    await this.menu.run(
      bean,
      role,
      () => {
        moved = true;
        if (sibling) {
          // The card of the other bags stays, open as it was.
          this.focusCardOf(sibling, next, true);
        } else {
          this.moveFocus(next);
        }
      },
      (shown, isBought) => {
        moved = true;
        if (role === 'JOIN') {
          this.showJoined(shown);
          return undefined;
        }
        this.chosen.set(shown);
        return isBought
          ? this.showBought(shown, uuid, next)
          : this.reveal(shown, next);
      },
      () => this.focusOn('#bean-list-title'),
    );
    if (role === BEAN_ACTION.REPEAT) {
      this.showAdded(before);
    }
    // A card that leaves the list by a filter, such as a favourite under
    // "Only favourites" whose heart is tapped, takes the focus along.
    if (!moved && listed && !this.rowOf(uuid)) {
      this.moveFocus(next);
    }
  }

  /** Another bag on the card of several bags that holds `uuid`. */
  private sibling(uuid: string): string | undefined {
    return this.rowOf(uuid)?.packs?.beans.find(
      (bean) => bean.config.uuid !== uuid,
    )?.config.uuid;
  }

  /** "…" of a card, a long press on it, a `portion` of a bag or the row of one of several bags (`pack`): its sheet. */
  public async more(
    bean: BeanEntry,
    portion = false,
    pack = false,
  ): Promise<void> {
    this.menuFor.set(bean.config.uuid);
    let role: BeanRole | undefined;
    try {
      // The choice "Share …" is a level of the sheet: "…" stays expanded.
      role = await this.menu.pick(bean, {
        portion,
        ...(pack ? { pack } : {}),
        ...(this.isBeside(bean) ? { inDetail: true } : {}),
      });
    } finally {
      this.menuFor.set(null);
    }
    await this.act(bean, role);
  }

  /** "…" of the card of several bags, the `bean` the first of them, or a long press on it. */
  public async morePacks(bean: BeanEntry): Promise<void> {
    this.menuFor.set(bean.config.uuid);
    let role: BeanRole | undefined;
    try {
      role = await this.menu.pickPacks(bean);
    } finally {
      this.menuFor.set(null);
    }
    await this.act(bean, role);
  }

  /** The right column shows the details of `bean`, which edit in their bar; the page of its bags does not. */
  private isBeside(bean: BeanEntry): boolean {
    return (
      this.split() &&
      !this.forming() &&
      this.packsBeside().length === 0 &&
      bean.config.uuid === this.beside()[0]?.config.uuid
    );
  }

  /** The beans that pass `filter`, sorted, as the cards of `states`. */
  private listOf(
    filter: IBeanPageFilter,
    sort: IBeanPageSort,
    states: readonly BeanSegment[],
  ) {
    const query = this.query();
    const passed = this.beanSortFilterHelper.initializeBeansView(
      'all',
      this.named(),
      query.toLowerCase(),
      sort,
      filter,
      this.settings().bean_rating,
    );
    return beanListRows(passed, {
      query,
      states,
      packs: {
        groups: this.packGroups.groups(),
        groupOf: this.packGroups.groupOf(),
        usageOf: (uuid) => this.usageStore.usage().get(uuid) ?? NO_USAGE,
      },
    });
  }

  private async store(
    filter: IBeanPageFilter,
    sort: IBeanPageSort,
  ): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.settingsCommands.change({
        bean_filter: {
          // A patch keeps what it leaves out; no roaster means none filtered.
          OPEN: { ...filter, bean_roaster: filter.bean_roaster },
        },
        bean_sort: { OPEN: sort },
      }),
    );
  }

  private statesOf(chosen: FilterState): BeanSegment[] {
    return offeredStates(
      (chosen.show ?? []) as BeanSegment[],
      this.offeredStates(),
    );
  }

  private filterModel(parts: NarrowingParts): FilterSheetModel {
    const all = this.listOf(this.none(), this.sort(), START_STATES).counts;
    const offered = this.offeredStates();
    const counts = beanSheetCounts(this.entries(), {
      query: this.query(),
      states: this.states(),
    });
    return {
      sorts: this.sortChoices().map((choice) => ({
        value: choice.after,
        label: this.t(choice.label),
      })),
      orders: () => [this.t('ASCENDING'), this.t('DESCENDING')],
      only: beanFilterOnly(
        counts,
        this.settings().show_roasting_section,
        (key) => this.t(key),
      ),
      // With the stock alone there is nothing to choose.
      ...(offered.length > 1
        ? {
            show: {
              options: offered.map((state) => ({
                value: state,
                label: this.t(BEAN_STATE_NAMES[state]),
                count: all[state],
              })),
              start: START_STATES,
            },
          }
        : {}),
      ...parts.sections,
      ...this.filterCounts(parts),
    };
  }

  /**
   * What the sheet counts for the state chosen: the beans it would show,
   * the favourites and those of each roaster among them, and the archived
   * matches when none shows.
   */
  private filterCounts(
    parts: NarrowingParts,
  ): Pick<FilterSheetModel, 'result' | 'counts' | 'note'> {
    // The result and the note below it ask for the same state in turn.
    let last:
      { chosen: FilterState; list: BeanListResult<BeanEntry> } | undefined;
    let lastCounts: { statesKey: string; map: Map<string, number> } | undefined;
    const listFor = (chosen: FilterState) => {
      if (last?.chosen !== chosen) {
        const { filter, sort } = parts.listing(chosen);
        const list = this.listOf(filter, sort, this.statesOf(chosen));
        last = { chosen, list };
      }
      return last.list;
    };
    return {
      result: (chosen) => {
        const text = countKey(
          'BEAN_LIST_COUNT',
          listFor(chosen).shown,
          this.language(),
        );
        return this.t(text.key, text.params);
      },
      counts: (chosen) => {
        const states = this.statesOf(chosen);
        const statesKey = `${this.query()}\u0000${states.join(',')}`;
        if (lastCounts?.statesKey !== statesKey) {
          const map = beanFilterCounts(
            beanSheetCounts(this.entries(), { query: this.query(), states }),
          );
          lastCounts = { statesKey, map };
        }
        return lastCounts.map;
      },
      // Nothing to show, but the archive holds matches: said so, as the list
      // does once the sheet is closed.
      note: (chosen) => {
        const { shown, archived } = listFor(chosen);
        if (shown > 0 || archived === 0) {
          return '';
        }
        const text = countKey(
          'BEAN_LIST_ARCHIVE_MATCHES',
          archived,
          this.language(),
        );
        return this.t(text.key, text.params);
      },
    };
  }

  /** The card after the one of `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const rows = this.rows().rows;
    const at = rows.findIndex((row) => rowHolds(row, uuid));
    return (rows[at + 1] ?? rows[at - 1])?.bean.config.uuid;
  }

  /**
   * After freezing or thawing: the list scrolls to the card of `uuid`, the
   * bag of its portions as well, which takes the focus. A card the list does
   * not show, such as a thawed bean while only frozen ones show, hands the
   * focus on to `next`. Where only the states ticked hide it, such as a new
   * bag while the beans in stock show, it returns how to show it: its state
   * is added, never without the user's word.
   */
  private reveal(
    uuid: string,
    next: string | undefined,
  ): (() => void) | undefined {
    const hiddenIn = this.hiddenState(uuid);
    this.open.set(null);
    this.focusCardOf(uuid, next);
    return (
      hiddenIn &&
      (() => {
        this.chosenStates.set([...this.states(), hiddenIn]);
        this.reveal(uuid, next);
      })
    );
  }

  /**
   * Scrolls to the card that holds `uuid` and focuses it; without one, that of `next`. With
   * `staysInDetails` a focus still in the details stays there.
   */
  private focusCardOf(
    uuid: string,
    next: string | undefined,
    staysInDetails = false,
  ): void {
    afterNextRender(
      () => {
        if (staysInDetails && this.focusIsInDetails()) {
          return;
        }
        const row = this.rowOf(uuid);
        if (!row) {
          this.moveFocus(next);
          return;
        }
        this.list()?.scrollToKey(row.key);
        this.focusCard(row.key);
      },
      { injector: this.injector },
    );
  }

  /**
   * Opens the card of a bag just bought and focuses its row, or the card where
   * it has one of its own. Where search or filters hide it, the focus goes back
   * to the card of the bag `from`, and it returns how to show it.
   */
  private showBought(
    uuid: string,
    from: string,
    next: string | undefined,
  ): (() => void) | undefined {
    const row = this.rowOf(uuid);
    if (!row) {
      this.focusCardOf(from, next);
      return () => void this.unhide(uuid, from, next);
    }
    this.open.set(row.key);
    this.bought.set(undefined);
    this.kept.set(uuid);
    afterNextRender(() => void this.focusBought(uuid, row), {
      injector: this.injector,
    });
    return undefined;
  }

  /**
   * Opens the card that the bag `uuid` shares with others now and focuses it, in view above
   * the message. Where the list hides that bag, as one in the archive, the others lead to it.
   */
  private showJoined(uuid: string): void {
    const bags = this.packGroups
      .together(this.beanStore.byUuid().get(uuid))
      .map(({ config }) => config.uuid);
    const row =
      this.rowOf(uuid) ??
      this.rows().rows.find((one) => bags.some((bag) => rowHolds(one, bag)));
    if (!row) {
      this.showInList(uuid);
      return;
    }
    this.chosen.set(rowHolds(row, uuid) ? uuid : row.bean.config.uuid);
    this.bought.set(undefined);
    this.kept.set(undefined);
    this.open.set(row.key);
    afterNextRender(() => void this.focusOpened(row), {
      injector: this.injector,
    });
  }

  private async focusOpened(row: Row): Promise<void> {
    if (await this.bringOpened(row.key, () => this.cardOf(row))) {
      this.focusCard(row.key);
    }
  }

  private cardOf({ bean }: Row): Element | null {
    return this.host.nativeElement.querySelector(
      `[data-bean="${CSS.escape(bean.config.uuid)}"]`,
    );
  }

  /** Brings what `find` finds of the opened card `key` into view; false once that was closed or taken back. */
  private async bringOpened(
    key: string,
    find: () => Element | null | undefined,
  ): Promise<boolean> {
    await bringIntoView(this.content(), find, () => {
      if (!this.destroyRef.destroyed) {
        this.list()?.scrollToKey(key);
      }
    });
    return (
      !this.destroyRef.destroyed &&
      this.open() === key &&
      this.rows().rows.some((row) => row.key === key)
    );
  }

  /** The row lights up once it can be seen. */
  private async focusBought(uuid: string, row: Row): Promise<void> {
    const { key, packs } = row;
    const inCard = `[id="portion-${CSS.escape(uuid)}"]`;
    const find = () =>
      packs
        ? this.host.nativeElement.querySelector(inCard)?.closest('li')
        : this.cardOf(row);
    if (!(await this.bringOpened(key, find)) || !this.rowOf(uuid)) {
      return;
    }
    this.bought.set(uuid);
    if (packs) {
      this.focusOn(inCard);
    } else {
      this.focusCard(key);
    }
  }

  /** Shows the beans in stock again, without search and filters, for `uuid`. */
  private async unhide(
    uuid: string,
    from: string,
    next: string | undefined,
  ): Promise<void> {
    if (await this.store(this.none(), this.sort())) {
      this.query.set('');
      this.chosenStates.set(
        offeredStates(['open', ...this.states()], this.offeredStates()),
      );
      this.showBought(uuid, from, next);
    }
  }

  /** The state of `uuid` where the list hides it only because that state is not ticked. */
  private hiddenState(uuid: string): BeanSegment | undefined {
    const bean = this.beanStore.byUuid().get(uuid);
    if (!bean || this.rowOf(uuid)) {
      return undefined;
    }
    const state = segmentOf(bean);
    const states = [...this.states(), state];
    const shown =
      this.offeredStates().includes(state) &&
      this.listOf(this.filter(), this.sort(), states).rows.some((row) =>
        rowHolds(row, uuid),
      );
    return shown ? state : undefined;
  }

  /**
   * Once a card has left the list: the card of `uuid`, beside the details the one of the bean
   * they show, else the search. A focus still in the details stays there.
   */
  private moveFocus(uuid: string | undefined): void {
    this.open.set(null);
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        if (this.focusIsInDetails()) {
          return;
        }
        const card =
          (this.split() && this.rowOf(this.chosen())?.bean.config.uuid) || uuid;
        const target =
          (card &&
            root.querySelector<HTMLElement>(
              `[data-bean="${CSS.escape(card)}"] button.head`,
            )) ||
          root.querySelector<HTMLElement>(HEAD_FILTER) ||
          root.querySelector<HTMLElement>(WAY_TO_ADD);
        focusWhenShown(target);
      },
      { injector: this.injector },
    );
  }

  private focusIsInDetails(): boolean {
    const root = this.host.nativeElement;
    return !!root
      .querySelector('.bq-split-detail')
      ?.contains(root.ownerDocument.activeElement);
  }

  /** The card of the row `key`, once the list has drawn it. */
  private focusCard(key: string | undefined): void {
    const row = this.rows().rows.find((one) => one.key === key);
    if (row) {
      this.focusOn(
        `[data-bean="${CSS.escape(row.bean.config.uuid)}"] button.head`,
      );
    }
  }

  private focusOn(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }

  /** The sheet "View", which names the values of each view. */
  public async openCardLevel(event: Event): Promise<void> {
    await this.cardLevel.open(
      (level: CardLevel) => beanLevelLabels(this.settings(), level),
      event,
    );
  }

  /** "Scan pack": the camera page; what it recognised goes on as before. */
  public async scan(): Promise<void> {
    const before = this.storedUuids();
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.IMPORT_MENU_OPENED,
    );
    const result = await BeanScanComponent.open(this.modalController, {
      aiImport: this.isAiImportAvailable(),
    });
    if (result !== undefined) {
      await this.carryOn(result);
      this.showAdded(before);
    }
  }

  private async carryOn(result: BeanScanResult): Promise<void> {
    switch (result.kind) {
      case 'ai':
        await this.aiImported(result.outcome);
        return;
      case 'manual':
        await this.uiBeanHelper.addBean();
        return;
      case 'tag':
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.NFC_SCAN,
        );
        if (result.bean === undefined) {
          this.intenthandler.openLink(result.link);
          return;
        }
        break;
      case 'scanned':
        this.uiAnalytics.trackEvent(
          QR_TRACKING.TITLE,
          QR_TRACKING.ACTIONS.SCANNED_LINK.CATEGORY,
          reportedCode(result.link),
        );
        break;
    }
    if (result.bean !== undefined) {
      await this.intenthandler.addRoasterBean(result.bean);
      return;
    }
    try {
      await this.intenthandler.handleQRCodeLink(result.link);
    } catch (error) {
      this.uiLog.warn('Bean code could not be handled', error);
    }
  }

  private isAiImportAvailable(): boolean {
    return (
      this.platform.is('capacitor') &&
      isAiImportOffered(this.settings(), this.onDeviceAi.onDevice())
    );
  }

  /** The AI import from a new bean: camera, photo page, then the form. */
  public async aiImport(): Promise<void> {
    const before = this.storedUuids();
    const outcome = await this.aiImportFlow.run();
    if (outcome !== undefined) {
      await this.aiImported(outcome);
      this.showAdded(before);
    }
  }

  /**
   * The bean read from the photos, or an empty one to fill in by hand, in
   * the form, which takes over the photos to attach.
   */
  private async aiImported(outcome: AiImportOutcome): Promise<void> {
    if (outcome.kind === 'settings') {
      const entry = settingEntry(outcome.setting);
      await this.router.navigate([entry ? settingPath(entry) : SETTINGS_PATH], {
        queryParams: { focus: outcome.setting },
      });
      return;
    }
    const photos = [...outcome.photos];
    const template =
      outcome.kind === 'bean'
        ? outcome.bean
        : { attachments: photos, ...(outcome.url ? { url: outcome.url } : {}) };
    if (photos.length > 0) {
      template.attachments = photos;
    }
    await this.uiBeanHelper.openBeanForm({
      template,
      reuseAttachments: photos.length > 0,
      ...(outcome.kind === 'bean'
        ? {
            recognised: true,
            photoCount: outcome.photoCount,
            ...(outcome.page ? { productPage: outcome.page } : {}),
          }
        : {}),
    });
  }
}

export default BeansPage;
