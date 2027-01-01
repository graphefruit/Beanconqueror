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
import { IVessel } from '../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { VesselActionRunner } from '../../stores/vessels/vessel-action-runner';
import { inOwnOrder, vesselLists } from '../../stores/vessels/vessel-rules';
import { VesselStore } from '../../stores/vessels/vessel.store';
import {
  EquipmentKind,
  EquipmentListPage,
} from '../equipment/equipment-list-page';
import { SubordinateHeadingsDirective } from '../profile/subordinate-headings.directive';
import { VesselCardComponent } from './vessel-card/vessel-card.component';
import { VesselDetailComponent } from './vessel-detail/vessel-detail.component';
import { VesselFormComponent } from './vessel-form/vessel-form.component';
import { VesselMenu, VESSELS_ROUTE } from './vessel-menu';
import { VesselWording } from './vessel-wording';

type VesselEntry = DeepReadonly<IVessel>;

/**
 * The vessels in the list pattern of the equipment (`EquipmentListPage`): the current ones, ending with the row of the archive, a search,
 * the card of each vessel and on a wide tablet its detail beside the list.
 * Besides the sorts of every list it has a custom sort, kept in the
 * settings, which the vessel chooser of the brew form follows.
 */
@Component({
  selector: 'app-vessel',
  templateUrl: './vessel.page.html',
  // The equipment lists look alike.
  styleUrl: '../equipment/equipment-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': 'columns()' },
  imports: [
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    VesselCardComponent,
    VesselDetailComponent,
    VesselFormComponent,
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
    EmptyStateComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
    ActiveChipsComponent,
  ],
})
export class VesselPage extends EquipmentListPage<VesselEntry, never> {
  private readonly menu = inject(VesselMenu);
  private readonly modalController = inject(ModalController);
  private readonly settings = inject(SettingsStore).settings;
  private readonly settingsCommands = inject(SettingsCommands);
  protected readonly words = inject(VesselWording);

  protected readonly kind: EquipmentKind<VesselEntry> = {
    entries: inject(VesselStore).entries,
    hidden: inject(VesselActionRunner).hidden,
    lists: vesselLists,
    showArchive: computed(() => true),
    title: 'VESSEL.NAV',
    route: VESSELS_ROUTE,
    cardAttr: 'data-vessel',
    texts: 'VESSEL.LIST',
    usage: inject(BrewUsageStore).byVessel,
    ownOrder: {
      order: computed(() => this.settings().vessel_list_order),
      save: (order) =>
        void this.settingsCommands.change({ vessel_list_order: order }),
      sorted: inOwnOrder,
      arrange: () =>
        this.navController.navigateForward(`${VESSELS_ROUTE}/order`).then(),
    },
  };
  protected readonly paneForm = viewChild(VesselFormComponent);

  protected async openForm(vessel?: VesselEntry): Promise<void> {
    const done = await VesselFormComponent.open(this.modalController, {
      vessel,
    });
    // "Choose" of "Already in the list": the detail of that vessel.
    if (done?.picked) {
      await this.navController.navigateForward([VESSELS_ROUTE, done.uuid]);
    }
  }

  /** "Choose" in the form beside the list: that vessel in the column. */
  protected showPicked(uuid: string): void {
    this.chosenEntry.set(uuid);
    this.formClosed(false);
  }

  protected pick(
    vessel: VesselEntry,
    inDetail: boolean,
  ): Promise<string | undefined> {
    return this.menu.pick(vessel, inDetail);
  }

  protected run(
    vessel: VesselEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return this.menu.run(vessel, role, gone);
  }
}

export default VesselPage;
