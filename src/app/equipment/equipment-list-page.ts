import {
  afterNextRender,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  Signal,
  signal,
  viewChild,
} from '@angular/core';

import { IonContent, ModalController, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, ellipsisHorizontalOutline } from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { HEAD_FILTER } from '../../components/list-head/head-filter';
import { ListHeadComponent } from '../../components/list-head/list-head.component';
import { offerFilterUndo } from '../../components/list-head/offer-filter-undo';
import { ActiveChip } from '../../components/ui/active-chips/active-chips.component';
import {
  ScrollAway,
  WAY_TO_ADD,
} from '../../components/ui/add-button/add-button.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { toggled, without } from '../../components/ui/list-row/open-cards';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import { SplitShown } from '../../components/ui/split-view/split-view.component';
import { VirtualListComponent } from '../../components/virtual-list/virtual-list.component';
import { AppText } from '../../interfaces/i18n/appText';
import {
  focusAfterRender,
  focusWhenShown,
} from '../../services/a11y/focus-when-shown';
import { listStatusAnnouncer } from '../../services/a11y/list-status';
import { FOCUS_LOST_EVENT } from '../../services/a11y/page-focus.service';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../services/uiToast';
import { EquipmentUsage } from '../../stores/brews/brew-usage.store';
import { sortedByUse, UsageSort } from '../../stores/brews/usage-sort';
import {
  ARCHIVE_ROW_KEY,
  archiveListRows,
  byGroup,
  inGroups,
  ListGroups,
  ListRow,
  ListSegment,
} from '../../stores/core/archive-list';
import { countKey } from '../../stores/core/count-key';
import { filterSaid } from '../../stores/core/filter-said';
import { orderKey } from '../../stores/preparations/preparation-list-rules';
import { focusControl, whenShown } from '../settings/group/focus-setting';

/** An entry of an equipment list. */
export interface ListEntry {
  readonly name: string;
  readonly finished: boolean;
  readonly config: { readonly uuid: string };
}

/** What an equipment list is of. */
export interface EquipmentKind<E> {
  readonly entries: Signal<readonly E[]>;
  /** Entries hidden while Undo of their deletion is offered. */
  readonly hidden: Signal<ReadonlySet<string>>;
  /** The current and the archived entries, each in the order of the list. */
  readonly lists: (entries: readonly E[]) => Record<ListSegment, E[]>;
  /** The settings show the archive. */
  readonly showArchive: Signal<boolean>;
  /** Translation key of the title, e.g. NAV_MILL. */
  readonly title: string;
  /** The route of the list; its entries' pages are below it. */
  readonly route: string;
  /** The attribute naming the uuid on a card, e.g. data-mill. */
  readonly cardAttr: string;
  /** Prefix of the count keys of the archive and the sheet, e.g. MILL_LIST. */
  readonly texts: string;
  /** The brews and the last use of each entry, by uuid. */
  readonly usage: Signal<ReadonlyMap<string, EquipmentUsage>>;
  /**
   * A list with a custom sort as well (V5 T13): its sort is kept in the
   * settings, "Custom sort" orders by `sorted`, and "Set sort order" in the
   * sheet opens the page of `arrange`.
   */
  readonly ownOrder?: OwnOrder<E>;
  /** The search and its sort only from this many entries on; else from one. */
  readonly searchFrom?: number;
  /** Translation keys of sorts the kind names in its own words. */
  readonly sortLabels?: Partial<Record<UsageSort, string>>;
  /** The sort the list opens with; used last first if not given. */
  readonly firstSort?: UsageSort;
  /** The archive counts only its own entries: "1 roasting machine in the archive". */
  readonly statusInArchive?: boolean;
  /**
   * No detail beside the list on a wide tablet: the cards open in the list,
   * as on a phone, and the form is a modal.
   */
  readonly withoutPane?: boolean;
  /**
   * The groups to filter by, or to show as sections; without, the list has
   * none. Their values are not 'show' or 'archive', which name the archive.
   */
  readonly groups?: ListGroups<E>;
}

/** The sorts of the sheet "Sort and filter" (V4 C6, K3), and the custom one. */
const SORTS: readonly UsageSort[] = ['lastUsed', 'name', 'brews'];
export type EquipmentSort = UsageSort | 'own';

