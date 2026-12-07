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
import {
  ellipsisHorizontal,
  pencilOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import {
  AddButtonComponent,
  ScrollAway,
} from '../../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../../components/ui/archive-row/archive-row.component';
import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { ListHeadComponent } from '../../../components/ui/list-head/list-head.component';
import { revealCard } from '../../../components/ui/list-row/reveal-card';
import {
  SplitShown,
  SplitViewComponent,
} from '../../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { WATER_ACTION } from '../../../enums/water/waterActions';
import { IWater } from '../../../interfaces/water/iWater';
import { FOCUS_LOST_EVENT } from '../../../services/a11y/page-focus.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { ScreenReaderState } from '../../../services/a11y/screen-reader-state.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  archiveListRows,
  ListRow,
  ListSegment,
} from '../../../stores/core/archive-list';
import { DeepReadonly } from '../../../stores/core/read-only';
import { countKey } from '../../../stores/mills/mill-card-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { WaterActionRunner } from '../../../stores/waters/water-action-runner';
import { waterLists } from '../../../stores/waters/water-rules';
import { WaterStore } from '../../../stores/waters/water.store';
import { SubordinateHeadingsDirective } from '../../profile/subordinate-headings.directive';
import { focusControl, whenShown } from '../../settings/group/focus-setting';
import { WaterCardComponent } from './water-card/water-card.component';
import { WaterDetailComponent } from './water-detail/water-detail.component';
import {
  WaterFormComponent,
  WaterFormFocus,
} from './water-form/water-form.component';
import { WaterMenu } from './water-menu';

type WaterEntry = DeepReadonly<IWater>;

/** What the right column of a wide tablet shows. */
type Pane =
  | { readonly kind: 'detail' }
  | {
      readonly kind: 'edit';
      readonly uuid: string;
      readonly focus: WaterFormFocus | undefined;
    }
  | { readonly kind: 'new'; readonly before: ReadonlySet<string> };

/**
 * The waters: the current ones, ending with the row of the archive while
 * waters are archived (V5 T10), or the archive, which Back leaves first;
 * a search as soon as there is a water. On a phone one card is open at a
 * time and Details opens a page. On a wide tablet a card chooses the water shown in
 * the right column, where it is edited and added, too; leaving changes
 * there asks first, in the list, by Back and by Android back (`mayLeave`).
 */
