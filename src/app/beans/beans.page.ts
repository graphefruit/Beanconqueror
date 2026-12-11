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
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { settingsOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { omit } from 'lodash';
import { map } from 'rxjs';

import { errorSummary } from '../../classes/log/logSummary';
import { storedOrReported } from '../../classes/storedOrReported';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../../components/actions-popover/actions-popover.component';
import { AiImportPhotoGalleryComponent } from '../../components/ai-import-photo-gallery/ai-import-photo-gallery.component';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import {
  AddButtonComponent,
  ScrollAway,
} from '../../components/ui/add-button/add-button.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import { FilterLineComponent } from '../../components/ui/filter-line/filter-line.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { ListHeadComponent } from '../../components/ui/list-head/list-head.component';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import { BEAN_IMPORT_ACTION } from '../../enums/beans/beanImportAction';
import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { Announcer } from '../../services/a11y/announcer.service';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { AppleIntelligenceAIBeanImportService } from '../../services/aiBeanImport/apple-intelligence-ai-bean-import.service';
import { CloudAIBeanImportService } from '../../services/aiBeanImport/cloud-ai-bean-import.service';
import { BeanSortFilterHelperService } from '../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { IntentHandlerService } from '../../services/intentHandler/intent-handler.service';
import { NfcService } from '../../services/nfcService/nfc-service.service';
import { QrScannerService } from '../../services/qrScanner/qr-scanner.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { BeanRole } from '../../stores/beans/bean-action-rules';
import {
  beanFilterCount,
  beanListRows,
  BeanRow,
  beansByName,
  BeanState,
  segmentOf,
} from '../../stores/beans/bean-list-rules';
import {
  extendedBeanSorts,
  filterRoasters,
  MAIN_BEAN_SORTS,
  noBeanFilter,
} from '../../stores/beans/bean-sheet-rules';
import { BeanStore } from '../../stores/beans/bean.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { countKey } from '../../stores/mills/mill-card-rules';
import { RecentSearches } from '../../stores/recent-searches';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BeanCardComponent } from './bean-card/bean-card.component';
import { BeanMenu } from './bean-menu';
import { BeansAddComponent } from './beans-add/beans-add.component';

type BeanEntry = DeepReadonly<IBean>;
type Row = BeanRow<BeanEntry>;

/** The count of a narrowed list is said once typing pauses. */
const STATUS_PAUSE_MS = 600;

const ROASTING_TYPES: readonly BEAN_ROASTING_TYPE_ENUM[] = [
  BEAN_ROASTING_TYPE_ENUM.FILTER,
  BEAN_ROASTING_TYPE_ENUM.ESPRESSO,
  BEAN_ROASTING_TYPE_ENUM.OMNI,
];

/** The values of the sheet: states, and the picks prefixed by their group. */
const TYPE = 'type:';
const ROASTER = 'roaster:';

/**
 * The beans (V5 T1–T3): a head with title, search and "Sort and filter",
 * one line while filters are set, the cards of the beans in stock. Frozen,
 * archived and favourite beans show by the boxes under "Filter" in the
 * sheet (V5-11 b); a search finds over all states, each card naming its
 * state. One card is open at a time; "…" and a long press open the sheet
 * "More actions". The sort and the filters are stored as those of the
 * beans in stock were, the states are not.
 */