/** What the list shows, in the words of the sheet and of its chip. */
const SHOW_KEYS: Record<ListSegment, string> = {
  open: 'PREPARATION_LIST_SHOW_ACTIVE',
  archive: 'PREPARATION_LIST_SHOW_ARCHIVE',
};

/** Frames to wait for the archive row the list scrolls to (about a second). */
const ROW_WITHIN_FRAMES = 60;

/** The sort of the list and its direction; the custom sort has none. */
export interface ListOrder {
  readonly sort: EquipmentSort;
  readonly reversed: boolean;
}

/** How a list with a custom sort keeps and shows it. */
export interface OwnOrder<E> {
  readonly order: Signal<ListOrder>;
  save(order: ListOrder): void;
  sorted(entries: readonly E[]): E[];
  arrange(): Promise<void>;
}

/**
 * What the right column of a wide tablet shows. The form edits the entry as
 * it was when it opened: a copy the store hands later would reset it.
 */
type Pane<E, F> =
  | { readonly kind: 'detail' }
  | {
      readonly kind: 'edit';
      readonly entry: E;
      readonly focus: F | undefined;
    }
  | {
      readonly kind: 'new';
      readonly before: ReadonlySet<string>;
      readonly copyOf: E | undefined;
    };

/** Roles of the sheet that leave a form beside the list as it is. */
export const KEEPS_FORM: ReadonlySet<string> = new Set(['SHOW_BREWS']);

/**
 * An equipment list (V5 T10), such as the grinders and the waters: the
 * current entries, ending with the row of the archive while entries are
 * archived, or the archive under the same head with its
 * chip ("Archive ×", V4 K3), which Back leaves first; a search as soon as
 * there is an entry. On a phone each card opens on its own and Details
 * opens a page. On a wide tablet a card chooses the entry shown in the right
 * column, where it is edited and added, too; leaving changes there asks
 * first, in the list, by Back and by Android back (`mayLeave`). A page of
 * its own gives the kind, the form and the menu.
 */
@Directive()
export abstract class EquipmentListPage<E extends ListEntry, F> {
  protected readonly navController = inject(NavController);
  protected readonly translate = inject(TranslateService);
  private readonly reducedMotion = inject(ReducedMotion);
  protected readonly injector = inject(Injector);
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly modals = inject(ModalController);
  private readonly toast = inject(UIToast);
  private readonly destroyRef = inject(DestroyRef);

  /** What the list is of. */
  protected abstract readonly kind: EquipmentKind<E>;
  /** The form beside the list on a wide tablet, while there is one. */
  protected abstract readonly paneForm: Signal<
    { confirmLeave(): Promise<boolean> } | undefined
  >;
  /**
   * On a phone: the form in a modal, for a new entry without `entry`, as a
   * copy of `copyOf` where the kind has copies.
   */
  protected abstract openForm(entry?: E, copyOf?: E): Promise<void>;
  /** The sheet "More actions"; the role picked. */
  protected abstract pick(
    entry: E,
    inDetail: boolean,
  ): Promise<string | undefined>;
  /** Carries out `role`; `gone` once the entry has left the list. */
  protected abstract run(
    entry: E,
    role: string | undefined,
    gone: () => void,
  ): Promise<void>;

  private readonly list =
    viewChild<VirtualListComponent<E>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  public readonly rowKey = (row: ListRow<E>): string => row.key;

  private readonly chosen = signal<ListSegment>('open');
  /**
   * Used last first (V4 K3) or the kind's first sort; the sheet changes it
   * while the page is open. Linked, as the kind is set after this base.
   */
  private readonly localOrder = linkedSignal<ListOrder>(() => ({
    sort: this.kind.firstSort ?? 'lastUsed',
    reversed: false,
  }));
  private readonly order = computed(
    () => this.kind.ownOrder?.order() ?? this.localOrder(),
  );
  public readonly query = signal('');
  /** The values of the groups picked, while the page is open; all for none. */
  private readonly picked = signal<readonly string[]>([]);
  /** The uuids of the open cards. */
  public readonly open = signal<ReadonlySet<string>>(new Set());
  /** The uuid of the card whose "…" menu is open. */
  public readonly menuFor = signal<string | null>(null);
  /** The search is used: the "+" makes room. */
  public readonly typing = signal(false);
  private readonly scroll = new ScrollAway();
  private readonly screenReader = inject(ScreenReaderState).on;
  /** The "+" stays while a screen reader runs, which finds it by order. */
  public readonly addAway = computed(
    () => !this.screenReader() && this.scroll.away(),
  );
  private readonly listHead = viewChild(ListHeadComponent);

