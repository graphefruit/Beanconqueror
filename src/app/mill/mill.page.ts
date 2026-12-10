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
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, pencilOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { ActionSheetComponent } from '../../components/ui/action-sheet/action-sheet.component';
import {
  AddButtonComponent,
  ScrollAway,
} from '../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../components/ui/archive-row/archive-row.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import { ListHeadComponent } from '../../components/ui/list-head/list-head.component';
import { revealCard } from '../../components/ui/list-row/reveal-card';
import {
  SplitShown,
  SplitViewComponent,
} from '../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { FOCUS_LOST_EVENT } from '../../services/a11y/page-focus.service';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../services/a11y/screen-reader-state.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIMillHelper } from '../../services/uiMillHelper';
import { DeepReadonly } from '../../stores/core/read-only';
import { MillActionRunner } from '../../stores/mills/mill-action-runner';
import { countKey } from '../../stores/mills/mill-card-rules';
import {
  millLists,
  MillRow,
  millRows,
  MillSegment,
} from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { SubordinateHeadingsDirective } from '../profile/subordinate-headings.directive';
import { focusControl, whenShown } from '../settings/group/focus-setting';
import { MillCardComponent } from './mill-card/mill-card.component';
import { MillDetailComponent } from './mill-detail/mill-detail.component';
import {
  MillFormComponent,
  MillFormFocus,
} from './mill-form/mill-form.component';
import { MillMenu } from './mill-menu';

type MillEntry = DeepReadonly<IMill>;

/** What the right column of a wide tablet shows. */
type Pane =
  | { readonly kind: 'detail' }
  | {
      readonly kind: 'edit';
      readonly uuid: string;
      readonly focus: MillFormFocus | undefined;
    }
  | { readonly kind: 'new'; readonly before: ReadonlySet<string> };

/**
 * The grinders: the current ones, ending with the row of the archive while
 * grinders are archived (V5 T10), or the archive, which Back leaves first;
 * a search as soon as there is a grinder. On a phone one card is open at a time and Details
 * opens a page. On a wide tablet a card chooses the grinder shown in
 * the right column, where it is edited and added, too; leaving changes
 * there asks first, in the list, by Back and by Android back (`mayLeave`).
 */
