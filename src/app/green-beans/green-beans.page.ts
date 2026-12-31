import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonFooter,
  IonHeader,
  ModalController,
  NavController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../classes/storedOrReported';
import { HeaderComponent } from '../../components/header/header.component';
import { BarTitleComponent } from '../../components/list-head/bar-title.component';
import { HEAD_FILTER } from '../../components/list-head/head-filter';
import { ListHeadComponent } from '../../components/list-head/list-head.component';
import { RoastHistoryPage } from '../../components/roast-history/roast-history.page';
import {
  ActiveChip,
  ActiveChipsComponent,
} from '../../components/ui/active-chips/active-chips.component';
import {
  AddButtonComponent,
  ScrollAway,
} from '../../components/ui/add-button/add-button.component';
import { DetailBarComponent } from '../../components/ui/detail/detail-bar.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { toggled, without } from '../../components/ui/list-row/open-cards';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import { SaveLineComponent } from '../../components/ui/save-line/save-line.component';
import {
  SplitShown,
  SplitViewComponent,
} from '../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { GREEN_BEAN_ACTION } from '../../enums/green-beans/greenBeanAction';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { listStatusAnnouncer } from '../../services/a11y/list-status';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIGreenBeanHelper } from '../../services/uiGreenBeanHelper';
import { countKey } from '../../stores/core/count-key';
import { filterSaid } from '../../stores/core/filter-said';
import { DeepReadonly } from '../../stores/core/read-only';
import { greenBeanMain } from '../../stores/green-beans/green-bean-action-rules';
import {
  greenBeanList,
  greenBeanSortChoices,
  greenBeanSortShown,
  SORT_KEY,
} from '../../stores/green-beans/green-bean-rules';
import { GreenBeanStore } from '../../stores/green-beans/green-bean.store';
import { RecentSearches } from '../../stores/recent-searches';
import {
  roastIndex,
  RoastStats,
  roastStats,
} from '../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../stores/roasts/roast-index.store';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BeanFormComponent } from '../beans/bean-form/bean-form.component';
import { focusControl } from '../settings/group/focus-setting';
import { GreenBeanCardComponent } from './green-bean-card.component';
import { GreenBeanDetailComponent } from './green-bean-detail.component';
import { GREEN_BEANS_ROUTE } from './green-bean-detail.page';
import { GreenBeanMenu } from './green-bean-menu';

type GreenBeanEntry = DeepReadonly<IGreenBean>;

/** A card of the list: the green bean and its roasts. */
interface Row {
  readonly greenBean: GreenBeanEntry;
  readonly roasts: RoastStats;
}

const ARCHIVE = 'archive';

/**
 * The green coffee, a store (F2): the head with the title, the search and
 * "Sort and filter", the cards with their stock, last roasted first. The
 * archive is a filter of the sheet while the settings show it; a search
 * also finds archived ones, each card naming its state. Cards open on
 * their own and offer Details · Roast · "…". On a wide tablet the list and
 * the details stand side by side: a card chooses the green bean shown on
 * the right, and its pages open as modals over both.
 */