  private readonly tabletLayout = inject(TabletLayoutService);
  /** List and detail side by side (TabletLayoutService.split). */
  public readonly split = computed(
    () => !this.kind.withoutPane && this.tabletLayout.split(),
  );
  public readonly pane = signal<Pane<E, F>>({ kind: 'detail' });
  protected readonly chosenEntry = signal<string | null>(null);
  /** A form in the right column, kept when the tablet is turned. */
  public readonly paneForming = computed(() => this.pane().kind !== 'detail');
  /** The columns are there: beside each other, or the form alone. */
  public readonly columns = computed(() => this.split() || this.paneForming());
  public readonly layout = computed((): SplitShown =>
    this.split() ? 'both' : this.paneForming() ? 'detail' : 'list',
  );

  /** Every entry in the order of the list, whatever the groups picked. */
  protected readonly lists = computed((): Record<ListSegment, E[]> => {
    const sorted = this.sortedLists();
    const groups = this.kind.groups;
    return groups?.asSections
      ? {
          open: byGroup(sorted.open, groups),
          archive: byGroup(sorted.archive, groups),
        }
      : sorted;
  });
  private readonly sortedLists = computed((): Record<ListSegment, E[]> => {
    const hidden = this.kind.hidden();
    const lists: Record<ListSegment, E[]> = this.kind.lists(
      this.kind.entries().filter((entry) => !hidden.has(entry.config.uuid)),
    );
    const { sort, reversed } = this.order();
    const own = this.kind.ownOrder;
    if (sort === 'own') {
      return own
        ? { open: own.sorted(lists.open), archive: own.sorted(lists.archive) }
        : lists;
    }
    // By name the kind sorts in the language; the brews of the entries are
    // read only for a sort by use.
    const usage: ReadonlyMap<string, EquipmentUsage> =
      sort === 'name' ? new Map() : this.kind.usage();
    const sorted = (entries: E[]) =>
      sort === 'name' && !reversed
        ? entries
        : sort === 'name'
          ? [...entries].reverse()
          : sortedByUse(entries, usage, sort, reversed);
    return { open: sorted(lists.open), archive: sorted(lists.archive) };
  });
  public readonly archiveCount = computed(() => this.lists().archive.length);
  private readonly archiveShown = computed(
    () => this.kind.showArchive() && this.archiveCount() > 0,
  );
  /** The archive and all fall back to the current entries once it is empty. */
  public readonly segment = computed((): ListSegment =>
    this.archiveShown() ? this.chosen() : 'open',
  );
  /**
   * Where Back goes, which names it: from the archive to the
   * current ones.
   */
  public readonly backTo = computed(() =>
    this.segment() === 'open' ? 'NAV_PROFILE' : this.kind.title,
  );
  /** The chips under the search: of the archive ("Archive ×") and of each group picked. */
  public readonly chips = computed((): ActiveChip[] => {
    const segment = this.segment();
    const picked = this.picked();
    return [
      ...(segment === 'open'
        ? []
        : [{ key: 'show', label: SHOW_KEYS[segment] }]),
      ...(this.kind.groups?.options ?? [])
        .filter(({ value }) => picked.includes(value))
        .map(({ value, label }) => ({ key: value, label })),
    ].map(({ key, label }) => ({ key, label: this.translate.instant(label) }));
  });
  private readonly entryCount = computed(
    () => this.lists().open.length + this.lists().archive.length,
  );
  /** The search is there as soon as there is an entry (V4 2.1), or from `searchFrom` on. */
  public readonly showSearch = computed(
    () => this.entryCount() >= (this.kind.searchFrom ?? 1),
  );
  public readonly searching = computed(
    () => this.showSearch() && this.query().trim() !== '',
  );
  private readonly searched = computed(() =>
    this.showSearch() ? this.query() : '',
  );
  /** The entries found with the way to the archive, or the archived hits. */
  public readonly rows = computed(() => {
    const groups = this.kind.groups;
    return archiveListRows(
      this.inPicked(this.picked()),
      this.segment(),
      this.searched(),
      this.archiveShown(),
      groups?.asSections && groups,
    );
  });
  /** The heads of the groups, by the key of their row: "Espresso", said "Espresso, 3 accessories". */
  public readonly groupWords = computed(
    (): Record<string, { readonly label: string; readonly say: string }> =>
      Object.fromEntries(
        this.rows().flatMap((row) => {
          if (row.kind !== 'group') {
            return [];
          }
          const label = this.translate.instant(row.label) as string;
          return [
            [row.key, { label, say: `${label}, ${this.counted(row.count)}` }],
          ];
        }),
      ),
  );
  /**
   * The name of the button "Sort and filter" with the sort and its order ("…,
   * sorted by Name, A to Z"); none, and so no button, without an entry. It does not wait
   * for the search: the button is in the bar.
   */
  public readonly filterSay = computed(() => {
    if (this.entryCount() === 0) {
      return '';
    }
    const { sort, reversed } = this.order();
    const t: AppText = (key, params) =>
      this.translate.instant(key, params) as string;
    return filterSaid(
      sort === 'own'
        ? t('LIST_FILTER_SAY', { order: t('LIST_SORT_OWN') })
        : t('LIST_FILTER_SORTED_SCREEN_READER', {
            sortName: t(this.sortLabel(sort)),
            orderName: t(orderKey(sort, reversed)),
          }),
      this.chips().length,
      this.translate.getCurrentLang() ?? 'en',
      t,
    );
  });
  /**
   * The list is empty and its card has the button to add: no "+" beside it. Neither
   * while the form of the first one is open in the right column.
   */
  public readonly offersFirst = computed(
    () =>
      !this.paneForming() &&
      this.shownEntries().length === 0 &&
      !this.searching() &&
      this.segment() === 'open',
  );
  /**
   * Nothing but the archive is there: its own button on the card of the empty list
   * leads there, in place of the row.
   */
  public readonly offersArchive = computed(
    () =>
      this.archiveShown() &&
      this.segment() === 'open' &&
      !this.searching() &&
      this.shownEntries().length === 0,
  );
  /** The entries shown, by name. */
  public readonly shownEntries = computed(() =>
    this.rows().flatMap((row) => (row.kind === 'card' ? [row.entry] : [])),
  );
  /** "2 of 6 grinders", beside the chip. */
  public readonly status = computed(() => {
    if (this.kind.statusInArchive && this.segment() === 'archive') {
      const shown = this.shownEntries().length;
      const text = countKey(
        `${this.kind.texts}_IN_ARCHIVE`,
        shown,
        this.translate.getCurrentLang() ?? 'en',
      );
      return this.translate.instant(text.key, text.params) as string;
    }
    const total = this.lists().open.length + this.archiveCount();
    const text = countKey(
      `${this.kind.texts}_STATUS`,
      total,
      this.translate.getCurrentLang() ?? 'en',
    );
    return this.translate.instant(text.key, {
      shown: this.shownEntries().length,
      total,
    }) as string;
  });
  // The kind is set by the page after this field, so the key names none.
  private readonly statusSaid = listStatusAnnouncer(
    'equipment-list-status',
    () => ({
      narrowed: this.chips().length > 0,
      status: this.status(),
      count: this.counted(this.shownEntries().length),
    }),
  );
  /**
   * "Archive · 2 entries" with its name; the head of the archived hits with
   * the number it shows.
   */
  public readonly archiveTexts = computed(() => {
    const say = (prefix: string, count: number) => {
      const text = countKey(
        prefix,
        count,
        this.translate.getCurrentLang() ?? 'en',
      );
      return this.translate.instant(text.key, text.params) as string;
    };
    const head = this.rows().find((row) => row.kind === 'archiveHead');
    const shown = head?.kind === 'archiveHead' ? head.count : 0;
    const archived = this.inPicked(this.picked()).archive.length;
    return {
      row: say(`${this.kind.texts}_ARCHIVE_ROW`, archived),
      rowSay: say(`${this.kind.texts}_ARCHIVE_ROW_SAY`, archived),
      head: this.translate.instant('LIST_IN_ARCHIVE_HEAD') as string,
      headSay: say(`${this.kind.texts}_IN_ARCHIVE_SAY`, shown),
    };
  });

