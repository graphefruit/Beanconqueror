import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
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
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { ActionSheetComponent } from '../../components/ui/action-sheet/action-sheet.component';
import { ActiveChipsComponent } from '../../components/ui/active-chips/active-chips.component';
import { AddButtonComponent } from '../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../components/ui/archive-row/archive-row.component';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import { ListHeadComponent } from '../../components/ui/list-head/list-head.component';
import { SplitViewComponent } from '../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIMillHelper } from '../../services/uiMillHelper';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { MillActionRunner } from '../../stores/mills/mill-action-runner';
import { millLists } from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  EquipmentKind,
  EquipmentListPage,
} from '../equipment/equipment-list-page';
import { SubordinateHeadingsDirective } from '../profile/subordinate-headings.directive';
import { MillCardComponent } from './mill-card/mill-card.component';
import { MillDetailComponent } from './mill-detail/mill-detail.component';
import {
  MillFormComponent,
  MillFormFocus,
} from './mill-form/mill-form.component';
import { MillMenu } from './mill-menu';

type MillEntry = DeepReadonly<IMill>;

/**
 * The grinders in the list pattern of the equipment (`EquipmentListPage`,
 * V5 T10), with merging grinders from the "…" of the list head from two
 * current grinders on.
 */
@Component({
  selector: 'mill',
  templateUrl: './mill.page.html',
  // The equipment lists look alike.
  styleUrl: '../equipment/equipment-list.page.scss',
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
    ActiveChipsComponent,
    EmptyStateComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
  ],
})
export class MillPage extends EquipmentListPage<MillEntry, MillFormFocus> {
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly menu = inject(MillMenu);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;

  protected readonly kind: EquipmentKind<MillEntry> = {
    entries: inject(MillStore).entries,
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

  public readonly openCount = computed(() => this.lists().open.length);
  /** The head offers merging from two current grinders on. */
  public readonly mergeOffered = computed(() => this.openCount() >= 2);
  public readonly listMenuOpen = signal(false);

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
