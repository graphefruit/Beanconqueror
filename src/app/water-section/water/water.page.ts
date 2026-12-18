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
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { waterOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { ActiveChipsComponent } from '../../../components/ui/active-chips/active-chips.component';
import { AddButtonComponent } from '../../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../../components/ui/archive-row/archive-row.component';
import { BarTitleComponent } from '../../../components/ui/bar-title/bar-title.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { ListFilterButtonComponent } from '../../../components/ui/list-head/list-filter-button.component';
import { ListHeadComponent } from '../../../components/ui/list-head/list-head.component';
import { SplitViewComponent } from '../../../components/ui/split-view/split-view.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { WATER_ACTION } from '../../../enums/water/waterActions';
import { IWater } from '../../../interfaces/water/iWater';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { WaterActionRunner } from '../../../stores/waters/water-action-runner';
import { waterLists } from '../../../stores/waters/water-rules';
import { WaterStore } from '../../../stores/waters/water.store';
import {
  EquipmentKind,
  EquipmentListPage,
} from '../../equipment/equipment-list-page';
import { SubordinateHeadingsDirective } from '../../profile/subordinate-headings.directive';
import { WaterCardComponent } from './water-card/water-card.component';
import { WaterDetailComponent } from './water-detail/water-detail.component';
import { WaterFormComponent } from './water-form/water-form.component';
import { WaterMenu } from './water-menu';

type WaterEntry = DeepReadonly<IWater>;

/**
 * The waters in the list pattern of the equipment (`EquipmentListPage`,
 * V4 K3, V5 T10): the current ones, ending with the row of the archive, a
 * search, the card of each water and on a wide tablet its detail beside the
 * list.
 */
@Component({
  selector: 'app-water',
  templateUrl: './water.page.html',
  // The equipment lists look alike.
  styleUrl: '../../equipment/equipment-list.page.scss',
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
export class WaterPage extends EquipmentListPage<WaterEntry, never> {
  private readonly menu = inject(WaterMenu);
  private readonly modalController = inject(ModalController);
  private readonly settings = inject(SettingsStore).settings;

  protected readonly kind: EquipmentKind<WaterEntry> = {
    entries: inject(WaterStore).entries,
    hidden: inject(WaterActionRunner).hidden,
    lists: waterLists,
    showArchive: computed(() => this.settings().show_archived_waters),
    title: 'WATER_SECTION.NAV_WATER',
    route: '/home/profile/water',
    cardAttr: 'data-water',
    texts: 'WATER_LIST',
    usage: inject(BrewUsageStore).byWater,
  };
  protected readonly paneForm = viewChild(WaterFormComponent);

  public constructor() {
    super();
    addIcons({ waterOutline });
  }

  protected openForm(water?: WaterEntry, copyOf?: WaterEntry): Promise<void> {
    return WaterFormComponent.open(this.modalController, { water, copyOf });
  }

  protected pick(
    water: WaterEntry,
    inDetail: boolean,
  ): Promise<string | undefined> {
    return this.menu.pick(water, inDetail);
  }

  protected run(
    water: WaterEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    // A copy opens where a new water does: beside the list on a tablet.
    return (role as WATER_ACTION | undefined) === WATER_ACTION.DUPLICATE
      ? this.add(water)
      : this.menu.run(water, role, gone);
  }
}

export default WaterPage;
