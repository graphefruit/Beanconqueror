import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { leadUpWithHardwareBack } from '../../classes/angular/lead-one-level-up';
import { HeaderComponent } from '../../components/header/header.component';
import { BarTitleComponent } from '../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../components/list-head/list-head.component';
import { ActiveChipsComponent } from '../../components/ui/active-chips/active-chips.component';
import { AddButtonComponent } from '../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../components/ui/archive-row/archive-row.component';
import { DetailBarComponent } from '../../components/ui/detail/detail-bar.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import { SplitViewComponent } from '../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { GrinderStandings } from '../../services/grinder-standings';
import { UIMillHelper } from '../../services/uiMillHelper';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  GrinderAction,
  hasGrinderModel,
  isGrinderAction,
} from '../../stores/mills/grinder-view-rules';
import { withoutMerged } from '../../stores/mills/merge-rules';
import { MillActionRunner } from '../../stores/mills/mill-action-runner';
import { millLists } from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { RecentSearches } from '../../stores/recent-searches';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  EquipmentKind,
  EquipmentListPage,
} from '../equipment/equipment-list-page';
import { SubordinateHeadingsDirective } from '../profile/subordinate-headings.directive';
import { MillCardComponent } from './mill-card/mill-card.component';
import { GrinderWay } from './mill-connection/grinder-way';
import { GrinderWizardComponent } from './mill-connection/grinder-wizard.component';
import { GrinderPage } from './mill-connection/grinder.page';
import { MillDetailComponent } from './mill-detail/mill-detail.component';
import { MillStatsView } from './mill-detail/mill-stats-view';
import {
  MillFormComponent,
  MillFormFocus,
} from './mill-form/mill-form.component';
import { MillMenu } from './mill-menu';

type MillEntry = DeepReadonly<IMill>;

/** What of the Bluetooth grinder of a mill stands in the right column. */
interface AtGrinder {
  readonly uuid: string;
  /** The wizard, else the page of the grinder. */
  readonly isWizard: boolean;
  /** The mill was added just now. */
  readonly isNew: boolean;
}

/**
 * The grinders in the list pattern of the equipment (`EquipmentListPage`); merging starts
 * in a grinder's menu. On a wide tablet the wizard and the page of a Bluetooth grinder
 * take the place of the detail.
 */
@Component({
  selector: 'mill',
  templateUrl: './mill.page.html',
  // The equipment lists look alike.
  styleUrl: '../equipment/equipment-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The form takes the place of the detail in the column.
  providers: [MillStatsView],
  host: { class: 'bq-page', '[class.bq-split-page]': 'columns()' },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    MillCardComponent,
    MillDetailComponent,
    MillFormComponent,
    GrinderPage,
    GrinderWizardComponent,
    SplitViewComponent,
    SubordinateHeadingsDirective,
    TranslatePipe,
    HeaderComponent,
    DetailBarComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    BarTitleComponent,
    ListHeadComponent,
    AddButtonComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
  ],
})
export class MillPage extends EquipmentListPage<MillEntry, MillFormFocus> {
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiMillHelper = inject(UIMillHelper);
  protected readonly menu = inject(MillMenu);
  private readonly millStore = inject(MillStore);
  private readonly way = inject(GrinderWay);
  private readonly grinders = inject(GrinderStandings);
  private readonly toShow = signal<AtGrinder | undefined>(undefined);
  /** Another tab or a page above it can lie over the list. */
  private isInSight = true;

  protected readonly kind: EquipmentKind<MillEntry> = {
    entries: computed(() => withoutMerged(this.millStore.entries())),
    hidden: inject(MillActionRunner).hidden,
    lists: millLists,
    showArchive: computed(() => this.settings().show_archived_mills),
    title: 'NAV_MILL',
    route: '/home/profile/mills',
    cardAttr: 'data-mill',
    texts: 'MILL_LIST',
    usage: inject(BrewUsageStore).byMill,
  };
  protected readonly paneForm = viewChild(MillFormComponent);
  /** The terms searched last, on this device only. */
  public readonly recent = new RecentSearches('mill');
  /** No grinder at all, not only none found or archived. */
  protected readonly noneAtAll = computed(
    () => !this.searching() && this.segment() === 'open',
  );

  private readonly wizard = viewChild(GrinderWizardComponent);
  private readonly grinderPage = viewChild(GrinderPage);
  /** That of the mill that stands in the column. */
  protected readonly atGrinder = computed(() => {
    const shown = this.toShow();
    return this.split() && shown?.uuid === this.selected()?.config.uuid
      ? shown
      : undefined;
  });

  /** The id of the title that names the column. */
  protected readonly columnTitle = computed(() => {
    const shown = this.atGrinder();
    return this.paneForming()
      ? 'mill-form-title'
      : !shown
        ? 'mill-pane-title'
        : shown.isWizard
          ? 'grinder-wizard-title'
          : 'grinder-page-title';
  });