  /** The entry in the right column: the one chosen, else the first. */
  public readonly selected = computed(() => {
    const shown = this.shownEntries();
    return (
      shown.find((entry) => entry.config.uuid === this.chosenEntry()) ??
      shown[0]
    );
  });
  /** The entry edited in the right column. */
  public readonly editing = computed(() => {
    const pane = this.pane();
    return pane.kind === 'edit' ? pane.entry : undefined;
  });
  /** The entry a new one in the right column is a copy of. */
  public readonly copying = computed(() => {
    const pane = this.pane();
    return pane.kind === 'new' ? pane.copyOf : undefined;
  });
  /** The entry marked in the list: the one shown or edited on the right. */
  public readonly current = computed(() => {
    const pane = this.pane();
    return pane.kind === 'edit'
      ? pane.entry.config.uuid
      : pane.kind === 'new'
        ? undefined
        : this.selected()?.config.uuid;
  });
  public readonly editFocus = computed(() => {
    const pane = this.pane();
    return pane.kind === 'edit' ? pane.focus : undefined;
  });

  /**
   * Where focus goes once a card has left the list: the card `uuid`, or the
   * fallbacks when undefined; null when nothing waits for it.
   */
  private leftFocus: string | undefined | null = null;

  public constructor() {
    // The "…" of a list head is the outline one (V5 3.2).
    addIcons({ ellipsisHorizontal, ellipsisHorizontalOutline });
    const destroyRef = this.destroyRef;
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
    // WebKit does not focus a tapped card, so the list cannot tell which row
    // lost focus, and the menu that is still closing pulls focus back from
    // the card focused before. Once it has closed and focus is lost, the
    // card that took the place of the one that left gets it, not the title.
    const document = this.host.nativeElement.ownerDocument;
    const onFocusLost = (event: Event) => {
      // A page hidden in the stack, e.g. below the detail, keeps its
      // listener; the focus lost there is not the list's.
      const shown =
        this.host.nativeElement.getClientRects().length > 0 &&
        !this.host.nativeElement.closest('.ion-page-hidden');
      const target =
        this.leftFocus === null || !shown
          ? null
          : this.afterLeaving(this.leftFocus);
      this.leftFocus = null;
      if (target) {
        event.preventDefault();
        focusWhenShown(target);
      }
    };
    document.addEventListener(FOCUS_LOST_EVENT, onFocusLost);
    destroyRef.onDestroy(() =>
      document.removeEventListener(FOCUS_LOST_EVENT, onFocusLost),
    );
  }

