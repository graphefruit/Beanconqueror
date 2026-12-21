import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  Input,
  OnInit,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonLabel,
  IonRadioGroup,
  IonRow,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Brew } from '../../../classes/brew/brew';
import { Graph } from '../../../classes/graph/graph';
import { Settings } from '../../../classes/settings/settings';
import { BrewGraphReferenceCardComponent } from '../../../components/brew-graph-reference-card/brew-graph-reference-card.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IBrewPageFilter } from '../../../interfaces/brew/iBrewPageFilter';
import { UIAlert } from '../../../services/uiAlert';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { beanUuidsOfBrew } from '../../../stores/brews/brew-bean-rules';
import { BrewFilterComponent } from '../brew-filter/brew-filter.component';

/** A row of the list: a graph, or a brew with its graph. */
interface ReferenceRow {
  readonly brew?: Brew;
  readonly graph?: Graph;
}

@Component({
  selector: 'app-brew-choose-graph-reference',
  templateUrl: './brew-choose-graph-reference.component.html',
  styleUrls: ['./brew-choose-graph-reference.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    VirtualListComponent,
    VirtualRowDirective,
    BrewGraphReferenceCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    HeaderButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonRadioGroup,
    IonSearchbar,
    SearchbarNameDirective,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BrewChooseGraphReferenceComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiHelper = inject(UIHelper);
  private readonly platform = inject(Platform);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  public static COMPONENT_ID: string = 'brew-choose-graph-reference';
  public brew_segment: string = 'brews-open';
  public radioSelection: string;
  public graphOpenView: Array<Graph> = [];
  public openBrewsView: Array<Brew> = [];
  public archiveBrewsView: Array<Brew> = [];
  /** The rows of the selected segment. */
  public shownRows: ReferenceRow[] = [];
  public readonly rowKey = (row: ReferenceRow): string =>
    (row.brew ?? row.graph).config.uuid;

  private readonly content = viewChild.required(IonContent);
  private readonly list =
    viewChild<VirtualListComponent<ReferenceRow>>(VirtualListComponent);

  public graphsOpen: Array<Graph> = [];
  public brewsOpen: Array<Brew> = [];
  public brewsArchived: Array<Brew> = [];

  public openBrewsLength: number = 0;
  public archiveBrewsLength: number = 0;
  public brews: Array<Brew>;
  public graphs: Array<Graph>;
  public openBrewsFilterText: string = '';
  public archivedBrewsFilterText: string = '';

  public openBrewsFilter: IBrewPageFilter;
  public archivedBrewsFilter: IBrewPageFilter;

  @Input() public brew: Brew;

  public settings: Settings = undefined;

  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.archivedBrewsFilter = this.settings.GET_BREW_FILTER();
    this.openBrewsFilter = this.settings.GET_BREW_FILTER();
  }

  public ngOnInit() {
    const graphs = this.uiGraphStorage.getAllEntries();
    if (graphs.filter((e) => e.finished === false).length > 0) {
      this.brew_segment = 'graphs-open';
    }
    this.openBrewsFilter.method_of_preparation.push(
      this.brew.method_of_preparation,
    );
    this.archivedBrewsFilter.method_of_preparation.push(
      this.brew.method_of_preparation,
    );
  }

  public segmentChanged() {
    this.showSegment();
    void this.content().scrollToTop();
  }

  private showSegment(): void {
    if (this.brew_segment === 'graphs-open') {
      this.shownRows = this.graphOpenView.map((graph) => ({ graph }));
      return;
    }
    const brews =
      this.brew_segment === 'brews-open'
        ? this.openBrewsView
        : this.archiveBrewsView;
    this.shownRows = brews.map((brew) => ({ brew }));
  }

  public async addOwnGraph() {
    await this.uiGraphHelper.addGraph();
    const graphs = this.uiGraphStorage.getAllEntries();
    const activeGraphs = graphs.filter((e) => e.finished === false).length;
    if (activeGraphs === 1) {
      // Means we just added one, so jump to this section now
      this.brew_segment = 'graphs-open';
    }
    if (activeGraphs >= 1) {
      if (this.settings.show_graph_section === false) {
        this.settings.show_graph_section = true;
        await this.uiSettingsStorage.update(this.settings);

        this.uiAlert.showMessage(
          'GRAPH_SECTION.SECTION_HAS_BEEN_ACTIVATED',
          undefined,
          undefined,
          true,
        );
      }
    }
    this.__initializeBrews();
    // The graph form was a modal of its own; nothing else refreshes this one.
    this.changeDetectorRef.markForCheck();
  }

  public ionViewDidEnter() {
    this.__initializeBrews();
  }
  private __initializeBrews(): void {
    this.brews = this.uiBrewStorage.getAllEntries();
    this.graphs = this.uiGraphStorage.getAllEntries();
    this.openBrewsView = [];
    this.archiveBrewsView = [];
    this.graphsOpen = [];

    this.__initializeBrewView('brews-open');
    this.__initializeBrewView('brews-archiv');
    this.__initializeGraphView('graphs-open');
    this.showSegment();
  }
  public research() {
    this.__initializeBrewView('brews-open');
    this.__initializeBrewView('brews-archiv');
    this.__initializeGraphView('graphs-open');
    this.showSegment();
    this.list()?.scrollToTop();
  }

  public async showFilter(_type: string) {
    let brewFilter: IBrewPageFilter;
    if (_type === 'brews-open') {
      brewFilter = this.uiHelper.cloneData(this.openBrewsFilter);
    } else {
      brewFilter = this.uiHelper.cloneData(this.archivedBrewsFilter);
    }
    const modal = await this.modalCtrl.create({
      component: BrewFilterComponent,
      cssClass: 'popover-actions',
      id: BrewFilterComponent.COMPONENT_ID,
      componentProps: {
        brew_filter: brewFilter,
        segment: this.brew_segment,
        hide_options: {
          chart_data: true,
        },
      },
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const modalData = await modal.onWillDismiss();
    if (
      modalData !== undefined &&
      modalData.data &&
      modalData.data.brew_filter !== undefined
    ) {
      if (this.brew_segment === 'brews-open') {
        this.openBrewsFilter = modalData.data.brew_filter;
      } else {
        this.archivedBrewsFilter = modalData.data.brew_filter;
      }
    }

    this.research();
  }

  public isFilterActive(_type: string) {
    let checkingFilter: IBrewPageFilter;
    let checkingFilterText: string;
    if (_type === 'brews-open') {
      checkingFilter = this.openBrewsFilter;
      checkingFilterText = this.openBrewsFilterText;
    } else {
      checkingFilter = this.archivedBrewsFilter;
      checkingFilterText = this.archivedBrewsFilterText;
    }
    let didRatingFilterChanged: boolean = false;
    if (checkingFilter.rating) {
      didRatingFilterChanged =
        checkingFilter.rating.upper !== this.settings?.brew_rating ||
        checkingFilter.rating.lower !== -1;
    }
    return (
      checkingFilter.bean.length > 0 ||
      checkingFilter.water.length > 0 ||
      checkingFilter.method_of_preparation.length > 0 ||
      checkingFilter.mill.length > 0 ||
      checkingFilter.favourite ||
      checkingFilter.chart_data ||
      checkingFilter.best_brew ||
      checkingFilter.profiles?.length > 0 ||
      didRatingFilterChanged ||
      checkingFilterText !== ''
    );
  }

  private __initializeGraphView(_type: string) {
    const graphsCopy: Array<Graph> = [...this.graphs];
    let graphsFilters: Array<Graph>;

    const isOpen: boolean = _type === 'graphs-open';
    if (isOpen) {
      graphsFilters = graphsCopy.filter((e) => e.finished === false);
    } else {
      graphsFilters = graphsCopy.filter((e) => e.finished === true);
    }

    if (_type === 'graphs-open') {
      this.graphOpenView = graphsFilters;
    } else {
    }
  }

  private __initializeBrewView(_type: string): void {
    // sort latest to top.
    const brewsCopy: Array<Brew> = [...this.brews];
    let brewsFilters: Array<Brew>;

    const isOpen: boolean = _type === 'brews-open';
    // A brew of several beans is archived by them only when all of them are.
    if (isOpen) {
      brewsFilters = brewsCopy.filter(
        (e) =>
          e.getBeans().some((_bean) => _bean.finished === false) &&
          e.getMill().finished === !isOpen &&
          e.getPreparation().finished === !isOpen,
      );

      this.openBrewsLength = brewsFilters.length;
      this.archiveBrewsLength = this.brews.length - this.openBrewsLength;
    } else {
      brewsFilters = brewsCopy.filter(
        (e) =>
          e.getBeans().every((_bean) => _bean.finished === true) ||
          e.getMill().finished === !isOpen ||
          e.getPreparation().finished === !isOpen,
      );
    }

    if (this.platform.is('capacitor')) {
      brewsFilters = brewsFilters.filter(
        (b) =>
          b.flow_profile !== undefined &&
          b.flow_profile !== null &&
          b.flow_profile !== '',
      );
    }

    if (isOpen) {
      this.brewsOpen = brewsFilters;
    } else {
      this.brewsArchived = brewsFilters;
    }

    let filter: IBrewPageFilter;
    if (isOpen) {
      filter = this.openBrewsFilter;
    } else {
      filter = this.archivedBrewsFilter;
    }

    if (filter.mill.length > 0) {
      brewsFilters = brewsFilters.filter(
        (e) => filter.mill.filter((z) => z === e.mill).length > 0,
      );
    }
    if (filter.bean.length > 0) {
      brewsFilters = brewsFilters.filter((e) =>
        beanUuidsOfBrew(e).some((_uuid) => filter.bean.includes(_uuid)),
      );
    }
    if (filter.profiles.length > 0) {
      brewsFilters = brewsFilters.filter(
        (e) =>
          filter.profiles.filter((z) => z === e.pressure_profile).length > 0,
      );
    }
    if (filter.method_of_preparation.length > 0) {
      brewsFilters = brewsFilters.filter(
        (e) =>
          filter.method_of_preparation.filter(
            (z) => z === e.method_of_preparation,
          ).length > 0,
      );

      // Tools just can be selected when a preparation method was selected
      if (filter.method_of_preparation_tools.length > 0) {
        brewsFilters = brewsFilters.filter(
          (e) =>
            filter.method_of_preparation_tools.filter((z) =>
              e.method_of_preparation_tools.includes(z),
            ).length > 0,
        );
      }
    }
    if (filter.favourite) {
      brewsFilters = brewsFilters.filter((e) => e.favourite === true);
    }
    if (filter.best_brew) {
      brewsFilters = brewsFilters.filter((e) => e.best_brew === true);
    }
    if (filter.chart_data) {
      brewsFilters = brewsFilters.filter(
        (e) => e.flow_profile !== '' && e.flow_profile !== undefined,
      );
    }
    const maxRating = this.settings?.brew_rating;
    if (
      filter.rating &&
      (maxRating === undefined ||
        filter.rating.lower > -1 ||
        filter.rating.upper < maxRating)
    ) {
      brewsFilters = brewsFilters.filter(
        (e: Brew) =>
          e.rating >= filter.rating.lower && e.rating <= filter.rating.upper,
      );
    }
    if (filter.water.length > 0) {
      brewsFilters = brewsFilters.filter(
        (e) => filter.water.filter((z) => z === e.water).length > 0,
      );
    }

    let sortedBrews: Array<Brew> = UIBrewHelper.sortBrews(brewsFilters);
    let searchText: string = '';
    if (_type === 'brews-open') {
      searchText = this.openBrewsFilterText.toLowerCase();
    } else {
      searchText = this.archivedBrewsFilterText.toLowerCase();
    }
    if (searchText) {
      sortedBrews = sortedBrews.filter(
        (e) =>
          e.note.toLowerCase().includes(searchText) ||
          e.getPreparation().name.toLowerCase().includes(searchText) ||
          e
            .getBeans()
            .some(
              (_bean) =>
                _bean.name.toLowerCase().includes(searchText) ||
                _bean.roaster.toLowerCase().includes(searchText),
            ),
      );
    }

    if (_type === 'brews-open') {
      this.openBrewsView = sortedBrews;
    } else {
      this.archiveBrewsView = sortedBrews;
    }
  }
  public chooseGraph(_brew: Brew = null, _graph: Graph = null) {
    this.modalController.dismiss(
      {
        dismissed: true,
        brew: _brew,
        graph: _graph,
      },
      undefined,
      BrewChooseGraphReferenceComponent.COMPONENT_ID,
    );
  }
  public choose() {
    const radioSelection = this.radioSelection;
    if (radioSelection.startsWith('BREW-')) {
      const brewId = radioSelection.replace('BREW-', '');
      const choosenBrew: Brew = this.uiBrewStorage.getByUUID(brewId);
      this.chooseGraph(choosenBrew, null);
    } else {
      const graphId = radioSelection.replace('GRAPH-', '');
      const choosenGraph: Graph = this.uiGraphStorage.getByUUID(graphId);
      this.chooseGraph(null, choosenGraph);
    }
  }
  public reset() {
    this.modalController.dismiss(
      {
        dismissed: true,
        reset: true,
      },
      undefined,
      BrewChooseGraphReferenceComponent.COMPONENT_ID,
    );
  }
  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewChooseGraphReferenceComponent.COMPONENT_ID,
    );
  }
}