@Component({
  selector: 'mill',
  templateUrl: './mill.page.html',
  styleUrl: './mill.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': 'columns()' },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    MillCardComponent,
    MillDetailComponent,
    MillFormComponent,
    SplitViewComponent,
    SubordinateHeadingsDirective,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonButton,
    IonContent,
    IonIcon,
    ListHeadComponent,
    AddButtonComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
  ],
})
export class MillPage {
  private readonly millStore = inject(MillStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly runner = inject(MillActionRunner);
  private readonly menu = inject(MillMenu);
  private readonly navController = inject(NavController);
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<MillEntry>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  private readonly paneForm = viewChild(MillFormComponent);
  public readonly rowKey = (row: MillRow<MillEntry>): string => row.key;

  private readonly chosen = signal<MillSegment>('open');
  public readonly query = signal('');
  /** The uuid of the open card. */
  public readonly open = signal<string | null>(null);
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

  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly tablet = this.tabletLayout.tablet;
  /** List and detail side by side (TabletLayoutService.split). */
  public readonly split = this.tabletLayout.split;
  public readonly pane = signal<Pane>({ kind: 'detail' });
  private readonly chosenMill = signal<string | null>(null);
  /** A form in the right column, kept when the tablet is turned. */
  public readonly paneForming = computed(() => this.pane().kind !== 'detail');
  /** The columns are there: beside each other, or the form alone. */
  public readonly columns = computed(() => this.split() || this.paneForming());
  public readonly layout = computed((): SplitShown =>
    this.split() ? 'both' : this.paneForming() ? 'detail' : 'list',
  );

  private readonly lists = computed(() => {
    const hidden = this.runner.hidden();
    return millLists(
      this.millStore.entries().filter((mill) => !hidden.has(mill.config.uuid)),
    );
  });
  public readonly archiveCount = computed(() => this.lists().archive.length);
  public readonly openCount = computed(() => this.lists().open.length);
  /** The head offers merging from two current grinders on. */
  public readonly mergeOffered = computed(() => this.openCount() >= 2);
  public readonly listMenuOpen = signal(false);
  private readonly archiveShown = computed(
    () => this.settings().show_archived_mills && this.archiveCount() > 0,
  );
  /** The archive falls back to the current grinders once it is empty. */
  public readonly segment = computed((): MillSegment =>
    this.archiveShown() ? this.chosen() : 'open',
  );
  /** The title of the list: "Archive" while the archive is shown. */
  public readonly listTitle = computed(() =>
    this.segment() === 'archive' ? 'TAB_ARCHIVE' : 'NAV_MILL',
  );
  /** Where Back goes, which names it: from the archive to the current grinders. */
  public readonly backTo = computed(() =>
    this.segment() === 'archive' ? 'NAV_MILL' : 'NAV_PROFILE',
  );
  /** The search is there as soon as there is a grinder (V4 2.1). */
  public readonly showSearch = computed(
    () => this.lists().open.length + this.lists().archive.length > 0,
  );
  public readonly searching = computed(
    () => this.showSearch() && this.query().trim() !== '',
  );
  /** The grinders found with the way to the archive, or the archived hits. */
  public readonly rows = computed(() =>
    millRows(
      this.lists(),
      this.segment(),
      this.showSearch() ? this.query() : '',
      this.archiveShown(),
    ),
  );
  /** The grinders shown, by name. */
  public readonly mills = computed(() =>
    this.rows().flatMap((row) => (row.kind === 'card' ? [row.mill] : [])),
  );
  /**
   * "Archive · 2 grinders" with its name; the head of the archived hits with
   * the number it shows.
   */
  public readonly archiveTexts = computed(() => {
    const say = (prefix: string, count: number) => {
      const text = countKey(prefix, count);
      return this.translate.instant(text.key, text.params) as string;
    };
    const head = this.rows().find((row) => row.kind === 'archiveHead');
    const shown = head?.kind === 'archiveHead' ? head.count : 0;
    return {
      row: say('MILL_LIST_ARCHIVE_ROW', this.archiveCount()),
      rowSay: say('MILL_LIST_ARCHIVE_ROW_SAY', this.archiveCount()),
      head: this.translate.instant('LIST_IN_ARCHIVE_HEAD') as string,
      headSay: say('MILL_LIST_IN_ARCHIVE_SAY', shown),
    };
  });

  /** The grinder in the right column: the one chosen, else the first. */
  public readonly selected = computed(() => {
    const shown = this.mills();
    return (
      shown.find((mill) => mill.config.uuid === this.chosenMill()) ?? shown[0]
    );
  });
  /** The grinder edited in the right column. */
  public readonly editing = computed(() => {
    const pane = this.pane();
    return pane.kind === 'edit'
      ? this.millStore.entries().find((mill) => mill.config.uuid === pane.uuid)
      : undefined;
  });
  /** The grinder marked in the list: the one shown or edited on the right. */
  public readonly current = computed(() => {
    const pane = this.pane();
    return pane.kind === 'edit'
      ? pane.uuid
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
    addIcons({ ellipsisHorizontal, pencilOutline });
    const destroyRef = inject(DestroyRef);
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
        target.focus();
      }
    };
    document.addEventListener(FOCUS_LOST_EVENT, onFocusLost);
    destroyRef.onDestroy(() =>
      document.removeEventListener(FOCUS_LOST_EVENT, onFocusLost),
    );
  }

  /** The archive instead of the current grinders; focus on its first one. */
  public showArchive(): void {
    this.showSegment('archive');
  }

  private showSegment(segment: MillSegment): void {
    this.chosen.set(segment);
    this.open.set(null);
    this.list()?.scrollToTop();
    const first = this.mills()[0];
    if (first) {
      this.focusCard(first.config.uuid);
    }
  }

  public async add(): Promise<void> {
    if (!this.split()) {
      await this.uiMillHelper.addMill();
      return;
    }
    if (await this.mayLeave()) {
      const before = new Set(
        this.millStore.entries().map((mill) => mill.config.uuid),
      );
      this.pane.set({ kind: 'new', before });
    }
  }