  /**
   * The sheet "Sort and filter" (V4 C6): the sort, its order and, while
   * entries are archived and the settings show them, the box "Archive"
   * under "Filter" (V5-11 b) and the groups of the kind. Nothing changes
   * before its button; the sort is kept while the page is open.
   */
  public async openFilter(): Promise<void> {
    const { sort, reversed } = this.order();
    const state: FilterState = {
      sort,
      reversed,
      only: this.segment() === 'archive' ? ['archive'] : [],
      picked: this.picked(),
    };
    const chosen = await FilterSheetComponent.open(
      this.modals,
      this.tabletLayout.tablet(),
      this.filterModel(),
      state,
    );
    if (!chosen) {
      return;
    }
    const order = {
      sort: chosen.sort as EquipmentSort,
      reversed: chosen.sort === 'own' ? false : chosen.reversed,
    };
    if (this.kind.ownOrder) {
      this.kind.ownOrder.save(order);
    } else {
      this.localOrder.set(order);
    }
    if (chosen.arrange) {
      await this.kind.ownOrder?.arrange();
      return;
    }
    // Before the section changes, whose first entry takes the focus.
    this.picked.set(chosen.picked);
    const segment = segmentOf(chosen);
    if (segment !== this.segment()) {
      this.showSegment(segment);
      return;
    }
    this.open.set(new Set());
    this.list()?.scrollToTop();
    this.focusFilter();
  }

