import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, waterOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { WaterInformationCardComponent } from '../../../components/water-information-card/water-information-card.component';
import { IWater } from '../../../interfaces/water/iWater';
import { UIWaterHelper } from '../../../services/uiWaterHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { waterLists, WaterSegment } from '../../../stores/waters/water-rules';
import { WaterStore } from '../../../stores/waters/water.store';

type WaterEntry = DeepReadonly<IWater>;

@Component({
  selector: 'app-water',
  templateUrl: './water.page.html',
  styleUrls: ['./water.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    VirtualListComponent,
    VirtualRowDirective,
    WaterInformationCardComponent,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonFab,
    IonFabButton,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonIcon,
  ],
})
export class WaterPage {
  private readonly waterStore = inject(WaterStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiWaterHelper = inject(UIWaterHelper);

  private readonly list =
    viewChild<VirtualListComponent<WaterEntry>>(VirtualListComponent);
  public readonly waterKey = (water: WaterEntry): string => water.config.uuid;

  public readonly segment = signal<WaterSegment>('open');
  public readonly showArchive = computed(
    () => this.settings().show_archived_waters,
  );
  /**
   * Known gap kept from before: the archive tab lists its waters only while
   * archived beans are shown.
   */
  public readonly showsSegment = computed(
    () => this.segment() === 'open' || this.settings().show_archived_beans,
  );
  private readonly lists = computed(() =>
    waterLists(this.waterStore.entries()),
  );
  /** The waters of the segment shown, by name. */
  public readonly waters = computed(() =>
    this.showsSegment() ? this.lists()[this.segment()] : [],
  );

  public constructor() {
    addIcons({ add, waterOutline });
  }

  public segmentChanged(): void {
    this.list()?.scrollToTop();
  }

  public async add(): Promise<void> {
    await this.uiWaterHelper.addWater();
  }
}

export default WaterPage;
