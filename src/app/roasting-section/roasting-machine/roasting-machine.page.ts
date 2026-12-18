import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { RoastHistoryPage } from '../../../components/roast-history/roast-history.page';
import { ActiveChipsComponent } from '../../../components/ui/active-chips/active-chips.component';
import { AddButtonComponent } from '../../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../../components/ui/archive-row/archive-row.component';
import { BarTitleComponent } from '../../../components/ui/bar-title/bar-title.component';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { ListFilterButtonComponent } from '../../../components/ui/list-head/list-filter-button.component';
import { ListHeadComponent } from '../../../components/ui/list-head/list-head.component';
import { SplitViewComponent } from '../../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { ROASTING_MACHINE_ACTION } from '../../../enums/roasting-machine/roastingMachineAction';
import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { archiveLists, isArchived } from '../../../stores/core/archive-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import { RoastingMachineActionRunner } from '../../../stores/roasting-machines/roasting-machine-action-runner';
import { machineUsage } from '../../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  EquipmentKind,
  EquipmentListPage,
} from '../../equipment/equipment-list-page';
import { SubordinateHeadingsDirective } from '../../profile/subordinate-headings.directive';
import { RoastingMachineCardComponent } from './roasting-machine-card/roasting-machine-card.component';
import { RoastingMachineDetailComponent } from './roasting-machine-detail/roasting-machine-detail.component';
import { ROASTING_MACHINES_ROUTE } from './roasting-machine-detail/roasting-machine-detail.page';
import { RoastingMachineFormComponent } from './roasting-machine-form/roasting-machine-form.component';
import { RoastingMachineMenu } from './roasting-machine-menu';
import { RoastingMachineWording } from './roasting-machine-wording';

type Machine = DeepReadonly<IRoastingMachine>;

/**
 * The roasting machines in the list pattern of the grinders
 * (`EquipmentListPage`): the current ones, used last first and those never
 * used at the end, then the row of the archive; a search from nine machines
 * on. Each card opens on its own and Details opens the detail; on a wide
 * tablet the detail stands beside the list.
 */
@Component({
  selector: 'app-roasting-machine',
  templateUrl: './roasting-machine.page.html',
  // The equipment lists look alike.
  styleUrl: '../../equipment/equipment-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': 'columns()' },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    RoastingMachineCardComponent,
    RoastingMachineDetailComponent,
    RoastingMachineFormComponent,
    DetailBarComponent,
    SplitViewComponent,
    SubordinateHeadingsDirective,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    BarTitleComponent,
    ListHeadComponent,
    ListFilterButtonComponent,
    AddButtonComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
  ],
})
export class RoastingMachinePage extends EquipmentListPage<Machine, never> {
  private readonly menu = inject(RoastingMachineMenu);
  private readonly modalController = inject(ModalController);
  private readonly settings = inject(SettingsStore).settings;
  private readonly roasts = inject(RoastIndexStore).index;
  protected readonly words = inject(RoastingMachineWording);

  protected readonly kind: EquipmentKind<Machine> = {
    entries: inject(RoastingMachineStore).entries,
    hidden: inject(RoastingMachineActionRunner).hidden,
    lists: (machines) => archiveLists(machines, isArchived),
    showArchive: computed(
      () => this.settings().show_archived_roasting_machines,
    ),
    title: 'ROASTING_MACHINE_LIST_TITLE',
    route: ROASTING_MACHINES_ROUTE,
    cardAttr: 'data-roasting-machine',
    texts: 'ROASTING_MACHINE_LIST',
    usage: computed(() => machineUsage(this.roasts())),
    searchFrom: 9,
    statusInArchive: true,
    sortLabels: {
      brews: 'ROASTING_SECTION.ROASTING_MACHINE.TOTAL_ROAST_COUNT',
    },
  };
  protected readonly paneForm = viewChild(RoastingMachineFormComponent);

  protected openForm(machine?: Machine): Promise<void> {
    return RoastingMachineFormComponent.open(this.modalController, {
      machine,
    }).then(() => undefined);
  }

  protected pick(
    machine: Machine,
    inDetail: boolean,
  ): Promise<string | undefined> {
    return this.menu.pick(machine, inDetail);
  }

  protected run(
    machine: Machine,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return this.menu.run(machine, role, gone);
  }

  /** "Unarchive" below the roasts of the machine beside the list. */
  protected unarchive(machine: Machine): Promise<void> {
    return this.act(machine, ROASTING_MACHINE_ACTION.UNARCHIVE);
  }

  /** "All roasts" beside the list: a modal over list and detail. */
  protected async allRoasts(machine: Machine): Promise<void> {
    const opener = document.activeElement as HTMLElement | null;
    await RoastHistoryPage.open(this.modalController, {
      at: 'machine',
      uuid: machine.config.uuid,
    });
    opener?.focus();
  }
}

export default RoastingMachinePage;