@Component({
  selector: 'app-green-beans',
  templateUrl: './green-beans.page.html',
  styleUrl: '../equipment/equipment-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': "layout() !== 'list'" },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    AddButtonComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    SplitViewComponent,
    DetailBarComponent,
    SaveLineComponent,
    VirtualListComponent,
    VirtualRowDirective,
    GreenBeanCardComponent,
    GreenBeanDetailComponent,
    BeanFormComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonFooter,
  ],
})
export class GreenBeansPage {
  private readonly greenBeanStore = inject(GreenBeanStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly menu = inject(GreenBeanMenu);
  private readonly helper = inject(UIGreenBeanHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly modalController = inject(ModalController);
  private readonly navController = inject(NavController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly t = appText();
  private readonly language = appLanguage();

  private readonly list =
    viewChild<VirtualListComponent<Row>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  public readonly rowKey = (row: Row): string => row.greenBean.config.uuid;

  /** List and detail side by side. */
  public readonly split = this.tabletLayout.split;
  public readonly query = signal('');
  /** The filter "Archive": archived green beans among the current ones. */
  public readonly archive = signal(false);
  /** The uuids of the open cards. */
  public readonly open = signal<ReadonlySet<string>>(new Set());
  /** The uuid of the green bean whose sheet is open. */
  public readonly menuFor = signal<string | null>(null);
  /** The green bean chosen for the right column. */
  private readonly chosen = signal<string | null>(null);
  /**
   * The green bean edited in the right column, as it was when Edit was
   * chosen: a copy the store hands later would reset the form. It stays when
   * the tablet is turned.
   */
  public readonly editing = signal<GreenBeanEntry | undefined>(undefined);
  /** Beside each other, or the form alone on a tablet turned upright. */
  public readonly layout = computed((): SplitShown =>
    this.split() ? 'both' : this.editing() ? 'detail' : 'list',
  );
  private readonly paneForm = viewChild(BeanFormComponent);
  public readonly recent = new RecentSearches('green-bean');
  public readonly typing = signal(false);
  private readonly scroll = new ScrollAway();
  private readonly screenReader = inject(ScreenReaderState).on;
  /** The "+" stays while a screen reader runs, which finds it by order. */
  public readonly addAway = computed(
    () => !this.screenReader() && this.scroll.away(),
  );

  private readonly entries = computed(() => {
    const hidden = this.menu.hidden();
    return this.greenBeanStore
      .entries()
      .filter((entry) => !hidden.has(entry.config.uuid));
  });
  private readonly archiveShown = computed(
    () => this.settings().show_archived_green_beans === true,
  );
  private readonly sort = computed(
    (): IBeanPageSort =>
      (this.settings().green_bean_sort?.[SORT_KEY] as
        IBeanPageSort | undefined) ?? {
        sort_after: BEAN_SORT_AFTER.UNKOWN,
        sort_order: BEAN_SORT_ORDER.UNKOWN,
      },
  );
  /** The roasts of every green bean from one index of the roasted beans. */
  private readonly index = inject(RoastIndexStore).index;
  private readonly view = computed(() =>
    this.listOf(this.archive() && this.archiveShown(), this.query()),
  );
  public readonly rows = computed((): Row[] => {
    const index = this.index();
    return this.view().shown.map((greenBean) => ({
      greenBean,
      roasts: roastStats(index.byGreenBean.get(greenBean.config.uuid) ?? []),
    }));
  });

  public readonly searchable = computed(() => this.entries().length > 0);
  public readonly narrowed = computed(
    () => (this.archive() && this.archiveShown()) || this.query().trim() !== '',
  );
  public readonly chips = computed((): ActiveChip[] =>
    this.archive() && this.archiveShown()
      ? [{ key: ARCHIVE, label: this.t('TAB_ARCHIVE') }]
      : [],
  );
  /** "3 von 11 Rohkaffees · 1 archiviert". */
  public readonly status = computed(() => {
    const { shown, total, archived } = this.view();
    const text = countKey('GREEN_BEAN_LIST_STATUS', total, this.language());
    const count = this.t(text.key, { shown: shown.length, total });
    return archived > 0
      ? `${count} · ${this.t('GREEN_BEAN_LIST_ARCHIVED', { count: archived })}`
      : count;
  });
  private readonly statusSaid = listStatusAnnouncer(
    'green-bean-list-status',
    () => {
      const shown = this.view().shown.length;
      const text = countKey('GREEN_BEAN_LIST_COUNT', shown, this.language());
      return {
        narrowed: this.narrowed(),
        status: this.status(),
        count: this.t(text.key, text.params),
      };
    },
  );
  /** "Sort and filter, sorted by last roasted, newest first". */
  public readonly filterSay = computed(() => {
    const { after, reversed } = greenBeanSortShown(this.sort());
    const choice = greenBeanSortChoices(this.sort()).find(
      (one) => one.after === after,
    );
    const order = choice
      ? `${this.t(choice.label)}, ${this.t(choice.orders[reversed ? 1 : 0])}`
      : '';
    return filterSaid(
      this.t('LIST_FILTER_SAY', { order }),
      this.chips().length,
      this.language(),
      this.t,
    );
  });

  /** What shows without a card. */
  public readonly empty = computed(() => {
    if (this.view().shown.length > 0) {
      return undefined;
    }
    const query = this.query().trim();
    if (query) {
      return {
        text: this.t('GREEN_BEAN_LIST_NO_HITS', { query }),
        action: '',
        live: true,
      };
    }
    if (this.entries().length > 0) {
      return {
        text: this.t('GREEN_BEAN_LIST_ALL_ARCHIVED'),
        action: this.archiveShown()
          ? this.t('GREEN_BEAN_LIST_SHOW_ARCHIVE')
          : '',
        live: false,
      };
    }
    // Beside the right column, which says it, the list only offers adding.
    return {
      text: this.split() ? '' : this.t('GREEN_BEAN_LIST_EMPTY'),
      action: this.split() ? '' : this.t('A11Y.ADD_GREEN_BEAN'),
      live: false,
    };
  });

  /** The green bean in the right column: the one chosen, else the first. */
  public readonly selected = computed(() => {
    const shown = this.view().shown;
    return (
      shown.find((entry) => entry.config.uuid === this.chosen()) ?? shown[0]
    );
  });
  public readonly selectedUuid = computed(
    () => this.selected()?.config.uuid ?? null,
  );
  public readonly paneMain = computed(() => {
    const greenBean = this.selected();
    return greenBean ? greenBeanMain(greenBean) : undefined;
  });
  public readonly noneAtAll = computed(() => this.entries().length === 0);

  public constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(
      () => void this.scroll.followContent(this.content(), destroyRef),
    );
  }

  public search(query: string): void {
    this.query.set(query);
    this.open.set(new Set());
    this.list()?.scrollToTop();
  }

  /** The filter "Archive" on or off; off from its chip, focus on the filter. */
  public setArchive(on: boolean): void {
    this.archive.set(on);
    this.open.set(new Set());
    this.list()?.scrollToTop();
    if (!on) {
      this.focusAfterRender(HEAD_FILTER);
    }
  }

  /** The chip "Archive ×": the current green beans again. */
  public removeChip(): void {
    this.setArchive(false);
    this.statusSaid.removed(this.t('TAB_ARCHIVE'));
  }

  /** The button of the empty list: add a green bean, or show the archive. */
  public async emptyAction(): Promise<void> {
    if (this.entries().length > 0) {
      this.setArchive(true);
    } else {
      await this.add();
    }
  }

  public async add(): Promise<void> {
    const before = new Set(
      this.greenBeanStore.entries().map((entry) => entry.config.uuid),
    );
    await this.helper.addGreenBean();
    const added = this.greenBeanStore
      .entries()
      .find((entry) => !before.has(entry.config.uuid));
    if (added && this.split()) {
      this.chosen.set(added.config.uuid);
    }
  }

  public toggle(greenBean: GreenBeanEntry): void {
    const uuid = greenBean.config.uuid;
    this.open.update((open) => toggled(open, uuid));
    if (this.open().has(uuid)) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-green-bean="${CSS.escape(uuid)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /**
   * On a wide tablet: shows `greenBean` in the right column. Unsaved changes
   * of a form there are asked about first.
   */
  public async choose(greenBean: GreenBeanEntry): Promise<void> {
    if (!(await this.mayLeave())) {
      return;
    }
    this.editing.set(undefined);
    this.chosen.set(greenBean.config.uuid);
  }

  /**
   * Whether the right column may show something else, or the page be left
   * (the guard of its route): at once without a form or its changes.
   */
  public mayLeave(): Promise<boolean> {
    const form = this.paneForm();
    return form ? form.confirmLeave() : Promise.resolve(true);
  }

  /** The form in the right column closed: back to the details, on Edit. */
  public formClosed(): void {
    this.editing.set(undefined);
    afterNextRender(
      () => {
        const edit = this.host.nativeElement.querySelector<HTMLElement>(
          '.column app-detail-bar .edit',
        );
        if (edit) {
          void focusControl(edit);
        }
      },
      { injector: this.injector },
    );
  }

  /** "…" of a card or of the right column, or a long press on a card. */
  public async more(greenBean: GreenBeanEntry): Promise<void> {
    this.menuFor.set(greenBean.config.uuid);
    let role: GREEN_BEAN_ACTION | undefined;
    try {
      role = await this.menu.pick(
        greenBean,
        this.split() && greenBean.config.uuid === this.selectedUuid(),
      );
    } finally {
      this.menuFor.set(null);
    }
    await this.act(greenBean, role);
  }

  /** A button of a card, of the right column, or an entry of the sheet. */
  public async act(
    greenBean: GreenBeanEntry,
    picked: string | undefined,
  ): Promise<void> {
    const role = picked as GREEN_BEAN_ACTION | undefined;
    const uuid = greenBean.config.uuid;
    // Beside the list Edit opens in the right column, as the machines do.
    if (role === GREEN_BEAN_ACTION.EDIT && this.split()) {
      if (await this.mayLeave()) {
        this.chosen.set(uuid);
        this.editing.set(greenBean);
      }
      return;
    }
    if (role !== undefined && this.editing() && !(await this.mayLeave())) {
      return;
    }
    if (role !== undefined) {
      this.editing.set(undefined);
    }
    const next = this.neighbour(uuid);
    await this.menu.run(greenBean, role, {
      details: () => this.details(greenBean),
      gone: () => {
        if (this.view().shown.some((entry) => entry.config.uuid === uuid)) {
          return;
        }
        this.open.update((open) => without(open, uuid));
        if (this.split()) {
          this.chosen.set(next ?? null);
        }
        this.focusCard(next);
      },
    });
    // Undone, the green bean is back: chosen again beside the list.
    if (
      role === GREEN_BEAN_ACTION.DELETE &&
      this.split() &&
      this.view().shown.some((entry) => entry.config.uuid === uuid)
    ) {
      this.chosen.set(uuid);
    }
  }

  /** "All roasts" beside the list: a modal over list and detail. */
  public async allRoasts(greenBean: GreenBeanEntry): Promise<void> {
    const opener = this.host.nativeElement.ownerDocument
      .activeElement as HTMLElement | null;
    await RoastHistoryPage.open(this.modalController, {
      at: 'green',
      uuid: greenBean.config.uuid,
    });
    opener?.focus();
  }

  /** Details: beside the list on a tablet, else their page. */
  private async details(greenBean: GreenBeanEntry): Promise<void> {
    if (this.split()) {
      await this.choose(greenBean);
      return;
    }
    await this.navController.navigateForward([
      GREEN_BEANS_ROUTE,
      greenBean.config.uuid,
    ]);
  }

  public async openFilter(): Promise<void> {
    const { after, reversed } = greenBeanSortShown(this.sort());
    const chosen = await FilterSheetComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      this.filterModel(),
      {
        sort: after,
        reversed,
        only: this.archive() ? [ARCHIVE] : [],
        picked: [],
      },
    );
    if (!chosen) {
      return;
    }
    const sort: IBeanPageSort = {
      sort_after: chosen.sort as BEAN_SORT_AFTER,
      sort_order: chosen.reversed
        ? BEAN_SORT_ORDER.DESCENDING
        : BEAN_SORT_ORDER.ASCENDING,
    };
    const changed = sort.sort_after !== after || chosen.reversed !== reversed;
    if (
      changed &&
      !(await storedOrReported(this.uiAlert, () =>
        this.settingsCommands.change({ green_bean_sort: { [SORT_KEY]: sort } }),
      ))
    ) {
      return;
    }
    this.archive.set(chosen.only.includes(ARCHIVE));
    this.open.set(new Set());
    this.list()?.scrollToTop();
    this.focusAfterRender(HEAD_FILTER);
  }

  private filterModel(): FilterSheetModel {
    const choices = greenBeanSortChoices(this.sort());
    const archived = this.entries().filter((entry) => entry.finished).length;
    return {
      sorts: choices.map((choice) => ({
        value: choice.after,
        label: this.t(choice.label),
      })),
      orders: (value) => {
        const choice = choices.find(
          (one) => one.after === (value as BEAN_SORT_AFTER),
        );
        return choice
          ? [this.t(choice.orders[0]), this.t(choice.orders[1])]
          : ['', ''];
      },
      only:
        this.archiveShown() && archived > 0
          ? [{ value: ARCHIVE, label: this.t('TAB_ARCHIVE'), count: archived }]
          : [],
      groups: [],
      result: (state: FilterState) => {
        const shown = this.listOf(state.only.includes(ARCHIVE), '').shown;
        const text = countKey(
          'GREEN_BEAN_LIST_COUNT',
          shown.length,
          this.language(),
        );
        return this.t(text.key, text.params);
      },
    };
  }

  private listOf(archive: boolean, query: string) {
    return greenBeanList(this.entries(), {
      query,
      archive,
      archiveShown: this.archiveShown(),
      sort: this.sort(),
      index: this.index(),
    });
  }

  /** The card after `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const shown = this.view().shown;
    const at = shown.findIndex((one) => one.config.uuid === uuid);
    return (shown[at + 1] ?? shown[at - 1])?.config.uuid;
  }

  /** Focus on the card `uuid`, else on the title of the list. */
  private focusCard(uuid: string | undefined): void {
    this.focusAfterRender(
      uuid
        ? `[data-green-bean="${CSS.escape(uuid)}"] button.head`
        : 'app-bar-title h1',
    );
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => {
        const target =
          this.host.nativeElement.querySelector<HTMLElement>(selector);
        if (target) {
          void focusControl(target);
        }
      },
      { injector: this.injector },
    );
  }
}

export default GreenBeansPage;
