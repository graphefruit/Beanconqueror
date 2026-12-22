import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  appTextScale,
  LARGE_TEXT_SCALE,
} from '../../../classes/angular/text-scale';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { ActiveChipsComponent } from '../../../components/ui/active-chips/active-chips.component';
import { AddButtonComponent } from '../../../components/ui/add-button/add-button.component';
import { ArchiveRowComponent } from '../../../components/ui/archive-row/archive-row.component';
import { BarTitleComponent } from '../../../components/ui/bar-title/bar-title.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { ListHeadComponent } from '../../../components/ui/list-head/list-head.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { IGraph } from '../../../interfaces/graph/iGraph';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { GraphActionRunner } from '../../../stores/graphs/graph-action-runner';
import { graphLists } from '../../../stores/graphs/graph-rules';
import { GraphStore } from '../../../stores/graphs/graph.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  EquipmentKind,
  EquipmentListPage,
} from '../../equipment/equipment-list-page';
import { GraphCardComponent } from './graph-card/graph-card.component';
import { GraphMenu } from './graph-menu';

type GraphEntry = DeepReadonly<IGraph>;

/**
 * The reference curves of the profile in the list pattern of the equipment
 * (`EquipmentListPage`): a sentence on what they are, the search, the
 * archive behind its row and as a filter with its chip, and a card per
 * curve whose curve opens the large graph. There is no detail beside the
 * list on a tablet.
 */
@Component({
  selector: 'app-graph',
  templateUrl: './graph.page.html',
  // The equipment lists look alike.
  styleUrls: ['../../equipment/equipment-list.page.scss', './graph.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    VirtualListComponent,
    VirtualRowDirective,
    GraphCardComponent,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    BarTitleComponent,
    ListHeadComponent,
    HeaderButtonComponent,
    AddButtonComponent,
    ActiveChipsComponent,
    EmptyStateComponent,
    ArchiveRowComponent,
    GroupHeadComponent,
  ],
})
export class GraphPage extends EquipmentListPage<GraphEntry, never> {
  private readonly menu = inject(GraphMenu);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly settings = inject(SettingsStore).settings;
  private readonly textScale = appTextScale();

  protected readonly kind: EquipmentKind<GraphEntry> = {
    entries: inject(GraphStore).entries,
    hidden: inject(GraphActionRunner).hidden,
    lists: graphLists,
    showArchive: computed(() => this.settings().show_archived_graphs),
    title: 'GRAPH_SECTION.NAV_GRAPH',
    route: '/home/profile/graph',
    cardAttr: 'data-graph',
    texts: 'GRAPH_LIST',
    usage: inject(BrewUsageStore).byGraph,
    sortLabels: { brews: 'GRAPH_SORT_BREWS' },
    // A curve is looked up by the name it was shared with.
    firstSort: 'name',
    withoutPane: true,
  };
  protected readonly paneForm = signal(undefined).asReadonly();

  /** No curve at all, not only none found or archived. */
  protected readonly noneAtAll = computed(
    () =>
      this.shownEntries().length === 0 &&
      !this.searching() &&
      this.segment() === 'open' &&
      this.archiveCount() === 0,
  );
  /**
   * What the word means, under the title; with large text it gives way to
   * the first card, and without a curve the empty list says it.
   */
  protected readonly purposeShown = computed(
    () => !this.noneAtAll() && this.textScale() < LARGE_TEXT_SCALE,
  );

  public constructor() {
    super();
    addIcons({ analyticsOutline });
  }

  protected async openForm(graph?: GraphEntry): Promise<void> {
    if (graph) {
      await this.uiGraphHelper.editGraph(graph);
    } else {
      await this.uiGraphHelper.addGraph();
    }
  }

  protected pick(graph: GraphEntry): Promise<string | undefined> {
    return this.menu.pick(graph);
  }

  protected run(
    graph: GraphEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return this.menu.run(graph, role, gone);
  }

  /** The curve of an open card in the large graph; the modal gives focus back. */
  public async enlarge(graph: GraphEntry): Promise<void> {
    await this.uiGraphHelper.detailGraph(graph);
  }
}

export default GraphPage;