  public toggle(mill: MillEntry): void {
    const uuid = mill.config.uuid;
    const opening = this.open() !== uuid;
    this.open.set(opening ? uuid : null);
    if (opening) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-mill="${CSS.escape(uuid)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /**
   * On a wide tablet: shows `mill` in the right column. Unsaved changes
   * there are asked about first; after "discard" the focus is on the card.
   */
  public async choose(mill: MillEntry): Promise<void> {
    const forming = this.paneForming();
    if (!(await this.mayLeave())) {
      return;
    }
    this.chosenMill.set(mill.config.uuid);
    this.pane.set({ kind: 'detail' });
    if (forming) {
      this.focusCard(mill.config.uuid);
    }
  }

  /**
   * A button of an opened card, or Edit or Details of its sheet: Edit opens
   * in the right column beside the list; Restore leaves the archive.
   */
  public async act(mill: MillEntry, action: string): Promise<void> {
    const chosen = action as MILL_ACTION;
    if (chosen === MILL_ACTION.EDIT && this.split()) {
      this.edit(mill);
    } else if (chosen === MILL_ACTION.EDIT) {
      await this.uiMillHelper.editMill(mill);
    } else if (chosen === MILL_ACTION.DETAIL) {
      await this.navController.navigateForward([
        '/home/profile/mills',
        mill.config.uuid,
      ]);
    } else {
      await this.run(mill, chosen);
    }
  }

  /** Edit in the right column, at field `focus` if given. */
  public edit(mill: MillEntry, focus?: MillFormFocus): void {
    this.pane.set({ kind: 'edit', uuid: mill.config.uuid, focus });
  }

  /** The form in the right column closed; back to the detail. */
  public formClosed(saved: boolean): void {
    const pane = this.pane();
    if (pane.kind === 'new' && saved) {
      const added = this.millStore
        .entries()
        .find((mill) => !pane.before.has(mill.config.uuid));
      this.chosenMill.set(added?.config.uuid ?? this.chosenMill());
    }
    this.pane.set({ kind: 'detail' });
    // After Save or ×, the focus is on Edit of the detail, or on
    // Add while there is no grinder to show.
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const target =
          root.querySelector<HTMLElement>('.pane-edit') ??
          root.querySelector<HTMLElement>('.pane-add');
        if (target) {
          void focusControl(target);
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * Whether the page may change what the right column shows or be left:
   * at once without a form or without changes, else when they are
   * discarded. Also the guard of the route (Back, Android back), where
   * Back to the profile (`to`) leaves the archive first.
   */
  public mayLeave(to?: string): Promise<boolean> {
    if (to === '/home/profile' && this.segment() === 'archive') {
      this.showSegment('open');
      return Promise.resolve(false);
    }
    const form = this.paneForm();
    return form ? form.confirmLeave() : Promise.resolve(true);
  }

  /**
   * "…" of a card or of the right column, or a long press on a card: the
   * sheet "More actions". Beside the list the details show already.
   */
  public async more(mill: MillEntry): Promise<void> {
    this.leftFocus = null;
    this.menuFor.set(mill.config.uuid);
    const role = await this.menu.pick(mill, this.split());
    this.menuFor.set(null);
    const chosen = role as MILL_ACTION | undefined;
    if (chosen === MILL_ACTION.EDIT || chosen === MILL_ACTION.DETAIL) {
      await this.act(mill, chosen);
      return;
    }
    await this.run(mill, role);
  }

  /** Carries out `role` of the menu; focus moves on when the card leaves. */
  private async run(mill: MillEntry, role: string | undefined): Promise<void> {
    const next = this.neighbour(mill.config.uuid);
    await this.menu.run(
      mill,
      role,
      () => {
        if (this.split()) {
          this.chosenMill.set(next ?? null);
        }
        this.moveFocus(next);
      },
      (target) => void this.showMerged(target),
    );
  }

  /** The "…" of the list head: merging grinders. */
  public async listMore(): Promise<void> {
    this.listMenuOpen.set(true);
    const role = await ActionSheetComponent.pick(this.modalController, {
      id: 'mill-list-actions',
      title: this.translate.instant('NAV_MILL') as string,
      groups: signal([
        {
          actions: [
            {
              role: MILL_ACTION.MERGE,
              translationKey: 'MILL_MERGE',
              icon: 'git-merge-outline',
            },
          ],
        },
      ]),
      tablet: this.tablet(),
    });
    this.listMenuOpen.set(false);
    if ((role as MILL_ACTION | undefined) === MILL_ACTION.MERGE) {
      const target = await this.menu.merge();
      if (target) {
        await this.showMerged(target);
      }
    }
  }

  /** After merging: the main grinder, beside the list or as its page. */
  private async showMerged(target: string): Promise<void> {
    if (await this.mayLeave()) {
      if (this.split()) {
        this.chosenMill.set(target);
        this.pane.set({ kind: 'detail' });
      } else {
        await this.navController.navigateForward([
          '/home/profile/mills',
          target,
        ]);
      }
    }
  }

  /** The card after `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const shown = this.mills();
    const at = shown.findIndex((one) => one.config.uuid === uuid);
    return (shown[at + 1] ?? shown[at - 1])?.config.uuid;
  }

  /**
   * Once a card has left the list, the focus goes to the card `uuid`, else
   * the archive row, else the add button.
   */
  private moveFocus(uuid: string | undefined): void {
    this.open.set(null);
    this.leftFocus = uuid;
    afterNextRender(
      () => {
        const target = this.afterLeaving(uuid);
        target?.focus();
        if (target && target.ownerDocument.activeElement === target) {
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
      root.querySelector<HTMLElement>('app-add-button button')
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
      `[data-mill="${CSS.escape(uuid)}"] button.head`,
    );
  }
}

export default MillPage;
