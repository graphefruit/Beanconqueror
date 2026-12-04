import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonSearchbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  ActionsPopoverComponent,
  popoverAction,
} from '../../components/actions-popover/actions-popover.component';
import { HeaderComponent } from '../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { ReducedMotion } from '../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIMillHelper } from '../../services/uiMillHelper';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { millActions } from '../../stores/mills/mill-action-rules';
import {
  MillActionRunner,
  MillDeleteChoice,
  MillRef,
} from '../../stores/mills/mill-action-runner';
import {
  countKey,
  millMatches,
  SEARCH_FROM_ACTIVE_MILLS,
} from '../../stores/mills/mill-card-rules';
import { millLists, MillSegment } from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { MillCardComponent } from './mill-card/mill-card.component';
import {
  MILL_DELETE_CHOSEN,
  MillDeleteSheetComponent,
} from './mill-delete-sheet/mill-delete-sheet.component';

type MillEntry = DeepReadonly<IMill>;

/** Room the floating add button takes at the end of the list (H8). */
const FAB_ROOM_PX = 88;

/**
 * The grinders (K10 §1): the current ones, or the archive through a chip
 * that is there only while grinders are archived; a search from nine
 * current grinders on. One card is open at a time.
 */
@Component({
  selector: 'mill',
  templateUrl: './mill.page.html',
  styleUrl: './mill.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    VirtualListComponent,
    VirtualRowDirective,
    MillCardComponent,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonFab,
    IonFabButton,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
  ],
})
export class MillPage {
  private readonly millStore = inject(MillStore);
  private readonly usage = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly runner = inject(MillActionRunner);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly list =
    viewChild<VirtualListComponent<MillEntry>>(VirtualListComponent);
  private readonly content = viewChild(IonContent);
  public readonly millKey = (mill: MillEntry): string => mill.config.uuid;

  private readonly chosen = signal<MillSegment>('open');
  public readonly query = signal('');
  /** The uuid of the open card. */
  public readonly open = signal<string | null>(null);
  /** The uuid of the card whose "…" menu is open. */
  public readonly menuFor = signal<string | null>(null);

  private readonly lists = computed(() => {
    const hidden = this.runner.hidden();
    return millLists(
      this.millStore.entries().filter((mill) => !hidden.has(mill.config.uuid)),
    );
  });
  public readonly archiveCount = computed(() => this.lists().archive.length);
  public readonly showArchiveChip = computed(
    () => this.settings().show_archived_mills && this.archiveCount() > 0,
  );
  /** The archive falls back to the current grinders once it is empty. */
  public readonly segment = computed((): MillSegment =>
    this.showArchiveChip() ? this.chosen() : 'open',
  );
  public readonly showSearch = computed(
    () => this.lists().open.length >= SEARCH_FROM_ACTIVE_MILLS,
  );
  /** The grinders shown, by name. */
  public readonly mills = computed(() =>
    millMatches(
      this.lists()[this.segment()],
      this.showSearch() ? this.query() : '',
    ),
  );
  public readonly searching = computed(
    () => this.showSearch() && this.query().trim() !== '',
  );

  public constructor() {
    addIcons({ add });
  }

  public toggleArchive(): void {
    this.chosen.set(this.segment() === 'archive' ? 'open' : 'archive');
    this.open.set(null);
    this.list()?.scrollToTop();
  }

  public search(event: CustomEvent<{ value?: string | null }>): void {
    this.query.set(event.detail.value ?? '');
  }

  public async add(): Promise<void> {
    await this.uiMillHelper.addMill();
  }

  public toggle(mill: MillEntry): void {
    const uuid = mill.config.uuid;
    const opening = this.open() !== uuid;
    this.open.set(opening ? uuid : null);
    if (opening) {
      afterNextRender(() => void this.clearOfAddButton(uuid), {
        injector: this.injector,
      });
    }
  }

  public async act(mill: MillEntry, action: string): Promise<void> {
    const chosen = action as MILL_ACTION;
    if (chosen === MILL_ACTION.EDIT) {
      await this.uiMillHelper.editMill(mill);
    } else if (chosen === MILL_ACTION.DETAIL) {
      await this.uiMillHelper.detailMill(mill);
    }
  }

