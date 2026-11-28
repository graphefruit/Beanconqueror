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
  IonHeader,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { GraphInformationCardComponent } from '../../../components/graph-information-card/graph-information-card.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { IGraph } from '../../../interfaces/graph/iGraph';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import { graphLists, GraphSegment } from '../../../stores/graphs/graph-rules';
import { GraphStore } from '../../../stores/graphs/graph.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

type GraphEntry = DeepReadonly<IGraph>;

@Component({
  selector: 'app-graph',
  templateUrl: './graph.page.html',
  styleUrls: ['./graph.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    VirtualListComponent,
    VirtualRowDirective,
    GraphInformationCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonIcon,
  ],
})
export class GraphPage {
  private readonly graphStore = inject(GraphStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiGraphHelper = inject(UIGraphHelper);

  private readonly list =
    viewChild<VirtualListComponent<GraphEntry>>(VirtualListComponent);
  public readonly graphKey = (graph: GraphEntry): string => graph.config.uuid;

  public readonly segment = signal<GraphSegment>('open');
  public readonly showArchive = computed(
    () => this.settings().show_archived_graphs,
  );
  private readonly lists = computed(() =>
    graphLists(this.graphStore.entries()),
  );
  /** The graphs of the segment shown, by name. */
  public readonly graphs = computed(() => this.lists()[this.segment()]);

  public constructor() {
    addIcons({ analyticsOutline });
  }

  public segmentChanged(): void {
    this.list()?.scrollToTop();
  }

  public async add(): Promise<void> {
    await this.uiGraphHelper.addGraph();
  }
}

export default GraphPage;