@Component({
  selector: 'app-water',
  templateUrl: './water.page.html',
  // The equipment lists look alike: the styles of the grinder list.
  styleUrl: '../../mill/mill.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': 'columns()' },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    WaterCardComponent,
    WaterDetailComponent,
    WaterFormComponent,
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
export class WaterPage {
  private readonly waterStore = inject(WaterStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly runner = inject(WaterActionRunner);
  private readonly menu = inject(WaterMenu);
  private readonly navController = inject(NavController);
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<WaterEntry>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  private readonly paneForm = viewChild(WaterFormComponent);
  public readonly rowKey = (row: ListRow<WaterEntry>): string => row.key;

  private readonly chosen = signal<ListSegment>('open');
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
  /** List and detail side by side (TabletLayoutService.split). */
  public readonly split = this.tabletLayout.split;
  public readonly pane = signal<Pane>({ kind: 'detail' });
  private readonly chosenWater = signal<string | null>(null);
  /** A form in the right column, kept when the tablet is turned. */
  public readonly paneForming = computed(() => this.pane().kind !== 'detail');
  /** The columns are there: beside each other, or the form alone. */
  public readonly columns = computed(() => this.split() || this.paneForming());
  public readonly layout = computed((): SplitShown =>
    this.split() ? 'both' : this.paneForming() ? 'detail' : 'list',
  );

  private readonly lists = computed(() => {
    const hidden = this.runner.hidden();
    return waterLists(
      this.waterStore
        .entries()
        .filter((water) => !hidden.has(water.config.uuid)),
    );
  });
  public readonly archiveCount = computed(() => this.lists().archive.length);
  private readonly archiveShown = computed(
    () => this.settings().show_archived_waters && this.archiveCount() > 0,
  );
  /** The archive falls back to the current waters once it is empty. */
  public readonly segment = computed((): ListSegment =>
    this.archiveShown() ? this.chosen() : 'open',
  );
  /** The title of the list: "Archive" while the archive is shown. */
  public readonly listTitle = computed(() =>
    this.segment() === 'archive' ? 'TAB_ARCHIVE' : 'WATER_SECTION.NAV_WATER',
  );
  /** Where Back goes, which names it: from the archive to the current waters. */
  public readonly backTo = computed(() =>
    this.segment() === 'archive' ? 'WATER_SECTION.NAV_WATER' : 'NAV_PROFILE',
  );
  /** The search is there as soon as there is a water (V4 2.1). */
  public readonly showSearch = computed(
    () => this.lists().open.length + this.lists().archive.length > 0,
  );
  public readonly searching = computed(
    () => this.showSearch() && this.query().trim() !== '',
  );
  /** The waters found with the way to the archive, or the archived hits. */
  public readonly rows = computed(() =>
    archiveListRows(
      this.lists(),
      this.segment(),
      this.showSearch() ? this.query() : '',
      this.archiveShown(),
    ),
  );
  /** The waters shown, by name. */
  public readonly waters = computed(() =>
    this.rows().flatMap((row) => (row.kind === 'card' ? [row.entry] : [])),
  );
  /**
   * "Archive · 2 waters" with its name; the head of the archived hits with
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
      row: say('WATER_LIST_ARCHIVE_ROW', this.archiveCount()),
      rowSay: say('WATER_LIST_ARCHIVE_ROW_SAY', this.archiveCount()),
      head: this.translate.instant('LIST_IN_ARCHIVE_HEAD') as string,
      headSay: say('WATER_LIST_IN_ARCHIVE_SAY', shown),
    };
  });

  /** The water in the right column: the one chosen, else the first. */
  public readonly selected = computed(() => {
    const shown = this.waters();
    return (
      shown.find((water) => water.config.uuid === this.chosenWater()) ??
      shown[0]
    );
  });
  /** The water edited in the right column. */
  public readonly editing = computed(() => {
    const pane = this.pane();
    return pane.kind === 'edit'
      ? this.waterStore
          .entries()
          .find((water) => water.config.uuid === pane.uuid)
      : undefined;
  });
  /** The water marked in the list: the one shown or edited on the right. */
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
    addIcons({ ellipsisHorizontal, pencilOutline, waterOutline });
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

  /** The archive instead of the current waters; focus on its first one. */
  public showArchive(): void {
    this.showSegment('archive');
  }

  private showSegment(segment: ListSegment): void {
    this.chosen.set(segment);
    this.open.set(null);
    this.list()?.scrollToTop();
    const first = this.waters()[0];
    if (first) {
      this.focusCard(first.config.uuid);
    }
  }

  public async add(): Promise<void> {
    if (!this.split()) {
      await WaterFormComponent.open(this.modalController, {});
      return;
    }
    if (await this.mayLeave()) {
      const before = new Set(
        this.waterStore.entries().map((water) => water.config.uuid),
      );
      this.pane.set({ kind: 'new', before });
    }
  }

  public toggle(water: WaterEntry): void {
    const uuid = water.config.uuid;
    const opening = this.open() !== uuid;
    this.open.set(opening ? uuid : null);
    if (opening) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-water="${CSS.escape(uuid)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /**
   * On a wide tablet: shows `water` in the right column. Unsaved changes
   * there are asked about first; after "discard" the focus is on the card.
   */
  public async choose(water: WaterEntry): Promise<void> {
    const forming = this.paneForming();
    if (!(await this.mayLeave())) {
      return;
    }
    this.chosenWater.set(water.config.uuid);
    this.pane.set({ kind: 'detail' });
    if (forming) {
      this.focusCard(water.config.uuid);
    }
  }

  /**
   * A button of an opened card, or Edit or Details of its sheet: Edit opens
   * in the right column beside the list.
   */
  public async act(water: WaterEntry, action: string): Promise<void> {
    const chosen = action as WATER_ACTION;
    if (chosen === WATER_ACTION.EDIT && this.split()) {
      this.edit(water);
    } else if (chosen === WATER_ACTION.EDIT) {
      await WaterFormComponent.open(this.modalController, { water });
    } else if (chosen === WATER_ACTION.DETAIL) {
      await this.navController.navigateForward([
        '/home/profile/water',
        water.config.uuid,
      ]);
    }
  }

  /** Edit in the right column, at field `focus` if given. */
  public edit(water: WaterEntry, focus?: WaterFormFocus): void {
    this.pane.set({ kind: 'edit', uuid: water.config.uuid, focus });
  }

  /** The form in the right column closed; back to the detail. */
  public formClosed(saved: boolean): void {
    const pane = this.pane();
    if (pane.kind === 'new' && saved) {
      const added = this.waterStore
        .entries()
        .find((water) => !pane.before.has(water.config.uuid));
      this.chosenWater.set(added?.config.uuid ?? this.chosenWater());
    }
    this.pane.set({ kind: 'detail' });
    // After Save or ×, the focus is on Edit of the detail, or on
    // Add while there is no water to show.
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
  public async more(water: WaterEntry): Promise<void> {
    this.leftFocus = null;
    this.menuFor.set(water.config.uuid);
    const role = await this.menu.pick(water, this.split());
    this.menuFor.set(null);
    const chosen = role as WATER_ACTION | undefined;
    if (chosen === WATER_ACTION.EDIT || chosen === WATER_ACTION.DETAIL) {
      await this.act(water, chosen);
      return;
    }
    const next = this.neighbour(water.config.uuid);
    await this.menu.run(water, role, () => {
      if (this.split()) {
        this.chosenWater.set(next ?? null);
      }
      this.moveFocus(next);
    });
  }

  /** The card after `uuid`, or the one before; focus goes there next. */
  private neighbour(uuid: string): string | undefined {
    const shown = this.waters();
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
      `[data-water="${CSS.escape(uuid)}"] button.head`,
    );
  }
}

export default WaterPage;
