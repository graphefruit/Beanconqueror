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
import { add } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { MillInformationCardComponent } from '../../components/mill-information-card/mill-information-card.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { IMill } from '../../interfaces/mill/iMill';
import { UIMillHelper } from '../../services/uiMillHelper';
import { DeepReadonly } from '../../stores/core/read-only';
import { millLists, MillSegment } from '../../stores/mills/mill-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { SettingsStore } from '../../stores/settings/settings.store';

type MillEntry = DeepReadonly<IMill>;

@Component({
  selector: 'mill',
  templateUrl: './mill.page.html',
  styleUrls: ['./mill.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    VirtualListComponent,
    VirtualRowDirective,
    MillInformationCardComponent,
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
export class MillPage {
  private readonly millStore = inject(MillStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiMillHelper = inject(UIMillHelper);

  private readonly list =
    viewChild<VirtualListComponent<MillEntry>>(VirtualListComponent);
  public readonly millKey = (mill: MillEntry): string => mill.config.uuid;

  public readonly segment = signal<MillSegment>('open');
  public readonly showArchive = computed(
    () => this.settings().show_archived_mills,
  );
  private readonly lists = computed(() => millLists(this.millStore.entries()));
  /** The grinders of the segment shown, by name. */
  public readonly mills = computed(() => this.lists()[this.segment()]);

  public constructor() {
    addIcons({ add });
  }

  public segmentChanged(): void {
    this.list()?.scrollToTop();
  }

  public async add(): Promise<void> {
    await this.uiMillHelper.addMill();
  }
}

export default MillPage;
