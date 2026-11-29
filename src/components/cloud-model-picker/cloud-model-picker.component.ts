import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { close } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import {
  CloudModel,
  fetchAvailableModels,
} from '../../services/aiBeanImport/cloud-model-list.service';

@Component({
  selector: 'app-cloud-model-picker',
  templateUrl: './cloud-model-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
    IonContent,
    IonSpinner,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class CloudModelPickerComponent {
  public static readonly COMPONENT_ID = 'cloud-model-picker';

  // Set by the settings through the modal's componentProps.
  public readonly provider = input.required<AI_PROVIDER_ENUM>();
  public readonly apiKey = input.required<string>();
  public readonly baseUrl = input<string>();

  protected readonly models = resource({
    params: () => ({
      provider: this.provider(),
      apiKey: this.apiKey(),
      baseUrl: this.baseUrl(),
    }),
    loader: ({ params }) =>
      fetchAvailableModels(params.provider, params.apiKey, params.baseUrl),
  });
  protected readonly searchTerm = signal('');
  protected readonly filteredModels = computed(() => {
    const term = this.searchTerm().toLowerCase();
    return (this.models.hasValue() ? this.models.value() : []).filter(
      (m) =>
        m.id.toLowerCase().includes(term) ||
        m.name.toLowerCase().includes(term),
    );
  });

  private readonly modalCtrl = inject(ModalController);

  constructor() {
    addIcons({ close });
  }

  selectModel(model: CloudModel): void {
    void this.modalCtrl.dismiss(
      { modelId: model.id },
      'confirm',
      CloudModelPickerComponent.COMPONENT_ID,
    );
  }

  dismiss(): void {
    void this.modalCtrl.dismiss(
      null,
      'cancel',
      CloudModelPickerComponent.COMPONENT_ID,
    );
  }
}