  public async more(mill: MillEntry, event: MouseEvent): Promise<void> {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const uuid = mill.config.uuid;
    const brews = this.usage.byMill().get(uuid)?.brews ?? 0;
    const language = this.translate.getCurrentLang() ?? 'en';
    const items = millActions(mill, { brews }).map((entry) =>
      popoverAction({
        role: entry.role,
        // "Show brews · 12": the menu's translate pipe keeps a text that is
        // no key as it is.
        translationKey:
          entry.count === undefined
            ? entry.translationKey
            : `${this.translate.instant(entry.translationKey) as string} · ${numberText(entry.count, language, { max: 0 })}`,
        icon: entry.icon,
      }),
    );
    this.menuFor.set(uuid);
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'mill-popover-actions',
      openedBy: event,
      items,
      breakpoints: [0, 0.5, 1],
      initialBreakpoint: 0.5,
    });
    this.menuFor.set(null);
    await this.runMenu(mill, role);
  }

  private async runMenu(
    mill: MillEntry,
    role: string | undefined,
  ): Promise<void> {
    const ref: MillRef = { uuid: mill.config.uuid, name: mill.name };
    switch (role as MILL_ACTION | undefined) {
      case MILL_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'mill');
        break;
      case MILL_ACTION.ARCHIVE:
        await this.leaving(ref, () => this.runner.archive(ref));
        break;
      case MILL_ACTION.UNARCHIVE:
        await this.leaving(ref, () => this.runner.unarchive(ref));
        break;
      case MILL_ACTION.DELETE:
        await this.delete(ref);
        break;
      default:
        break;
    }
  }

  /** Runs an action after which the card leaves the list (`moveFocus`). */
  private async leaving(
    mill: MillRef,
    run: () => Promise<boolean>,
  ): Promise<void> {
    const next = this.neighbour(mill);
    if (await run()) {
      this.moveFocus(next);
    }
  }

  /**
   * The card is hidden as soon as Undo is offered, and the focus moves on
   * then, not once the deletion is done.
   */
  private async delete(mill: MillRef): Promise<void> {
    const next = this.neighbour(mill);
    const result = await this.runner.delete(
      mill,
      (count) => this.askDelete(count),
      () => this.moveFocus(next),
    );
    if (result === 'archived') {
      this.moveFocus(next);
    }
  }

  /** The card after `mill`, or the one before; focus goes there next. */
  private neighbour(mill: MillRef): string | undefined {
    const shown = this.mills();
    const at = shown.findIndex((one) => one.config.uuid === mill.uuid);
    return (shown[at + 1] ?? shown[at - 1])?.config.uuid;
  }

  /**
   * Once a card has left the list, the focus goes to the card `uuid`, else
   * the archive chip, else the add button.
   */
  private moveFocus(uuid: string | undefined): void {
    this.open.set(null);
    afterNextRender(() => this.focusAfterLeaving(uuid), {
      injector: this.injector,
    });
  }

  private focusAfterLeaving(uuid: string | undefined): void {
    const root = this.host.nativeElement;
    const target =
      (uuid &&
        root.querySelector<HTMLElement>(
          `[data-mill="${CSS.escape(uuid)}"] button.head`,
        )) ||
      root.querySelector<HTMLElement>('.archive-chip') ||
      root.querySelector<HTMLElement>('ion-fab-button');
    target?.focus();
  }

  private async askDelete(brews: number): Promise<MillDeleteChoice> {
    const title = countKey('MILL_DELETE_SHEET_TITLE', brews);
    const modal = await this.modalController.create({
      component: MillDeleteSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tabletLayout.tablet()
        ? {}
        : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { brews },
      // The sheet has no visible title of its own for the dialog's name.
      htmlAttributes: {
        'aria-label': this.translate.instant(title.key, title.params) as string,
      },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<MillDeleteChoice>();
    return role === MILL_DELETE_CHOSEN ? data : undefined;
  }

  /** Scrolls an opened card so far up that its bar lies above the add button. */
  private async clearOfAddButton(uuid: string): Promise<void> {
    const content = this.content();
    const card = this.host.nativeElement.querySelector(
      `[data-mill="${CSS.escape(uuid)}"]`,
    );
    if (!content || !card) {
      return;
    }
    const scroller = await content.getScrollElement();
    const overlap =
      card.getBoundingClientRect().bottom -
      (scroller.getBoundingClientRect().bottom - FAB_ROOM_PX);
    if (overlap > 0) {
      await content.scrollByPoint(
        0,
        overlap,
        this.reducedMotion.on() ? 0 : 200,
      );
    }
  }
}

export default MillPage;