  public constructor() {
    super();
    // Without its column, or with another mill in it, the wizard has ended.
    effect(() => {
      const shown = this.toShow();
      if (!shown || this.atGrinder() || this.paneForming()) {
        return;
      }
      const isTurned =
        !this.split() && shown.uuid === this.selected()?.config.uuid;
      untracked(() => {
        this.toShow.set(undefined);
        // A tablet that is turned has no column: the page goes on alone.
        if (isTurned && !shown.isWizard && this.isInSight) {
          void this.way.openPage(shown.uuid, { from: 'mills' });
        }
      });
    });
    // They are no routes here, so Android back would leave the whole list.
    leadUpWithHardwareBack(
      () => !!this.atGrinder(),
      () => {
        // A form opened from its page lies over it.
        const form = this.paneForm();
        if (form) {
          void form.close();
        } else {
          this.grinderClosed();
        }
      },
    );
  }

  public ionViewWillLeave(): void {
    this.isInSight = false;
    this.wizard()?.rest();
    this.grinderPage()?.rest();
  }

  public ionViewWillEnter(): void {
    this.isInSight = true;
    this.wizard()?.comeBack();
    this.grinderPage()?.comeBack();
  }

  /** To the wizard or the page of the Bluetooth grinder: beside the list where there is a column. */
  protected async toGrinder(
    mill: MillEntry,
    action: GrinderAction,
  ): Promise<void> {
    const { uuid } = mill.config;
    if (!this.split()) {
      await this.way.go(uuid, action, { from: 'mills' });
      return;
    }
    this.chosenEntry.set(uuid);
    this.toShow.set({
      uuid,
      isWizard: action === MILL_ACTION.CONNECT_GRINDER,
      isNew: false,
    });
    // The wizard sees to its titles itself.
    if (action !== MILL_ACTION.CONNECT_GRINDER) {
      this.focusColumn();
    }
    if (action === MILL_ACTION.RECONNECT_GRINDER) {
      await this.grinders.connect(uuid);
    }
  }

  /** The wizard or the page has ended: the mill again, which is read from its name on. */
  protected grinderClosed(): void {
    this.toShow.set(undefined);
    this.focusColumn();
  }

  /** The title of what stands in the column now, which is read from there on. */
  private focusColumn(): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        '.pane-bar h2, #grinder-page-title',
      ),
    );
  }

  /** A value on the page leads to its field of the form, and that back to the page. */
  protected editFromGrinder(focus: MillFormFocus): void {
    const mill = this.selected();
    if (mill) {
      super.edit(mill, focus);
    }
  }

  public override edit(mill: MillEntry, focus?: MillFormFocus): void {
    this.toShow.set(undefined);
    super.edit(mill, focus);
  }

  public override async choose(mill: MillEntry): Promise<void> {
    await super.choose(mill);
    // Unless the changes in the form are to be kept.
    if (!this.paneForming()) {
      this.toShow.set(undefined);
    }
  }

  public override formClosed(saved: boolean): void {
    const pane = this.pane();
    super.formClosed(saved);
    const added =
      saved && pane.kind === 'new'
        ? this.kind
            .entries()
            .find(({ config }) => !pane.before.has(config.uuid))
        : undefined;
    if (!added || !hasGrinderModel(added)) {
      return;
    }
    const { uuid } = added.config;
    // No column once the tablet was turned, nor for one that the search leaves out.
    if (this.split() && this.selected()?.config.uuid === uuid) {
      this.toShow.set({ uuid, isWizard: true, isNew: true });
    } else {
      void this.way.openWizard(uuid, true);
    }
  }

  protected override afterForm(root: HTMLElement): HTMLElement | null {
    const shown = this.atGrinder();
    if (!shown) {
      return super.afterForm(root);
    }
    return shown.isWizard
      ? null
      : root.querySelector<HTMLElement>('#grinder-page-title');
  }

  protected async openForm(mill?: MillEntry): Promise<void> {
    if (mill) {
      await this.uiMillHelper.editMill(mill);
    } else {
      await this.uiMillHelper.addMill();
    }
  }

  protected pick(
    mill: MillEntry,
    inDetail: boolean,
  ): Promise<string | undefined> {
    return this.menu.pick(mill, inDetail);
  }

  protected run(
    mill: MillEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    if (isGrinderAction(role)) {
      return this.toGrinder(mill, role);
    }
    return this.menu.run(
      mill,
      role,
      gone,
      (target) => void this.showMerged(target),
    );
  }

  /** After merging: the main grinder, beside the list or as its page. */
  private async showMerged(target: string): Promise<void> {
    if (await this.mayLeave()) {
      if (this.split()) {
        this.chosenEntry.set(target);
        this.pane.set({ kind: 'detail' });
      } else {
        await this.navController.navigateForward([
          '/home/profile/mills',
          target,
        ]);
      }
    }
  }
}

export default MillPage;