  private sortLabel(sort: UsageSort): string {
    return (
      this.kind.sortLabels?.[sort] ??
      `PREPARATION_LIST_SORT_${sort.toUpperCase()}`
    );
  }

  /** The sections of the sheet in the words of the list. */
  private filterModel(): FilterSheetModel {
    const t = (key: string, params?: Record<string, unknown>) =>
      this.translate.instant(key, params) as string;
    const groups = this.kind.groups;
    const own = this.kind.ownOrder
      ? [{ value: 'own', label: t('LIST_SORT_OWN') }]
      : [];
    return {
      sorts: [
        ...SORTS.map((value) => ({
          value,
          label: t(this.sortLabel(value)),
        })),
        ...own,
      ],
      orders: (value) =>
        value === 'own'
          ? ['', '']
          : [
              t(orderKey(value as UsageSort, false)),
              t(orderKey(value as UsageSort, true)),
            ],
      arrange: this.kind.ownOrder
        ? { sort: 'own', label: t('LIST_SORT_SET') }
        : undefined,
      only: this.archiveShown()
        ? [
            {
              value: 'archive',
              label: t(SHOW_KEYS.archive),
              count: this.archiveCount(),
            },
          ]
        : [],
      groups: groups
        ? [
            {
              title: t(groups.title),
              options: groups.options.map(({ value, label }) => ({
                value,
                label: t(label),
              })),
            },
          ]
        : [],
      // A group counts whatever else is picked, the archive with the picks.
      counts: (state) =>
        new Map([
          ...(groups?.options ?? []).map(({ value }): [string, number] => [
            value,
            this.countOf(segmentOf(state), [value]),
          ]),
          ['archive', this.countOf('archive', state.picked)],
        ]),
      result: (state) =>
        this.counted(this.countOf(segmentOf(state), state.picked)),
    };
  }

  /** The entries of the groups `picked`, in both sections. */
  private inPicked(
    picked: readonly string[],
  ): Record<ListSegment, readonly E[]> {
    const { open, archive } = this.lists();
    const groups = this.kind.groups;
    return {
      open: inGroups(open, groups, picked),
      archive: inGroups(archive, groups, picked),
    };
  }

  /**
   * How many entries `segment` would show with the groups `picked`. A list
   * with groups counts the hits of its search; one without counts all.
   */
  private countOf(segment: ListSegment, picked: readonly string[]): number {
    return archiveListRows(
      this.inPicked(picked),
      segment,
      this.kind.groups ? this.searched() : '',
      this.archiveShown(),
    ).filter((row) => row.kind === 'card').length;
  }

  /** "7 grinders". */
  private counted(count: number): string {
    const text = countKey(
      `${this.kind.texts}_COUNT`,
      count,
      this.translate.getCurrentLang() ?? 'en',
    );
    return this.translate.instant(text.key, text.params) as string;
  }

  /** The archive instead of the current entries; focus on its first one. */
  public showArchive(): void {
    this.showSegment('archive');
  }

  /**
   * The chip "Archive ×" ("show"): the current entries again; the chip of a
   * group: without it, in the same section. The chips move the focus to the
   * next one; without one it goes to the filter.
   */
  public removeChip(key = 'show'): void {
    const label = this.chips().find((chip) => chip.key === key)?.label;
    this.picked.update((picked) => picked.filter((value) => value !== key));
    this.toSegment(key === 'show' ? 'open' : this.segment());
    this.statusSaid.removed(label ?? '');
    if (this.chips().length === 0) {
      this.focusFilter();
    }
  }

  /**
   * Back to all current entries: the search and the filters cleared, the
   * sort kept; the message after it offers to undo that.
   */
  public resetFilters(): void {
    const query = this.query();
    const picked = this.picked();
    const segment = this.segment();
    this.query.set('');
    this.picked.set([]);
    this.toSegment('open');
    this.focusFilter();
    void offerFilterUndo(this.toast, this.destroyRef, () => {
      this.query.set(query);
      this.picked.set(picked);
      this.toSegment(segment);
    });
  }

