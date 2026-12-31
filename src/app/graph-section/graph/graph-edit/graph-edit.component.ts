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
  IonContent,
  IonHeader,
  IonIcon,
  IonTextarea,
  Platform,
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
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { HeaderButtonComponent } from '../../../../components/header/header-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { HeadSaveComponent } from '../../../../components/ui/head-save/head-save.component';
import GRAPH_TRACKING from '../../../../data/tracking/graphTracking';
import { OneLineDirective } from '../../../../directive/one-line.directive';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIToast } from '../../../../services/uiToast';
import { FlowFiles } from '../../../../stores/brews/flow-files';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  GraphCommands,
  graphSavedOrReported,
} from '../../../../stores/graphs/graph-commands';
import { toLegacyGraph } from '../../../../stores/graphs/graph.store';
import { injectEquipmentForm } from '../../../equipment/equipment-form';

@Component({
  selector: 'app-graph-edit',
  templateUrl: './graph-edit.component.html',
  styleUrl: '../../../equipment/equipment-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OneLineDirective,
    FormsModule,
    GraphDisplayCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    HeadSaveComponent,
    IonHeader,
    IonIcon,
    IonContent,
    IonTextarea,
  ],
})
export class GraphEditComponent implements OnInit {
  private readonly graphCommands = inject(GraphCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly platform = inject(Platform);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiAlert = inject(UIAlert);

  public static COMPONENT_ID = 'graph-edit';
  public readonly graph = input.required<DeepReadonly<IGraph>>();
  public readonly graphName = signal('');
  public readonly graphNote = signal('');
  public readonly flowData = signal<BrewFlow | undefined>(undefined);
  public readonly saveDisabled = computed(
    () => !this.graphName() || this.flowData() === undefined,
  );

  private readonly flowDataHasBeenChanged = signal(false);

  protected readonly form = injectEquipmentForm({
    initial: () => ({
      name: this.graph().name ?? '',
      note: this.graph().note ?? '',
      file: false,
    }),
    current: () => ({
      name: this.graphName() ?? '',
      note: this.graphNote() ?? '',
      file: this.flowDataHasBeenChanged(),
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
      await this.form.run(() => this.__editGraph());
    }
  }

  public async __editGraph(): Promise<void> {
    const graph = toLegacyGraph(this.graph());
    graph.name = this.graphName();
    graph.note = this.graphNote();
    // Only a profile the user replaced is written anew.
    const flow = this.flowDataHasBeenChanged() ? this.flowData() : undefined;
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
    await this.form.leave(true);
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
        const flow = await this.flowFiles.read(path);
        // One chosen meanwhile stays.
        if (!this.flowDataHasBeenChanged()) {
          this.flowData.set(flow);
        }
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
    this.flowDataHasBeenChanged.set(true);
    if (file.name) {
      this.graphName.set(file.name);
    }
    if (file.note) {
      this.graphNote.set(file.note);
    }
  }

  public deleteGraph(): void {
    this.flowData.set(undefined);
    this.flowDataHasBeenChanged.set(true);
  }

  public close(): Promise<void> {
    return this.form.guard.confirmDismiss();
  }
}
