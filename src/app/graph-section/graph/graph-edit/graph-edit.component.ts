import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRow,
  IonTextarea,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cloudUploadOutline,
  informationCircleOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import GRAPH_TRACKING from '../../../../data/tracking/graphTracking';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  GraphCommands,
  graphSavedOrReported,
} from '../../../../stores/graphs/graph-commands';
import { toLegacyGraph } from '../../../../stores/graphs/graph.store';

@Component({
  selector: 'app-graph-edit',
  templateUrl: './graph-edit.component.html',
  styleUrls: ['./graph-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    GraphDisplayCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonItem,
    IonInput,
    IonLabel,
    IonTextarea,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class GraphEditComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly graphCommands = inject(GraphCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly platform = inject(Platform);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);

  public static COMPONENT_ID = 'graph-edit';
  public readonly graph = input.required<DeepReadonly<IGraph>>();
  public readonly graphName = signal('');
  public readonly graphNote = signal('');
  public readonly flowData = signal<BrewFlow | undefined>(undefined);
  public readonly saveDisabled = computed(
    () => !this.graphName() || this.flowData() === undefined,
  );

  private flowDataHasBeenChanged = false;

  constructor() {
    addIcons({ cloudUploadOutline, informationCircleOutline, trashOutline });
  }

  public ngOnInit(): void {
    this.graphName.set(this.graph().name);
    this.graphNote.set(this.graph().note);
    void this.readFlowProfile();
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.EDIT,
    );
  }

  public async editGraph(form: NgForm): Promise<void> {
    if (form.valid) {
      await this.__editGraph();
    }
  }

  public async __editGraph(): Promise<void> {
    const graph = toLegacyGraph(this.graph());
    graph.name = this.graphName();
    graph.note = this.graphNote();
    // Only a profile the user replaced is written anew.
    const flow = this.flowDataHasBeenChanged ? this.flowData() : undefined;
    if (
      !(await graphSavedOrReported(this.uiAlert, () =>
        this.graphCommands.edit(graph, flow),
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_GRAPH_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.dismiss();
  }

  public async showGraph(): Promise<void> {
    await this.uiGraphHelper.detailGraphRawData(this.flowData());
  }

  private async readFlowProfile(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      const dummy = (
        await import('../../../../assets/BeanconquerorFlowTestDataFifth.json')
      ).default;
      this.flowData.set(dummy as BrewFlow);
      return;
    }
    const path = this.graph().flow_profile;
    if (path !== '') {
      try {
        this.flowData.set(
          (await this.uiFileHelper.readInternalJSONFile(path)) as BrewFlow,
        );
      } catch {
        // Without its profile the graph cannot be saved until one is chosen.
      }
    }
  }

  public async uploadGraph(): Promise<void> {
    const file = await this.uiGraphHelper.chooseFlowProfile();
    if (!file) {
      return;
    }
    this.flowData.set(file.flow);
    this.flowDataHasBeenChanged = true;
    if (file.name) {
      this.graphName.set(file.name);
    }
    if (file.note) {
      this.graphNote.set(file.note);
    }
  }

  public deleteGraph(): void {
    this.flowData.set(undefined);
    this.flowDataHasBeenChanged = true;
  }

  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      GraphEditComponent.COMPONENT_ID,
    );
  }
}