  private focusFilter(): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(HEAD_FILTER),
    );
  }

  private showSegment(segment: ListSegment): void {
    this.toSegment(segment);
    const first = this.shownEntries()[0];
    if (first) {
      this.focusCard(first.config.uuid);
    } else {
      this.focusFilter();
    }
  }

  /** `segment` from its top, every card closed. */
  private toSegment(segment: ListSegment): void {
    this.chosen.set(segment);
    this.open.set(new Set());
    this.list()?.scrollToTop();
  }

  /**
   * Back from the archive: the current ones, with the focus on what leads
   * back: the archive row, or without a current entry its button on the card
   * of the empty list.
   */
  private backToOpen(): void {
    this.chosen.set('open');
    this.open.set(new Set());
    this.list()?.scrollToKey(ARCHIVE_ROW_KEY);
    afterNextRender(() => void this.focusWayToArchive(), {
      injector: this.injector,
    });
  }

  /** The list draws the archive row once it has scrolled there. */
  private async focusWayToArchive(): Promise<void> {
    for (let frame = 0; frame < ROW_WITHIN_FRAMES; frame++) {
      const row = this.host.nativeElement.querySelector<HTMLElement>(
        'app-archive-row button, app-empty-state ion-button.second',
      );
      if (row) {
        await whenShown(row);
        focusWhenShown(row);
        return;
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  /**
   * A new entry, or a copy of `copyOf`: beside the list on a wide tablet.
   * Added from the archive, it is current: the current entries show once it
   * is saved (V4 K3), and those of its group with them.
   */
  public async add(copyOf?: E): Promise<void> {
    const before = new Set(
      this.kind.entries().map((entry) => entry.config.uuid),
    );
    if (!this.split()) {
      await this.openForm(undefined, copyOf);
      this.showAdded(before);
      return;
    }
    if (await this.mayLeave()) {
      this.pane.set({ kind: 'new', before, copyOf });
    }
  }

  /** The entry added since `before`, in a list that shows it. */
  private showAdded(before: ReadonlySet<string>): E | undefined {
    const added = this.kind
      .entries()
      .find((entry) => !before.has(entry.config.uuid));
    if (!added) {
      return undefined;
    }
    if (this.segment() === 'archive') {
      this.chosen.set('open');
      this.open.set(new Set());
    }
    if (inGroups([added], this.kind.groups, this.picked()).length === 0) {
      this.picked.set([]);
    }
    return added;
  }

  public toggle(entry: E): void {
    const uuid = entry.config.uuid;
    this.open.update((open) => toggled(open, uuid));
    if (this.open().has(uuid)) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[${this.kind.cardAttr}="${CSS.escape(uuid)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /**
   * On a wide tablet: shows `entry` in the right column. Unsaved changes
   * there are asked about first; after "discard" the focus is on the card.
   */
  public async choose(entry: E): Promise<void> {
    const forming = this.paneForming();
    if (!(await this.mayLeave())) {
      return;
    }
    this.chosenEntry.set(entry.config.uuid);
    this.pane.set({ kind: 'detail' });
    if (forming) {
      this.focusCard(entry.config.uuid);
    }
  }

  /**
   * A button of an opened card, or Edit or Details of its sheet: Edit opens
   * in the right column beside the list. Any other, such as Restore of an
   * archived card, is carried out as in the sheet.
   */
  public async act(entry: E, action: string): Promise<void> {
    if (action === 'EDIT' && this.split()) {
      this.edit(entry);
    } else if (action === 'EDIT') {
      await this.openForm(entry);
    } else if (action === 'DETAIL') {
      await this.navController.navigateForward([
        this.kind.route,
        entry.config.uuid,
      ]);
    } else {
      await this.runRole(entry, action);
    }
  }

  /** Edit in the right column, at field `focus` if given. */
  public edit(entry: E, focus?: F): void {
    this.pane.set({ kind: 'edit', entry, focus });
  }

  /** The form in the right column closed; back to the detail. */
  public formClosed(saved: boolean): void {
    const pane = this.pane();
    if (pane.kind === 'new' && saved) {
      const added = this.showAdded(pane.before);
      this.chosenEntry.set(added?.config.uuid ?? this.chosenEntry());
    }
    this.pane.set({ kind: 'detail' });
    afterNextRender(
      () => {
        const target = this.afterForm(this.host.nativeElement);
        if (target) {
          void focusControl(target);
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * What takes the focus after Save or ×: Edit of the detail, or Add while there is no
   * entry to show. Null where what shows then takes it itself.
   */
  protected afterForm(root: HTMLElement): HTMLElement | null {
    return (
      root.querySelector<HTMLElement>('.pane-bar .edit') ??
      root.querySelector<HTMLElement>(WAY_TO_ADD)
    );
  }

  /** "Reset search" where nothing is found. */
  public resetSearch(): void {
    this.query.set('');
    this.listHead()?.focusSearch();
  }

  /**
   * Whether the page may change what the right column shows or be left:
   * at once without a form or without changes, else when they are
   * discarded. Also the guard of the route (Back, Android back), where
   * Back to the profile (`to`) leaves the archive first.
   */
  public mayLeave(to?: string): Promise<boolean> {
    if (to === '/home/profile' && this.segment() !== 'open') {
      this.backToOpen();
      return Promise.resolve(false);
    }
    const form = this.paneForm();
    return form ? form.confirmLeave() : Promise.resolve(true);
  }

  /**
   * "…" of a card or of the right column, or a long press on a card: the
   * sheet "More actions". Beside the list the details show already. An
   * action that would change the entry of a form there, or open another,
   * asks about its changes first and closes it.
   */
  public async more(entry: E): Promise<void> {
    this.leftFocus = null;
    this.menuFor.set(entry.config.uuid);
    const role = await this.pick(entry, this.split());
    this.menuFor.set(null);
    if (role !== undefined && !KEEPS_FORM.has(role) && this.paneForming()) {
      if (!(await this.mayLeave())) {
        return;
      }
      this.pane.set({ kind: 'detail' });
    }
    if (role === 'EDIT' || role === 'DETAIL') {
      await this.act(entry, role);
      return;
    }
    await this.runRole(entry, role);
  }

  /** Carries out `role`; once the entry has left, focus moves on. */
  private async runRole(entry: E, role: string | undefined): Promise<void> {
    const next = this.neighbour(entry.config.uuid);
    await this.run(entry, role, () => {
      if (this.split()) {
        this.chosenEntry.set(next ?? null);
      }
      this.open.update((open) => without(open, entry.config.uuid));
      this.moveFocus(next);
    });
  }

  /** The card after `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const shown = this.shownEntries();
    const at = shown.findIndex((one) => one.config.uuid === uuid);
    return (shown[at + 1] ?? shown[at - 1])?.config.uuid;
  }

  /**
   * Once a card has left the list, the focus goes to the card `uuid`, else
   * the archive row, else the add button.
   */
  private moveFocus(uuid: string | undefined): void {
    this.leftFocus = uuid;
    afterNextRender(
      () => {
        const target = this.afterLeaving(uuid);
        focusWhenShown(target);
        if (target?.ownerDocument.activeElement === target) {
          this.leftFocus = null;
        }
      },
      { injector: this.injector },
    );
  }

  private afterLeaving(uuid: string | undefined): HTMLElement | null {
    const root = this.host.nativeElement;
    return (
      (uuid && this.cardButton(uuid)) ||
      root.querySelector<HTMLElement>('app-archive-row button') ||
      root.querySelector<HTMLElement>(WAY_TO_ADD)
    );
  }

  private focusCard(uuid: string): void {
    afterNextRender(
      () => {
        const card = this.cardButton(uuid);
        if (card) {
          void whenShown(card).then(() => card.focus());
        }
      },
      { injector: this.injector },
    );
  }

  private cardButton(uuid: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      `[${this.kind.cardAttr}="${CSS.escape(uuid)}"] button.head`,
    );
  }
}

/** The section the boxes of the sheet choose. */
function segmentOf(state: FilterState): ListSegment {
  return state.only.includes('archive') ? 'archive' : 'open';
}
