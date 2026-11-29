import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { DefaultCustomParameterComponent } from '../../../components/parameter/default-custom-parameter/default-custom-parameter.component';
import { ListViewCustomParameterComponent } from '../../../components/parameter/list-view-custom-parameter/list-view-custom-parameter.component';
import { ManageCustomParameterComponent } from '../../../components/parameter/manage-custom-parameter/manage-custom-parameter.component';
import { RepeatCustomParameterComponent } from '../../../components/parameter/repeat-custom-parameter/repeat-custom-parameter.component';
import { SortCustomParameterComponent } from '../../../components/parameter/sort-custom-parameter/sort-custom-parameter.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIAlert } from '../../../services/uiAlert';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';

@Component({
  selector: 'app-preparation-custom-parameters',
  templateUrl: './preparation-custom-parameters.component.html',
  styleUrls: ['./preparation-custom-parameters.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    ManageCustomParameterComponent,
    DefaultCustomParameterComponent,
    SortCustomParameterComponent,
    ListViewCustomParameterComponent,
    RepeatCustomParameterComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonCard,
    IonCardContent,
    IonItem,
    IonCheckbox,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonFooter,
  ],
})
export class PreparationCustomParametersComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);

  public static COMPONENT_ID: string = 'preparation-custom-parameters';
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /**
   * A copy of the dialog's own, which the tabs change and store field by
   * field; they need the model for its labels.
   */
  public data: Preparation = new Preparation();
  protected readonly segment = signal('manage');

  public ngOnInit(): void {
    this.data = toLegacyPreparation(this.preparation());
  }

  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PreparationCustomParametersComponent.COMPONENT_ID,
    );
  }

  public async save(): Promise<void> {
    await storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveCustomParameters(this.data),
    );
  }
}
