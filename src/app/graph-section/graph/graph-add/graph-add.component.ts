import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';

import {
  IonCard,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonTextarea,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  closeOutline,
  cloudUploadOutline,
  informationCircleOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Graph } from '../../../../classes/graph/graph';
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { HeaderButtonComponent } from '../../../../components/header/header-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { HeadSaveComponent } from '../../../../components/ui/head-save/head-save.component';
import GRAPH_TRACKING from '../../../../data/tracking/graphTracking';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIToast } from '../../../../services/uiToast';
import {
  GraphCommands,
  graphSavedOrReported,
} from '../../../../stores/graphs/graph-commands';
import { injectEquipmentForm } from '../../../equipment/equipment-form';

@Component({
  selector: 'app-graph-add',
  templateUrl: './graph-add.component.html',
  styleUrls: ['./graph-add.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    GraphDisplayCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    HeadSaveComponent,
    IonHeader,
    IonIcon,
    IonContent,
    IonCard,
    IonItem,
    IonInput,
    IonLabel,
    IonTextarea,
  ],
})
export class GraphAddComponent {
  private readonly graphCommands = inject(GraphCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiAlert = inject(UIAlert);

  public static readonly COMPONENT_ID = 'graph-add';
  public readonly graphName = signal('');
  public readonly graphNote = signal('');
  public readonly flowData = signal<BrewFlow | undefined>(undefined);
  public readonly saveDisabled = computed(
    () => !this.graphName() || this.flowData() === undefined,
  );

  protected readonly form = injectEquipmentForm({
    initial: () => ({ name: '', note: '', file: false }),
    current: () => ({
      name: this.graphName() ?? '',
      note: this.graphNote() ?? '',
      file: this.flowData() !== undefined,
    }),
  });

  constructor() {
    addIcons({
      closeOutline,
      cloudUploadOutline,
      informationCircleOutline,
      trashOutline,
    });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.ADD,
    );
  }

  public async addGraph(form: NgForm): Promise<void> {
    if (form.valid) {
      await this.form.run(() => this.__addGraph());
    }
  }

  public async uploadGraph(): Promise<void> {
    const file = await this.uiGraphHelper.chooseFlowProfile();
    if (!file) {
      return;
    }
    this.flowData.set(file.flow);
    if (file.name) {
      this.graphName.set(file.name);
    }
    if (file.note) {
      this.graphNote.set(file.note);
    }
  }

  public deleteGraph(): void {
    this.flowData.set(undefined);
  }

  public async showGraph(): Promise<void> {
    await this.uiGraphHelper.detailGraphRawData(this.flowData());
  }

  public async __addGraph(): Promise<void> {
    const graph = new Graph();
    graph.name = this.graphName();
    graph.note = this.graphNote();
    if (
      !(await graphSavedOrReported(this.uiAlert, () =>
        this.graphCommands.add(graph, this.flowData()),
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_GRAPH_ADD_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.ADD_FINISH,
    );
    await this.form.leave(true);
  }

  public close(): Promise<void> {
    return this.form.guard.confirmDismiss();
  }
}
