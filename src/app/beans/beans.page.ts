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
  untracked,
  viewChild,
} from '@angular/core';

import {
  IonContent,
  IonHeader,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { scanOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { omit } from 'lodash';
import moment from 'moment';

import { errorSummary } from '../../classes/log/logSummary';
import { storedOrReported } from '../../classes/storedOrReported';
import { AiImportPhotoGalleryComponent } from '../../components/ai-import-photo-gallery/ai-import-photo-gallery.component';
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
import { BarTitleComponent } from '../../components/ui/bar-title/bar-title.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import { ListHeadComponent } from '../../components/ui/list-head/list-head.component';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import QR_TRACKING from '../../data/tracking/qrTracking';
import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { Announcer } from '../../services/a11y/announcer.service';
import {
  focusAfterRender,
  focusWhenShown,
} from '../../services/a11y/focus-when-shown';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { CloudAIBeanImportService } from '../../services/aiBeanImport/cloud-ai-bean-import.service';
import { OnDeviceAIBeanImportService } from '../../services/aiBeanImport/on-device-ai-bean-import.service';
import { OnDeviceAiCapability } from '../../services/aiBeanImport/on-device-ai-capability';
import { BeanSortFilterHelperService } from '../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { IntentHandlerService } from '../../services/intentHandler/intent-handler.service';
import { NFC_PORT, NfcState } from '../../services/ports/nfc-port';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { BeanRole } from '../../stores/beans/bean-action-rules';
import {
  beanLevelLabels,
  SELF_ROASTED_KEY,
} from '../../stores/beans/bean-card-rules';
import {
  BEAN_STATE_NAMES,
  BEAN_STATES,
  beanFilterCount,
  BeanFilterKind,
  beanFilterValues,
  BeanListResult,
  beanListRows,
  BeanListView,
  BeanRow,
  beansByName,
  BeanSegment,
  beanSheetCounts,
  BeanSheetCounts,
  offeredStates,
  segmentOf,
  START_STATES,
  withoutBeanFilterValue,
} from '../../stores/beans/bean-list-rules';
import { scanButtonLabel } from '../../stores/beans/bean-scan-rules';
import {
  extendedBeanSorts,
  filterRoasters,
  MAIN_BEAN_SORTS,
  noBeanFilter,
} from '../../stores/beans/bean-sheet-rules';
import { BeanStore, readOnlyLegacyBean } from '../../stores/beans/bean.store';
import { CardLevel } from '../../stores/core/card-level-rules';
import { countKey } from '../../stores/core/count-key';
import { ratingRangeText } from '../../stores/core/filter-value';
import { stateHeadWords } from '../../stores/core/list-states';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { RecentSearches } from '../../stores/recent-searches';
import { portionNumbers } from '../../stores/roasts/roast-rules';
import {
  isAiImportOffered,
  isCloudAiProvider,
} from '../../stores/settings/ai-provider-rules';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BEAN_CARD_VIEWS_LINK } from '../fields/card-views-link';
import { BeanCardComponent } from './bean-card/bean-card.component';
import {
  BEAN_FORM_AI_ROLE,
  BEAN_FORM_SCAN_ROLE,
} from './bean-form/bean-form.component';
import { BeanMenu } from './bean-menu';
import {
  BeanScanComponent,
  BeanScanResult,
} from './bean-scan/bean-scan.component';

type BeanEntry = DeepReadonly<IBean>;
type Row = BeanRow<BeanEntry>;

/** The count of a narrowed list is said once typing pauses. */
const STATUS_PAUSE_MS = 600;

/** The height of a closed card in each view, before it is measured. */
const BEAN_CARD_ESTIMATE: Readonly<Record<CardLevel, number>> = {
  compact: 120,
  standard: 183,
  detailed: 260,
};

/** A bean stores the key of its roasting type ("FILTER"), not its value. */
const ROASTING_TYPES = [
  'FILTER',
  'ESPRESSO',
  'OMNI',
] as const satisfies readonly (keyof typeof BEAN_ROASTING_TYPE_ENUM)[];

/** The values of the sheet: states, and the picks prefixed by their group. */
const TYPE = 'type:';
const ROASTER = 'roaster:';
/**
 * The boxes under "Only" of the sheet, each a switch of the filter;
 * "Only self-roasted" only while roasting is switched on.
 */
const ONLY = [
  { value: 'favourite', label: 'LIST_ONLY_FAVOURITES' },
  { value: 'self_roasted', label: 'LIST_ONLY_SELF_ROASTED' },
] as const;

/** The counts of the boxes under "Only", by their values. */
function onlyCounts(counts: BeanSheetCounts): Map<string, number> {
  return new Map([
    ['favourite', counts.favourite],
    ['self_roasted', counts.selfRoasted],
  ]);
}

/**
 * The beans: a head with title, search and "Sort and filter",
 * a chip for each filter value, the cards of the beans in stock. The boxes
 * under "Show" in the sheet add frozen and archived beans or take the
 * stock away, "Only favourites" narrows them; a search finds over all
 * states. With several states the cards go by state under a head each.
 * One card is open at a time; "…" and a long press open the sheet "More
 * actions". The sort and the filters are stored as those of the beans in
 * stock were, the states are not.
 */
@Component({
  selector: 'beans',
  templateUrl: './beans.page.html',
  styleUrls: ['./beans.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    BeanCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    BarTitleComponent,
    ListHeadComponent,
    GroupHeadComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    AddButtonComponent,
    IonHeader,
    IonContent,
  ],
})
export class BeansPage {
  private readonly uiLog = inject(UILog);
  private readonly beanStore = inject(BeanStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settings = this.settingsStore.settings;
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly intenthandler = inject(IntentHandlerService);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly platform = inject(Platform);
  private readonly modalController = inject(ModalController);
  private readonly beanSortFilterHelper = inject(BeanSortFilterHelperService);
  private readonly onDeviceImportService = inject(OnDeviceAIBeanImportService);
  private readonly onDeviceAi = inject(OnDeviceAiCapability);
  private readonly cloudAiBeanImportService = inject(CloudAIBeanImportService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly toast = inject(UIToast);
  private readonly menu = inject(BeanMenu);
  private readonly t = appText();
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly announcer = inject(Announcer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<Row>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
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

  /** The filter that lets every bean pass. */
  private readonly none = computed(() =>
    noBeanFilter(this.settings().bean_rating),
  );
  /** As the beans in stock stored it before the states became filters. */
  private readonly filter = computed(
    (): IBeanPageFilter =>
      (this.settings().bean_filter?.OPEN as IBeanPageFilter | undefined) ??
      this.none(),
  );
  private readonly sort = computed(
    (): IBeanPageSort =>
      (this.settings().bean_sort?.OPEN as IBeanPageSort | undefined) ?? {
        sort_after: BEAN_SORT_AFTER.UNKOWN,
        sort_order: BEAN_SORT_ORDER.UNKOWN,
      },
  );

  /**
   * The stored beans the list can show: frozen ones only where freezing is
   * on, archived ones only where the settings show the archive.
   */
  private readonly entries = computed(() => {
    const settings = this.settings();
    return this.beanStore.entries().filter((bean) => {
      const state = segmentOf(bean);
      return (
        (state !== 'frozen' || settings.freeze_coffee_beans === true) &&
        (state !== 'archive' || settings.show_archived_beans === true)
      );
    });
  });

  /** The beans in stock, and frozen and archived ones where the settings show them. */
  private readonly offeredStates = computed((): BeanSegment[] => {
    const settings = this.settings();
    return [
      'open',
      ...(settings.freeze_coffee_beans === true ? ['frozen' as const] : []),
      ...(settings.show_archived_beans === true ? ['archive' as const] : []),
    ];
  });

  /** The beans by name as the sort helper reads them, built once per change of the beans. */
  private readonly legacyBeans = computed(() =>
    beansByName(this.entries()).map(readOnlyLegacyBean),
  );

  public readonly rows = computed(() =>
    this.listOf(this.filter(), this.sort(), this.states()),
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
  /** A chip for each filter value, in the words of the sheet. */
  public readonly chips = computed((): ActiveChip[] => {
    const filter = this.filter();
    const settings = this.settings();
    const number = (value: number) =>
      numberText(value, this.language(), { max: 2 });
    const range = ({ lower, upper }: { lower: number; upper: number }) => ({
      lower: number(lower),
      upper: number(upper),
    });
    const date = (value: string) => moment(value).format(settings.date_format);
    const words = (kind: BeanFilterKind, value: string): string => {
      switch (kind) {
        case 'favourite':
          return this.t('LIST_CHIP_FAVOURITES');
        case 'self_roasted':
          return this.t(SELF_ROASTED_KEY);
        case 'state':
          return this.t(BEAN_STATE_NAMES[value as BeanSegment]);
        case 'type':
          return this.t(`BEAN_ROASTING_TYPE_${value}`);
        case 'roaster':
          return value;
        case 'rating': {
          const text = ratingRangeText(
            filter.rating,
            settings.bean_rating,
            number,
          );
          return this.t(text.key, text.params);
        }
        case 'roast':
          return this.t('LIST_CHIP_ROAST_RANGE', range(filter.roast_range));
        case 'from':
          return this.t('LIST_CHIP_ROASTED_FROM', { date: date(value) });
        case 'to':
          return this.t('LIST_CHIP_ROASTED_TO', { date: date(value) });
      }
    };
    return beanFilterValues(filter, this.none(), this.states()).map((chip) => ({
      key: chip.key,
      label: words(chip.kind, chip.value),
    }));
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
  public readonly filterSay = computed(() => {
    const sort = this.sort();
    const after =
      sort.sort_after === BEAN_SORT_AFTER.UNKOWN
        ? BEAN_SORT_AFTER.NAME
        : sort.sort_after;
    const label = this.sortChoices().find((one) => one.after === after);
    const order = [
      label ? this.t(label.label) : '',
      this.t(
        sort.sort_order === BEAN_SORT_ORDER.DESCENDING
          ? 'DESCENDING'
          : 'ASCENDING',
      ),
    ].join(', ');
    const said = this.t('LIST_FILTER_SAY', { order });
    const filters = this.filters();
    if (filters === 0) {
      return said;
    }
    const set = countKey('LIST_FILTER_SAY_SET', filters, this.language());
    return `${said}, ${this.t(set.key, set.params)}`;
  });

  /**
   * What shows without a card: no bean yet, none in stock, or nothing found
   * with a sentence about matching archived beans (V5 T3, Jan 11.12.).
   */
  public readonly empty = computed(() => {
    const list = this.rows();
    if (list.rows.length > 0) {
      return undefined;
    }
    const note = countKey(
      'BEAN_LIST_ARCHIVE_MATCHES',
      list.archived,
      this.language(),
    );
    const archived = list.archived > 0 ? this.t(note.key, note.params) : '';
    if (!this.narrowed()) {
      return {
        text: this.t(
          this.searchable()
            ? 'PAGE_BEANS_LIST_YOU_GOT_NO_FRESH_BEANS'
            : 'BEAN_LIST_EMPTY',
        ),
        note: archived,
        action: this.t('BEAN_LIST_ADD_FIRST'),
        main: false,
        live: false,
      };
    }
    const query = this.query().trim();
    return {
      text: query
        ? this.t('BEAN_LIST_NO_HITS', { query })
        : this.t('BEAN_LIST_NONE_SHOWN'),
      note: archived,
      action: this.t('LIST_FILTER_RESET_ALL'),
      main: true,
      live: true,
    };
  });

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
          () => this.announcer.announce(status, 'polite', 'bean-list-status'),
          STATUS_PAUSE_MS,
        );
      }
    });
    destroyRef.onDestroy(() => clearTimeout(timer));
  }

  public search(query: string): void {
    this.query.set(query);
    this.open.set(null);
    this.list()?.scrollToTop();
  }

  public async openFilter(): Promise<void> {
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      this.filterModel(),
      this.toFilterState(),
    );
    if (!chosen) {
      return;
    }
    const { filter, sort, states } = this.fromFilterState(chosen);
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
    this.focusOn('ion-header ion-button.filter');
    void this.toast
      .showUndoToast('LIST_FILTER_RESET_UNDO', undefined, {
        until: this.destroyRef,
      })
      .then(async (undone) => {
        if (undone && (await this.store(before.filter, this.sort()))) {
          this.chosenStates.set(before.states);
          this.query.set(before.query);
          this.toast.announceUndone();
        }
      });
  }

  /** The × of a chip: only its value goes; with none left the focus goes to the head. */
  public async removeChip(key: string): Promise<void> {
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
    if (this.chips().length === 0) {
      this.focusOn('ion-header ion-button.filter');
    }
  }

  /** The button of the empty list: add a bean, or show all again. */
  public async emptyAction(): Promise<void> {
    if (this.narrowed()) {
      await this.resetFilters();
    } else {
      await this.add();
    }
  }

  /** A new bean; its page may hand over to the scan or the import from photos. */
  public async add(): Promise<void> {
    const role = await this.uiBeanHelper.openBeanForm({
      quickStart: true,
      aiImport: this.isAiImportAvailable(),
    });
    if (role === BEAN_FORM_SCAN_ROLE) {
      await this.scan();
    } else if (role === BEAN_FORM_AI_ROLE) {
      await this.aiImportBeanMulti();
    }
  }

  public toggle(row: Row): void {
    const opening = this.open() !== row.key;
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

  /** A button of an opened card, or an entry of its sheet. */
  public async act(bean: BeanEntry, role: string | undefined): Promise<void> {
    const uuid = bean.config.uuid;
    const next = this.neighbour(uuid);
    let moved = false;
    await this.menu.run(bean, role as BeanRole | undefined, () => {
      moved = true;
      this.moveFocus(next);
    });
    // A card that leaves the list by a filter, such as a favourite under
    // "Only favourites" whose heart is tapped, takes the focus along.
    if (!moved && !this.rows().rows.some(this.holds(uuid))) {
      this.moveFocus(next);
    }
  }

  /** Whether a row is the card of the bean `uuid`, also as a portion of a bag. */
  private holds(uuid: string): (row: Row) => boolean {
    return (row) =>
      row.bean.config.uuid === uuid ||
      row.portions.some((portion) => portion.config.uuid === uuid);
  }

  /** "…" of a card, a long press on it, or a `portion` of a bag: its sheet. */
  public async more(bean: BeanEntry, portion = false): Promise<void> {
    this.menuFor.set(bean.config.uuid);
    let role: BeanRole | undefined;
    try {
      role = await this.menu.pick(bean, { portion });
      // The choice "Share …" is a sheet of "…" too: "…" stays expanded.
      if (role === 'SHARE_CHOICE') {
        await this.act(bean, role);
      }
    } finally {
      this.menuFor.set(null);
    }
    if (role !== 'SHARE_CHOICE') {
      await this.act(bean, role);
    }
  }

  /** The beans that pass `filter`, sorted, as the cards of `states`. */
  private listOf(
    filter: IBeanPageFilter,
    sort: IBeanPageSort,
    states: readonly BeanSegment[],
  ) {
    const byUuid = this.beanStore.byUuid();
    const query = this.query();
    const passed = this.beanSortFilterHelper
      .initializeBeansView(
        'all',
        this.legacyBeans(),
        query.toLowerCase(),
        sort,
        filter,
      )
      .map((bean) => byUuid.get(bean.config.uuid))
      .filter((bean): bean is BeanEntry => bean !== undefined);
    return beanListRows(passed, { query, states });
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

  private toFilterState(): FilterState {
    const filter = this.filter();
    const sort = this.sort();
    return {
      sort:
        sort.sort_after === BEAN_SORT_AFTER.UNKOWN
          ? BEAN_SORT_AFTER.NAME
          : sort.sort_after,
      reversed: sort.sort_order === BEAN_SORT_ORDER.DESCENDING,
      only: [
        ...(filter.favourite ? ['favourite'] : []),
        ...(filter.self_roasted ? ['self_roasted'] : []),
      ],
      show: this.states(),
      picked: [
        ...(filter.bean_roasting_type ?? []).map((type) => TYPE + type),
        ...(filter.bean_roaster ?? []).map((roaster) => ROASTER + roaster),
      ],
    };
  }

  /** The sheet sets only the values the list offered it; ranges and dates stay. */
  private fromFilterState(state: FilterState): {
    filter: IBeanPageFilter;
    sort: IBeanPageSort;
    states: BeanSegment[];
  } {
    const picked = (prefix: string) =>
      state.picked
        .filter((value) => value.startsWith(prefix))
        .map((value) => value.slice(prefix.length));
    const roasters = picked(ROASTER);
    const before = this.toFilterState();
    return {
      // The helper keeps to the roasters whenever they are set, also to none.
      filter: {
        ...omit(this.filter(), 'bean_roaster'),
        favourite: state.only.includes('favourite'),
        self_roasted: state.only.includes('self_roasted'),
        bean_roasting_type: picked(TYPE) as BEAN_ROASTING_TYPE_ENUM[],
        ...(roasters.length > 0 ? { bean_roaster: roasters } : {}),
      } as IBeanPageFilter,
      // The sheet shows the start as "Bean name, ascending"; kept as it was,
      // the names stay sorted as the language does ("Ä" after "A").
      sort:
        state.sort === before.sort && state.reversed === before.reversed
          ? this.sort()
          : {
              sort_after: state.sort as BEAN_SORT_AFTER,
              sort_order: state.reversed
                ? BEAN_SORT_ORDER.DESCENDING
                : BEAN_SORT_ORDER.ASCENDING,
            },
      states: offeredStates(
        (state.show ?? []) as BeanSegment[],
        this.offeredStates(),
      ),
    };
  }

  private filterModel(): FilterSheetModel {
    const all = this.listOf(this.none(), this.sort(), START_STATES).counts;
    const offered = this.offeredStates();
    const only = this.onlyCounts({
      query: this.query(),
      states: this.states(),
    });
    return {
      sorts: this.sortChoices().map((choice) => ({
        value: choice.after,
        label: this.t(choice.label),
      })),
      orders: () => [this.t('ASCENDING'), this.t('DESCENDING')],
      only: ONLY.filter(
        ({ value }) =>
          value !== 'self_roasted' || this.settings().show_roasting_section,
      ).map(({ value, label }) => ({
        value,
        label: this.t(label),
        count: only.get(value) ?? 0,
      })),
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
      groups: this.filterGroups(),
      ...this.filterCounts(),
    };
  }

  /** The beans each box under "Only" keeps, among those `view` shows. */
  private onlyCounts(view: BeanListView): Map<string, number> {
    return onlyCounts(beanSheetCounts(this.entries(), view));
  }

  /**
   * What the sheet counts for the state chosen: the beans it would show,
   * the favourites and those of each roaster among them, and the archived
   * matches when none shows.
   */
  private filterCounts(): Pick<FilterSheetModel, 'result' | 'counts' | 'note'> {
    // The result and the note below it ask for the same state in turn.
    let last:
      { chosen: FilterState; list: BeanListResult<BeanEntry> } | undefined;
    const listFor = (chosen: FilterState) => {
      if (last?.chosen !== chosen) {
        const { filter, sort, states } = this.fromFilterState(chosen);
        last = { chosen, list: this.listOf(filter, sort, states) };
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
        const { states } = this.fromFilterState(chosen);
        const counts = beanSheetCounts(this.entries(), {
          query: this.query(),
          states,
        });
        return new Map([
          ...[...counts.roasters].map(
            ([roaster, count]) => [ROASTER + roaster, count] as const,
          ),
          ...onlyCounts(counts),
        ]);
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

  /** The properties to pick: roasting types, and the roasters (counted by `counts`). */
  private filterGroups(): FilterSheetModel['groups'] {
    return [
      {
        title: this.t('BEAN_DATA_ROASTING_TYPE'),
        options: ROASTING_TYPES.map((type) => ({
          value: TYPE + type,
          label: this.t(`BEAN_ROASTING_TYPE_${type}`),
        })),
      },
      {
        title: this.t('BEAN_DATA_ROASTER'),
        options: filterRoasters(this.entries()).map((roaster) => ({
          value: ROASTER + roaster,
          label: roaster,
        })),
      },
    ].filter((group) => group.options.length > 0);
  }

  /** The card after the one of `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const rows = this.rows().rows;
    const at = rows.findIndex(this.holds(uuid));
    return (rows[at + 1] ?? rows[at - 1])?.bean.config.uuid;
  }

  /** Once a card has left the list: the card of `uuid`, else the search. */
  private moveFocus(uuid: string | undefined): void {
    this.open.set(null);
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const target =
          (uuid &&
            root.querySelector<HTMLElement>(
              `[data-bean="${CSS.escape(uuid)}"] button.head`,
            )) ||
          root.querySelector<HTMLElement>('ion-header ion-button.filter') ||
          root.querySelector<HTMLElement>('app-add-button button');
        focusWhenShown(target);
      },
      { injector: this.injector },
    );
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
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.IMPORT_MENU_OPENED,
    );
    const result = await BeanScanComponent.open(this.modalController, {
      aiImport: this.isAiImportAvailable(),
    });
    if (result !== undefined) {
      await this.carryOn(result);
    }
  }

  private async carryOn(result: BeanScanResult): Promise<void> {
    switch (result.kind) {
      case 'ai':
        await this.aiImportBean();
        return;
      case 'aiMulti':
        await this.aiImportBeanMulti();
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
          result.link,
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

  public async aiImportBean() {
    if (!this.platform.is('capacitor')) {
      return;
    }

    if (this.isCloudProvider()) {
      await this.aiImportBeanCloud();
    } else {
      await this.aiImportBeanLocal();
    }
  }

  private async aiImportBeanLocal() {
    try {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_START,
      );

      const readiness = await this.onDeviceImportService.checkReadiness();
      if (!readiness.ready) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_NOT_AVAILABLE,
        );
        await this.uiAlert.showMessage(
          readiness.message,
          'AI_IMPORT_NOT_AVAILABLE',
          undefined,
          true,
        );
        return;
      }

      const bean = await this.onDeviceImportService.captureAndExtractBeanData();

      if (bean !== null) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_SUCCESS,
        );

        // Read from a photo that is not kept: nothing to copy.
        await this.uiBeanHelper.openBeanForm({
          template: bean,
          reuseAttachments: true,
          recognised: true,
        });
      }
    } catch (error: any) {
      const errorMessage =
        error?.message || error?.toString() || 'Unknown error';
      this.uiLog.warn('AI bean import error: ' + errorMessage);
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_FAILED,
      );
      await this.uiAlert.showMessage(
        errorMessage,
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  private async aiImportBeanCloud() {
    try {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_START,
      );

      const readiness = this.cloudAiBeanImportService.checkReadiness();
      if (!readiness.ready) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_NOT_AVAILABLE,
        );
        await this.uiAlert.showMessage(
          readiness.message,
          'AI_IMPORT_NOT_AVAILABLE',
          undefined,
          true,
        );
        return;
      }

      const bean =
        await this.cloudAiBeanImportService.captureAndExtractBeanData();

      if (bean !== null) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_SUCCESS,
        );

        // Read from a photo that is not kept: nothing to copy.
        await this.uiBeanHelper.openBeanForm({
          template: bean,
          reuseAttachments: true,
          recognised: true,
        });
      }
    } catch (error: any) {
      const errorMessage =
        error?.message || error?.toString() || 'Unknown error';
      // The message can quote the answer of the provider.
      this.uiLog.warn(
        'Cloud AI bean import error',
        errorSummary(error?.originalError ?? error),
      );
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_FAILED,
      );
      await this.uiAlert.showMessage(
        errorMessage,
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  public async aiImportBeanMulti() {
    if (!this.platform.is('capacitor')) {
      return;
    }

    if (this.isCloudProvider()) {
      await this.aiImportBeanMultiCloud();
    } else {
      await this.aiImportBeanMultiLocal();
    }
  }

  private async aiImportBeanMultiLocal() {
    try {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_START,
      );

      const readiness = await this.onDeviceImportService.checkReadiness();
      if (!readiness.ready) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_NOT_AVAILABLE,
        );
        await this.uiAlert.showMessage(
          readiness.message,
          'AI_IMPORT_NOT_AVAILABLE',
          undefined,
          true,
        );
        return;
      }

      const modal = await this.modalController.create({
        component: AiImportPhotoGalleryComponent,
        id: AiImportPhotoGalleryComponent.COMPONENT_ID,
      });
      await modal.present();

      const { data, role } = await modal.onDidDismiss();

      if (
        role === 'cancel' ||
        !data?.photoPaths ||
        data.photoPaths.length === 0
      ) {
        return;
      }

      await this.uiAlert.showLoadingSpinner('AI_IMPORT_STEP_EXTRACTING', true);
      try {
        const result =
          await this.onDeviceImportService.extractBeanDataFromImages(
            data.photoPaths,
            data.attachPhotos,
          );
        await this.uiAlert.hideLoadingSpinner();

        if (result && result.bean) {
          this.uiAnalytics.trackEvent(
            BEAN_TRACKING.TITLE,
            BEAN_TRACKING.ACTIONS.AI_IMPORT_SUCCESS,
          );

          if (result.attachmentPaths) {
            result.bean.attachments = result.attachmentPaths;
          }

          const addRole = await this.uiBeanHelper.openBeanForm({
            template: result.bean,
            reuseAttachments: !!result.attachmentPaths?.length,
            recognised: true,
            photoCount: data.photoPaths.length,
          });

          // If user cancelled the add modal and photos were attached, clean them up
          if (addRole !== 'saved' && result.attachmentPaths?.length) {
            for (const path of result.attachmentPaths) {
              try {
                await this.uiFileHelper.deleteInternalFile(path);
              } catch (e) {
                // Ignore cleanup errors
              }
            }
          }
        }
      } catch (error: any) {
        await this.uiAlert.hideLoadingSpinner();

        if (!data.attachPhotos) {
          for (const path of data.photoPaths) {
            try {
              await this.uiFileHelper.deleteInternalFile(path);
            } catch (e) {
              // Ignore cleanup errors
            }
          }
        }

        throw error;
      }
    } catch (error: any) {
      const errorMessage =
        error?.message || error?.toString() || 'Unknown error';
      this.uiLog.warn('AI bean import (multi) error: ' + errorMessage);
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_FAILED,
      );
      await this.uiAlert.showMessage(
        errorMessage,
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  private async aiImportBeanMultiCloud() {
    try {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_START,
      );

      const readiness = this.cloudAiBeanImportService.checkReadiness();
      if (!readiness.ready) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_NOT_AVAILABLE,
        );
        await this.uiAlert.showMessage(
          readiness.message,
          'AI_IMPORT_NOT_AVAILABLE',
          undefined,
          true,
        );
        return;
      }

      const modal = await this.modalController.create({
        component: AiImportPhotoGalleryComponent,
        id: AiImportPhotoGalleryComponent.COMPONENT_ID,
      });
      await modal.present();

      const { data, role } = await modal.onDidDismiss();

      if (
        role === 'cancel' ||
        !data?.photoPaths ||
        data.photoPaths.length === 0
      ) {
        return;
      }

      await this.uiAlert.showLoadingSpinner('AI_IMPORT_STEP_EXTRACTING', true);
      try {
        const result =
          await this.cloudAiBeanImportService.extractBeanDataFromImages(
            data.photoPaths,
            data.attachPhotos,
          );
        await this.uiAlert.hideLoadingSpinner();

        if (result && result.bean) {
          this.uiAnalytics.trackEvent(
            BEAN_TRACKING.TITLE,
            BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_SUCCESS,
          );

          if (result.attachmentPaths) {
            result.bean.attachments = result.attachmentPaths;
          }

          const addRole = await this.uiBeanHelper.openBeanForm({
            template: result.bean,
            reuseAttachments: !!result.attachmentPaths?.length,
            recognised: true,
            photoCount: data.photoPaths.length,
          });

          // If user cancelled the add modal and photos were attached, clean them up
          if (addRole !== 'saved' && result.attachmentPaths?.length) {
            for (const path of result.attachmentPaths) {
              try {
                await this.uiFileHelper.deleteInternalFile(path);
              } catch (e) {
                // Ignore cleanup errors
              }
            }
          }
        }
      } catch (error: any) {
        await this.uiAlert.hideLoadingSpinner();

        if (!data.attachPhotos) {
          for (const path of data.photoPaths) {
            try {
              await this.uiFileHelper.deleteInternalFile(path);
            } catch (e) {
              // Ignore cleanup errors
            }
          }
        }

        throw error;
      }
    } catch (error: any) {
      const errorMessage =
        error?.message || error?.toString() || 'Unknown error';
      // The message can quote the answer of the provider.
      this.uiLog.warn(
        'Cloud AI bean import (multi) error',
        errorSummary(error?.originalError ?? error),
      );
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_FAILED,
      );
      await this.uiAlert.showMessage(
        errorMessage,
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  private isCloudProvider(): boolean {
    return isCloudAiProvider(this.settings().ai_provider);
  }
}

export default BeansPage;
