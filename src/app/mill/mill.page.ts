import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
} from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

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
import { IMill } from '../../interfaces/mill/iMill';
import { UIMillHelper } from '../../services/uiMillHelper';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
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
import { MillDetailComponent } from './mill-detail/mill-detail.component';
import { MillStatsView } from './mill-detail/mill-stats-view';
import {
  MillFormComponent,
  MillFormFocus,
} from './mill-form/mill-form.component';
import { MillMenu } from './mill-menu';

type MillEntry = DeepReadonly<IMill>;

/**
 * The grinders in the list pattern of the equipment (`EquipmentListPage`); merging starts in a grinder's menu.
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