@Component({
  selector: 'beans',
  templateUrl: './beans.page.html',
  styleUrls: ['./beans.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    RouterLink,
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    BeanCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    ListHeadComponent,
    FilterLineComponent,
    EmptyStateComponent,
    AddButtonComponent,
    IonHeader,
    IonContent,
    IonIcon,
    IonButton,
  ],
})
export class BeansPage {
  private readonly uiLog = inject(UILog);
  private readonly beanStore = inject(BeanStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settings = this.settingsStore.settings;
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly qrScannerService = inject(QrScannerService);
  private readonly intenthandler = inject(IntentHandlerService);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly platform = inject(Platform);
  private readonly modalController = inject(ModalController);
  private readonly beanSortFilterHelper = inject(BeanSortFilterHelperService);
  private readonly nfcService = inject(NfcService);
  private readonly uiImage = inject(UIImage);
  private readonly appleIntelligenceImportService = inject(
    AppleIntelligenceAIBeanImportService,
  );
  private readonly cloudAiBeanImportService = inject(CloudAIBeanImportService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly toast = inject(UIToast);
  private readonly menu = inject(BeanMenu);
  private readonly translate = inject(TranslateService);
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

  public readonly query = signal('');
  /** The states ticked under "Filter"; none shows the beans in stock. */
  private readonly states = signal<readonly BeanState[]>([]);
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

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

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

  public readonly rows = computed(() =>
    this.listOf(this.filter(), this.sort(), this.states()),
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
  /** "3 filters", nothing while only a search narrows the list. */
  public readonly filterWords = computed(() => {
    const filters = this.filters();
    if (filters === 0) {
      return '';
    }
    const text = countKey('BEAN_LIST_FILTERS', filters, this.language());
    return this.t(text.key, text.params);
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

  public constructor() {
    addIcons({ settingsOutline });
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
    this.states.set(states);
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
    this.states.set([]);
    this.query.set('');
    this.focusAfterRender('app-list-head .filter');
    void this.toast
      .showUndoToast('LIST_FILTER_RESET_UNDO', undefined, {
        until: this.destroyRef,
      })
      .then(async (undone) => {
        if (undone && (await this.store(before.filter, this.sort()))) {
          this.states.set(before.states);
          this.query.set(before.query);
          this.toast.announceUndone();
        }
      });
  }

  /** The button of the empty list: add a bean, or show all again. */
  public async emptyAction(): Promise<void> {
    if (this.narrowed()) {
      await this.resetFilters();
    } else {
      await this.add();
    }
  }

  public async add(): Promise<void> {
    await this.uiBeanHelper.addBean();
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
    const next = this.neighbour(bean.config.uuid);
    await this.menu.run(bean, role as BeanRole | undefined, () =>
      this.moveFocus(next),
    );
  }

  /** "…" of a card, a long press on it, or a portion of a bag: its sheet. */
  public async more(bean: BeanEntry): Promise<void> {
    this.menuFor.set(bean.config.uuid);
    let role: BeanRole | undefined;
    try {
      role = await this.menu.pick(bean);
    } finally {
      this.menuFor.set(null);
    }
    await this.act(bean, role);
  }

  /** The beans that pass `filter`, sorted, as the cards of `states`. */
  private listOf(
    filter: IBeanPageFilter,
    sort: IBeanPageSort,
    states: readonly BeanState[],
  ) {
    const byUuid = this.beanStore.byUuid();
    const query = this.query();
    const passed = this.beanSortFilterHelper
      .initializeBeansView(
        'all',
        beansByName(this.entries()),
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
      this.settingsStore.update((settings) => {
        settings.bean_filter.OPEN = filter;
        settings.bean_sort.OPEN = sort;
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
      only: [...(filter.favourite ? ['favourite'] : []), ...this.states()],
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
    states: BeanState[];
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
      states: (['frozen', 'archive'] as const).filter((one) =>
        state.only.includes(one),
      ),
    };
  }

  private filterModel(): FilterSheetModel {
    const settings = this.settings();
    const all = this.listOf(this.none(), this.sort(), []).counts;
    const favourites = this.entries().filter((bean) => bean.favourite).length;
    return {
      sorts: this.sortChoices().map((choice) => ({
        value: choice.after,
        label: this.t(choice.label),
      })),
      orders: () => [this.t('ASCENDING'), this.t('DESCENDING')],
      only: [
        {
          value: 'favourite',
          label: this.t('BEAN_LIST_ONLY_FAVOURITES'),
          count: favourites,
        },
        ...(settings.freeze_coffee_beans === true
          ? [
              {
                value: 'frozen',
                label: this.t('FROZEN_BEANS'),
                count: all.frozen,
              },
            ]
          : []),
        ...(settings.show_archived_beans === true
          ? [
              {
                value: 'archive',
                label: this.t('TAB_ARCHIVE'),
                count: all.archive,
              },
            ]
          : []),
      ],
      groups: [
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
      ].filter((group) => group.options.length > 0),
      result: (chosen) => {
        const { filter, sort, states } = this.fromFilterState(chosen);
        const { shown } = this.listOf(filter, sort, states);
        const text = countKey('BEAN_LIST_COUNT', shown, this.language());
        return this.t(text.key, text.params);
      },
    };
  }

  /** The card after the one of `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const rows = this.rows().rows;
    const at = rows.findIndex(
      (row) =>
        row.bean.config.uuid === uuid ||
        row.portions.some((portion) => portion.config.uuid === uuid),
    );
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
          root.querySelector<HTMLElement>('app-list-head .filter') ||
          root.querySelector<HTMLElement>('app-add-button button');
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }

  private t(key: string, params?: Record<string, unknown>): string {
    // Read, so a change of the language says the list anew.
    this.language();
    return this.translate.instant(key, params) as string;
  }

  public async scanNFC() {
    if (this.platform.is('capacitor')) {
      try {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.NFC_SCAN,
        );
        await this.nfcService.readNFCTag();
      } catch (error) {
        // Just log and do nothing else, it's likely the user just cancelled
        this.uiLog.warn('NFC scan error:', error);
      }
    } else {
    }
  }
  public async scanBean() {
    if (this.platform.is('capacitor')) {
      try {
        const hasPermission = await this.uiImage.checkCameraPermission();
        if (hasPermission) {
          const scannedCode = await this.qrScannerService.scan();
          await this.intenthandler.handleQRCodeLink(scannedCode);
        }
      } catch (error) {
        // Just log and do nothing else, it's likely the user just cancelled
        this.uiLog.warn('Bean QR code scan error:', error);
      }
    } else {
      // Test sample for development
      // await this.intenthandler.handleQRCodeLink('https://beanconqueror.com/?qr=e7ada0a6');
    }
  }

  public async openImportMenu(event: Event) {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.IMPORT_MENU_OPENED,
    );
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'bean-import-popover',
      openedBy: event,
      items: this.buildImportActions(),
      breakpoints: [0, 0.45],
      initialBreakpoint: 0.45,
    });
    if (role !== undefined) {
      switch (role as BEAN_IMPORT_ACTION) {
        case BEAN_IMPORT_ACTION.QR_SCAN:
          await this.scanBean();
          break;
        case BEAN_IMPORT_ACTION.NFC_SCAN:
          await this.scanNFC();
          break;
        case BEAN_IMPORT_ACTION.AI_IMPORT:
          await this.aiImportBean();
          break;
        case BEAN_IMPORT_ACTION.AI_IMPORT_MULTI:
          await this.aiImportBeanMulti();
          break;
      }
    }
  }

  private buildImportActions(): PopoverAction[] {
    const isAiImportAvailable = this.isAiImportAvailable();

    return [
      popoverAction({
        role: BEAN_IMPORT_ACTION.QR_SCAN,
        translationKey: 'SCAN_BEAN_QR',
        icon: 'qr-code-outline',
      }),
      popoverAction({
        role: BEAN_IMPORT_ACTION.NFC_SCAN,
        translationKey: 'SCAN_BEAN_NFC',
        icon: 'beanconqueror-nfc-scan',
      }),
      popoverAction({
        role: BEAN_IMPORT_ACTION.AI_IMPORT,
        translationKey: 'AI_BEAN_IMPORT',
        icon: 'camera-outline',
        visible: isAiImportAvailable,
      }),
      popoverAction({
        role: BEAN_IMPORT_ACTION.AI_IMPORT_MULTI,
        translationKey: 'AI_BEAN_IMPORT_MULTI',
        subtitleTranslationKey: 'AI_BEAN_IMPORT_MULTI_HINT',
        icon: 'images-outline',
        visible: isAiImportAvailable,
      }),
    ];
  }

  private isAiImportAvailable(): boolean {
    if (!this.platform.is('capacitor')) {
      return false;
    }

    const settings = this.settings();
    if (settings.ai_provider === AI_PROVIDER_ENUM.NO_PROVIDER) {
      return false;
    }

    if (settings.ai_provider === AI_PROVIDER_ENUM.APPLE_INTELLIGENCE) {
      return this.platform.is('ios');
    }

    return !!settings.cloud_ai_api_key && !!settings.cloud_ai_model;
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

      const readiness =
        await this.appleIntelligenceImportService.checkReadiness();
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
        await this.appleIntelligenceImportService.captureAndExtractBeanData();

      if (bean !== null) {
        this.uiAnalytics.trackEvent(
          BEAN_TRACKING.TITLE,
          BEAN_TRACKING.ACTIONS.AI_IMPORT_SUCCESS,
        );

        const modal = await this.modalController.create({
          component: BeansAddComponent,
          id: BeansAddComponent.COMPONENT_ID,
          componentProps: { bean_template: bean },
        });
        await modal.present();
        await modal.onWillDismiss();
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

        const modal = await this.modalController.create({
          component: BeansAddComponent,
          id: BeansAddComponent.COMPONENT_ID,
          componentProps: { bean_template: bean },
        });
        await modal.present();
        await modal.onWillDismiss();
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

      const readiness =
        await this.appleIntelligenceImportService.checkReadiness();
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
        !data ||
        !data.photoPaths ||
        data.photoPaths.length === 0
      ) {
        return;
      }

      await this.uiAlert.showLoadingSpinner('AI_IMPORT_STEP_EXTRACTING', true);
      try {
        const result =
          await this.appleIntelligenceImportService.extractBeanDataFromImages(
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

          const addModal = await this.modalController.create({
            component: BeansAddComponent,
            id: BeansAddComponent.COMPONENT_ID,
            componentProps: {
              bean_template: result.bean,
              reuse_attachments: !!result.attachmentPaths?.length,
            },
          });
          await addModal.present();
          const { role: addRole } = await addModal.onWillDismiss();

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
        !data ||
        !data.photoPaths ||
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

          const addModal = await this.modalController.create({
            component: BeansAddComponent,
            id: BeansAddComponent.COMPONENT_ID,
            componentProps: {
              bean_template: result.bean,
              reuse_attachments: !!result.attachmentPaths?.length,
            },
          });
          await addModal.present();
          const { role: addRole } = await addModal.onWillDismiss();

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
    const settings = this.settings();
    return (
      settings.ai_provider !== AI_PROVIDER_ENUM.APPLE_INTELLIGENCE &&
      settings.ai_provider !== AI_PROVIDER_ENUM.NO_PROVIDER
    );
  }
}

export default BeansPage;
